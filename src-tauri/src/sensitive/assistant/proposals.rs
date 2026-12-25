use std::{collections::HashMap, path::Path};

use serde::{Deserialize, Serialize};

use super::index::is_note;
use crate::{
    error::{AppError, AppResult},
    models::{FileEncoding, FileLineEnding},
    vault,
};

const MAX_CHANGES: usize = 50;
const MAX_NEW_NOTE_CHARS: usize = 1_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
enum Raw {
    Edit {
        path: String,
        blocks: Vec<(String, String)>,
    },
    Create {
        path: String,
        content: String,
    },
    Move {
        from: String,
        to: String,
    },
    Invalid {
        path: String,
        reason: &'static str,
    },
}

/// One change for the user to review. Nothing here has been written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(crate) enum Change {
    Edit {
        path: String,
        before: String,
        after: String,
        base_hash: String,
    },
    Create {
        path: String,
        after: String,
    },
    Move {
        path: String,
        to: String,
    },
    Unusable {
        path: String,
        reason: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(crate) enum Approved {
    Edit {
        path: String,
        after: String,
        base_hash: String,
    },
    Create {
        path: String,
        after: String,
    },
}

const INCOMPLETE: &str = "The model did not finish this change. Ask again.";

fn parse(answer: &str) -> Vec<Raw> {
    let mut changes = Vec::new();
    let mut lines = answer.lines().peekable();
    while let Some(line) = lines.next() {
        let line = line.trim_end();
        if let Some(path) = line.strip_prefix("=== EDIT ") {
            let path = path.trim().to_string();
            let mut blocks = Vec::new();
            let mut complete = true;
            loop {
                while lines.peek().is_some_and(|line| line.trim().is_empty()) {
                    lines.next();
                }
                if lines.peek().map(|line| line.trim_end()) != Some("<<<<<<< SEARCH") {
                    break;
                }
                lines.next();
                let search = until(&mut lines, "======= REPLACE");
                let replace = search
                    .as_ref()
                    .and_then(|_| until(&mut lines, ">>>>>>> END"));
                match (search, replace) {
                    (Some(search), Some(replace)) => blocks.push((search, replace)),
                    _ => {
                        complete = false;
                        break;
                    }
                }
            }
            changes.push(if complete && !blocks.is_empty() {
                Raw::Edit { path, blocks }
            } else {
                Raw::Invalid {
                    path,
                    reason: INCOMPLETE,
                }
            });
        } else if let Some(path) = line.strip_prefix("=== CREATE ") {
            let path = path.trim().to_string();
            while lines.peek().is_some_and(|line| line.trim().is_empty()) {
                lines.next();
            }
            let started = lines.next_if(|line| line.trim_end() == "<<<<<<< CONTENT");
            let content = started.and_then(|_| until(&mut lines, ">>>>>>> END"));
            changes.push(match content {
                Some(content) => Raw::Create { path, content },
                None => Raw::Invalid {
                    path,
                    reason: INCOMPLETE,
                },
            });
        } else if let Some(paths) = line.strip_prefix("=== MOVE ") {
            changes.push(match paths.split_once(" -> ") {
                Some((from, to)) => Raw::Move {
                    from: from.trim().to_string(),
                    to: to.trim().to_string(),
                },
                None => Raw::Invalid {
                    path: paths.trim().to_string(),
                    reason: INCOMPLETE,
                },
            });
        }
        if changes.len() >= MAX_CHANGES {
            break;
        }
    }
    changes
}

fn until<'a>(lines: &mut impl Iterator<Item = &'a str>, marker: &str) -> Option<String> {
    let mut text = String::new();
    for line in lines {
        if line.trim_end() == marker {
            return Some(text);
        }
        text.push_str(line);
        text.push('\n');
    }
    None
}

fn apply_blocks(before: &str, blocks: &[(String, String)]) -> Result<String, &'static str> {
    let mut content = before.to_string();
    // A last line without a line break must still match a whole-line search.
    let unterminated = !content.is_empty() && !content.ends_with('\n');
    if unterminated {
        content.push('\n');
    }
    for (search, replace) in blocks {
        if search.trim().is_empty() {
            return Err("The model did not say which text to replace.");
        }
        let starts: Vec<usize> = content
            .match_indices(search.as_str())
            .map(|(start, _)| start)
            .filter(|start| *start == 0 || content.as_bytes()[start - 1] == b'\n')
            .collect();
        match starts.as_slice() {
            [start] => content.replace_range(*start..start + search.len(), replace),
            [] => return Err("The text to replace is not in the note."),
            _ => return Err("The text to replace appears more than once in the note."),
        }
    }
    if unterminated && content.ends_with('\n') {
        content.pop();
    }
    Ok(content)
}

fn safe_note_path(path: &str) -> Result<(), &'static str> {
    let safe = denote_core::vault_fs::normalized_relative(path, false).is_ok()
        && !path.contains('\\')
        && !path.chars().any(char::is_control)
        && path
            .split('/')
            .all(|part| !part.starts_with('.') && part == part.trim());
    if !safe {
        return Err("The path is not a safe place in this vault.");
    }
    if !path.to_ascii_lowercase().ends_with(".md") {
        return Err("Only Markdown notes can be created or moved.");
    }
    Ok(())
}

/// Turns an answer into changes with the current note text and hash. Only
/// notes the model was given may be edited or moved.
pub(crate) fn review(
    answer: &str,
    allowed: &[String],
    db_path: &Path,
    root: &Path,
    key: Option<&[u8; 32]>,
) -> AppResult<Vec<Change>> {
    let mut seen: HashMap<String, usize> = HashMap::new();
    let mut raw = parse(answer);
    for change in &raw {
        let path = match change {
            Raw::Edit { path, .. } | Raw::Create { path, .. } | Raw::Invalid { path, .. } => path,
            Raw::Move { from, .. } => from,
        };
        *seen.entry(path.clone()).or_default() += 1;
    }
    let unusable = |path: String, reason: &str| Change::Unusable {
        path,
        reason: reason.to_string(),
    };
    Ok(raw
        .drain(..)
        .map(|change| match change {
            Raw::Invalid { path, reason } => unusable(path, reason),
            Raw::Edit { path, .. } | Raw::Create { path, .. } if seen[&path] > 1 => unusable(
                path,
                "The model proposed several changes to this note at once.",
            ),
            Raw::Move { from, .. } if seen[&from] > 1 => unusable(
                from,
                "The model proposed several changes to this note at once.",
            ),
            Raw::Edit { path, blocks } => {
                if !allowed.contains(&path) || !is_note(&path) {
                    return unusable(path, "This note was not part of the question.");
                }
                let note = match vault::read_note_without_recording(
                    db_path,
                    &root.to_string_lossy(),
                    &path,
                    key,
                ) {
                    Ok(note) if note.encoding == FileEncoding::Utf8 => note,
                    Ok(_) => return unusable(path, "This file is not text."),
                    Err(error) => return unusable(path, &error.to_string()),
                };
                match apply_blocks(&note.content, &blocks) {
                    Ok(after) if after == note.content => {
                        unusable(path, "The proposed text is the same as the note.")
                    }
                    Ok(after) => Change::Edit {
                        path,
                        before: note.content,
                        after,
                        base_hash: note.content_hash,
                    },
                    Err(reason) => unusable(path, reason),
                }
            }
            Raw::Create { path, content } => match safe_note_path(&path) {
                Err(reason) => unusable(path, reason),
                Ok(()) if root.join(&path).exists() => {
                    unusable(path, "A note with this name already exists.")
                }
                Ok(()) if content.len() > MAX_NEW_NOTE_CHARS => {
                    unusable(path, "The new note is too long.")
                }
                Ok(()) => Change::Create {
                    path,
                    after: content,
                },
            },
            Raw::Move { from, to } => {
                if !allowed.contains(&from) {
                    return unusable(from, "This note was not part of the question.");
                }
                if let Err(reason) = safe_note_path(&from).and(safe_note_path(&to)) {
                    return unusable(from, reason);
                }
                if from == to || root.join(&to).exists() {
                    return unusable(from, "Something with the new name already exists.");
                }
                Change::Move { path: from, to }
            }
        })
        .collect())
}

/// Writes one approved change. An edit fails if the note changed since the
/// user reviewed it, and a new note never replaces an existing file.
pub(crate) fn apply(
    change: Approved,
    db_path: &Path,
    root: &Path,
    key: Option<&[u8; 32]>,
) -> AppResult<String> {
    let vault_path = root.to_string_lossy();
    match change {
        Approved::Edit {
            path,
            after,
            base_hash,
        } => {
            if !is_note(&path) {
                return Err(AppError::InvalidPath(path));
            }
            let note = vault::read_note_without_recording(db_path, &vault_path, &path, key)?;
            if note.content_hash != base_hash {
                return Err(AppError::Conflict(format!(
                    "{path} changed since this suggestion was made. Ask again to get a current one."
                )));
            }
            vault::save_note(
                db_path,
                &vault_path,
                &path,
                &after,
                note.encoding,
                note.line_ending,
                "assistant",
                Some(&base_hash),
                key,
            )?;
            Ok(path)
        }
        Approved::Create { path, after } => {
            safe_note_path(&path).map_err(|reason| AppError::InvalidData(reason.into()))?;
            if after.len() > MAX_NEW_NOTE_CHARS {
                return Err(AppError::InvalidData("The new note is too long.".into()));
            }
            let (parent, name) = path.rsplit_once('/').unwrap_or(("", &path));
            let mut current = String::new();
            for part in parent.split('/').filter(|part| !part.is_empty()) {
                let next = if current.is_empty() {
                    part.to_string()
                } else {
                    format!("{current}/{part}")
                };
                if !root.join(&next).exists() {
                    vault::create_entry(db_path, &vault_path, &current, part, true, key)?;
                }
                current = next;
            }
            vault::create_entry(db_path, &vault_path, parent, name, false, key)?;
            let empty = vault::read_note_without_recording(db_path, &vault_path, &path, key)?;
            vault::save_note(
                db_path,
                &vault_path,
                &path,
                &after,
                FileEncoding::Utf8,
                FileLineEnding::Lf,
                "assistant",
                Some(&empty.content_hash),
                key,
            )?;
            Ok(path)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const EDIT: &str = "I tightened the plan.\n\n=== EDIT Plan.md\n<<<<<<< SEARCH\n- old item\n======= REPLACE\n- new item\n>>>>>>> END\n";

    struct Fixture {
        directory: tempfile::TempDir,
        root: std::path::PathBuf,
    }

    impl Fixture {
        fn new(notes: &[(&str, &str)]) -> Self {
            let directory = tempfile::tempdir().unwrap();
            let root = directory.path().join("vault");
            fs::create_dir(&root).unwrap();
            let root = fs::canonicalize(root).unwrap();
            for (path, content) in notes {
                fs::write(root.join(path), content).unwrap();
            }
            crate::db::initialize(&directory.path().join("denote.db")).unwrap();
            Self { directory, root }
        }

        fn db(&self) -> std::path::PathBuf {
            self.directory.path().join("denote.db")
        }

        fn review(&self, answer: &str, allowed: &[&str]) -> Vec<Change> {
            let allowed: Vec<String> = allowed.iter().map(|path| path.to_string()).collect();
            review(answer, &allowed, &self.db(), &self.root, None).unwrap()
        }
    }

    fn reason(change: &Change) -> &str {
        match change {
            Change::Unusable { reason, .. } => reason,
            other => panic!("expected an unusable change, got {other:?}"),
        }
    }

    #[test]
    fn an_edit_is_previewed_and_written_only_when_approved() {
        let fixture = Fixture::new(&[("Plan.md", "# Plan\n- old item\n- keep")]);
        let changes = fixture.review(EDIT, &["Plan.md"]);
        let [
            Change::Edit {
                path,
                after,
                base_hash,
                ..
            },
        ] = changes.as_slice()
        else {
            panic!("{changes:?}")
        };
        assert_eq!(after, "# Plan\n- new item\n- keep");
        let file = fixture.root.join("Plan.md");
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "# Plan\n- old item\n- keep"
        );
        apply(
            Approved::Edit {
                path: path.clone(),
                after: after.clone(),
                base_hash: base_hash.clone(),
            },
            &fixture.db(),
            &fixture.root,
            None,
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "# Plan\n- new item\n- keep"
        );
    }

    #[test]
    fn a_note_changed_after_review_is_not_overwritten() {
        let fixture = Fixture::new(&[("Plan.md", "- old item\n")]);
        let changes = fixture.review(EDIT, &["Plan.md"]);
        let [
            Change::Edit {
                after, base_hash, ..
            },
        ] = changes.as_slice()
        else {
            panic!("{changes:?}")
        };
        fs::write(fixture.root.join("Plan.md"), "- old item\n- mine\n").unwrap();
        let error = apply(
            Approved::Edit {
                path: "Plan.md".into(),
                after: after.clone(),
                base_hash: base_hash.clone(),
            },
            &fixture.db(),
            &fixture.root,
            None,
        )
        .unwrap_err();
        assert!(matches!(error, AppError::Conflict(_)));
        assert_eq!(
            fs::read_to_string(fixture.root.join("Plan.md")).unwrap(),
            "- old item\n- mine\n"
        );
    }

    #[test]
    fn changes_outside_the_question_or_the_vault_are_unusable() {
        let fixture = Fixture::new(&[("Plan.md", "- old item\n"), ("Other.md", "x\n")]);
        assert!(reason(&fixture.review(EDIT, &["Other.md"])[0]).contains("not part"));
        let create = |path: &str| {
            fixture.review(
                &format!("=== CREATE {path}\n<<<<<<< CONTENT\nhi\n>>>>>>> END"),
                &[],
            )
        };
        for path in [
            "../Escape.md",
            "/tmp/Escape.md",
            ".git/config.md",
            ".denote/x.md",
            "a/../../b.md",
            "script.sh",
            "Plan.md",
        ] {
            assert!(!reason(&create(path)[0]).is_empty(), "{path}");
        }
        for moved in [
            "Plan.md -> Other.md",
            "Plan.md -> ../Plan.md",
            "Missing.md -> New.md",
        ] {
            reason(&fixture.review(&format!("=== MOVE {moved}"), &["Plan.md"])[0]);
        }
        assert_eq!(
            fixture.review("=== MOVE Plan.md -> Work/Plan.md", &["Plan.md"]),
            [Change::Move {
                path: "Plan.md".into(),
                to: "Work/Plan.md".into()
            }]
        );
    }

    #[test]
    fn ambiguous_missing_and_unfinished_edits_are_explained() {
        let fixture = Fixture::new(&[("Plan.md", "- old item\n- old item\n")]);
        assert!(reason(&fixture.review(EDIT, &["Plan.md"])[0]).contains("more than once"));
        let missing = EDIT.replace("old item", "absent item");
        assert!(reason(&fixture.review(&missing, &["Plan.md"])[0]).contains("not in the note"));
        let cut = EDIT.replace(">>>>>>> END\n", "");
        assert_eq!(reason(&fixture.review(&cut, &["Plan.md"])[0]), INCOMPLETE);
        let twice = format!("{EDIT}{EDIT}");
        assert!(reason(&fixture.review(&twice, &["Plan.md"])[0]).contains("several changes"));
        assert!(fixture.review("Just an answer.", &["Plan.md"]).is_empty());
    }

    #[test]
    fn a_new_note_creates_its_folders_and_keeps_markdown_dividers() {
        let fixture = Fixture::new(&[]);
        let body = "Title\n=======\n\ntext\n";
        let changes = fixture.review(
            &format!("=== CREATE Work/2027/Goals.md\n<<<<<<< CONTENT\n{body}>>>>>>> END"),
            &[],
        );
        let [Change::Create { path, after }] = changes.as_slice() else {
            panic!("{changes:?}")
        };
        assert_eq!(after, body);
        let approved = Approved::Create {
            path: path.clone(),
            after: after.clone(),
        };
        apply(approved.clone(), &fixture.db(), &fixture.root, None).unwrap();
        assert_eq!(
            fs::read_to_string(fixture.root.join("Work/2027/Goals.md")).unwrap(),
            body
        );
        assert!(apply(approved, &fixture.db(), &fixture.root, None).is_err());
    }
}
