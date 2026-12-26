use std::{
    collections::{HashMap, HashSet},
    path::Path,
    time::UNIX_EPOCH,
};

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

use super::{
    config::VaultSettings,
    store::{Kind, Store},
};
use crate::{
    error::{AppError, AppResult},
    models::{FileEncoding, SearchDocument},
    vault,
};

const CHUNK_CHARS: usize = 1_200;
const MAX_CHUNKS: usize = 20_000;
const MAX_NOTE_BYTES: u64 = 2 * 1024 * 1024;
const BATCH_PATHS: usize = 64;
const BATCH_BYTES: usize = 32 * 1024 * 1024;
const MAX_CHOSEN: usize = 2_000;
const RANK_OFFSET: f32 = 60.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Chunk {
    pub heading: String,
    /// One-based, inclusive.
    pub start_line: usize,
    pub end_line: usize,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vector: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct IndexedNote {
    pub path: String,
    pub title: String,
    pub modified: u128,
    pub size: u64,
    /// Embedding choice the vectors were made with.
    #[serde(default)]
    pub embedding: Option<String>,
    pub chunks: Vec<Chunk>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct IndexStatus {
    pub notes: usize,
    pub sections: usize,
    pub embedded_sections: usize,
    /// Notes left out because the index is full or a file could not be read.
    pub skipped: usize,
}

pub(crate) fn is_note(path: &str) -> bool {
    path.rsplit_once('.').is_some_and(|(_, extension)| {
        ["md", "markdown", "txt"]
            .iter()
            .any(|known| extension.eq_ignore_ascii_case(known))
    })
}

/// Splits a note at headings, then at line breaks once a section is long.
pub(crate) fn chunk_note(content: &str) -> Vec<Chunk> {
    let mut chunks = Vec::new();
    let mut heading = String::new();
    let mut fence: Option<char> = None;
    let mut text = String::new();
    let mut start = 1;
    let mut end = 1;
    let mut flush = |text: &mut String, heading: &str, start: usize, end: usize| {
        if !text.trim().is_empty() {
            chunks.push(Chunk {
                heading: heading.to_string(),
                start_line: start,
                end_line: end,
                text: text.trim_end().to_string(),
                vector: None,
            });
        }
        text.clear();
    };
    for (index, line) in content.lines().enumerate() {
        let number = index + 1;
        let trimmed = line.trim_start();
        let marker = ['`', '~']
            .into_iter()
            .find(|marker| trimmed.chars().take_while(|c| c == marker).count() >= 3);
        match (fence, marker) {
            (None, Some(marker)) => fence = Some(marker),
            (Some(open), Some(marker)) if open == marker => fence = None,
            _ => {}
        }
        let level = line.bytes().take_while(|byte| *byte == b'#').count();
        let is_heading = fence.is_none()
            && marker.is_none()
            && (1..=6).contains(&level)
            && line[level..].starts_with([' ', '\t']);
        if is_heading || text.len() + line.len() > CHUNK_CHARS {
            flush(&mut text, &heading, start, end);
        }
        if is_heading {
            heading = line[level..]
                .trim()
                .trim_end_matches('#')
                .trim()
                .to_string();
        }
        if text.is_empty() {
            start = number;
        }
        end = number;
        let mut rest = line;
        while rest.len() > CHUNK_CHARS {
            let cut = rest.floor_char_boundary(CHUNK_CHARS);
            text.push_str(&rest[..cut]);
            flush(&mut text, &heading, number, number);
            start = number;
            rest = &rest[cut..];
        }
        text.push_str(rest);
        text.push('\n');
    }
    flush(&mut text, &heading, start, end);
    chunks
}

struct NoteFile {
    path: String,
    modified: u128,
    size: u64,
}

/// Visible text notes accepted by `include`, plus how many could not be used.
fn note_files(root: &Path, include: impl Fn(&str) -> bool) -> (Vec<NoteFile>, usize) {
    let mut files = Vec::new();
    let mut skipped = 0;
    let entries = WalkDir::new(root).into_iter().filter_entry(|entry| {
        entry.depth() == 0 || !entry.file_name().to_string_lossy().starts_with('.')
    });
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                eprintln!("The assistant skipped an unreadable entry: {error}");
                skipped += 1;
                continue;
            }
        };
        let Ok(relative) = entry.path().strip_prefix(root) else {
            continue;
        };
        let path = denote_core::vault_fs::path_to_forward_slashes(relative);
        if !entry.file_type().is_file() || !is_note(&path) || !include(&path) {
            continue;
        }
        match entry.metadata() {
            Ok(metadata) if metadata.len() <= MAX_NOTE_BYTES => files.push(NoteFile {
                path,
                modified: metadata
                    .modified()
                    .ok()
                    .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |time| time.as_nanos()),
                size: metadata.len(),
            }),
            _ => skipped += 1,
        }
    }
    files.sort_by(|left, right| left.path.cmp(&right.path));
    (files, skipped)
}

fn read_notes(
    db_path: &Path,
    root: &Path,
    paths: &[String],
    key: Option<&[u8; 32]>,
) -> AppResult<Vec<SearchDocument>> {
    Ok(vault::list_search_documents_at_paths(
        db_path,
        &root.to_string_lossy(),
        paths,
        BATCH_BYTES,
        false,
        key,
    )?
    .documents
    .into_iter()
    .filter(|document| document.encoding == FileEncoding::Utf8)
    .collect())
}

/// Reads chosen notes and folders directly, without touching the index.
pub(crate) fn read_chosen(
    db_path: &Path,
    root: &Path,
    include: impl Fn(&str) -> bool,
    key: Option<&[u8; 32]>,
) -> AppResult<Vec<(String, String, String)>> {
    let (files, _) = note_files(root, include);
    if files.len() > MAX_CHOSEN {
        return Err(AppError::InvalidData(format!(
            "That is {} notes. Choose at most {MAX_CHOSEN}, or ask the whole vault instead.",
            files.len()
        )));
    }
    let paths: Vec<String> = files.into_iter().map(|file| file.path).collect();
    let mut notes = Vec::new();
    for paths in paths.chunks(BATCH_PATHS) {
        for document in read_notes(db_path, root, paths, key)? {
            notes.push((document.path, document.title, document.content));
        }
    }
    Ok(notes)
}

/// Brings the index in line with the files in scope. Unchanged files are
/// recognized by size and modification time and are not read again.
pub(crate) fn refresh(
    store: &Store,
    settings: &VaultSettings,
    db_path: &Path,
    root: &Path,
    key: Option<&[u8; 32]>,
) -> AppResult<(Vec<IndexedNote>, usize)> {
    let mut current: HashMap<String, IndexedNote> = store
        .list::<IndexedNote>(Kind::Document)?
        .into_iter()
        .map(|note| (note.path.clone(), note))
        .collect();
    let (files, mut skipped) = note_files(root, |path| settings.in_vault_scope(path));
    let mut notes = Vec::new();
    let mut changed = Vec::new();
    let mut stamps = HashMap::new();
    for file in files {
        match current.remove(&file.path) {
            Some(note)
                if file.modified != 0
                    && note.modified == file.modified
                    && note.size == file.size =>
            {
                notes.push(note);
            }
            _ => {
                stamps.insert(file.path.clone(), (file.modified, file.size));
                changed.push(file.path);
            }
        }
    }
    let mut sections: usize = notes.iter().map(|note| note.chunks.len()).sum();
    store.batch(|| {
        for path in current.keys() {
            store.delete(Kind::Document, path)?;
        }
        for paths in changed.chunks(BATCH_PATHS) {
            let documents = read_notes(db_path, root, paths, key)?;
            let read: HashSet<_> = documents
                .iter()
                .map(|document| document.path.clone())
                .collect();
            for path in paths.iter().filter(|path| !read.contains(*path)) {
                skipped += 1;
                store.delete(Kind::Document, path)?;
            }
            for document in documents {
                let chunks = chunk_note(&document.content);
                if sections + chunks.len() > MAX_CHUNKS {
                    skipped += 1;
                    store.delete(Kind::Document, &document.path)?;
                    continue;
                }
                sections += chunks.len();
                let (modified, size) = stamps[&document.path];
                let note = IndexedNote {
                    path: document.path,
                    title: document.title,
                    modified,
                    size,
                    embedding: None,
                    chunks,
                };
                store.put(Kind::Document, &note.path, &note)?;
                notes.push(note);
            }
        }
        Ok(())
    })?;
    notes.sort_by(|left, right| left.path.cmp(&right.path));
    Ok((notes, skipped))
}

pub(crate) fn status(notes: &[IndexedNote], skipped: usize) -> IndexStatus {
    IndexStatus {
        notes: notes.len(),
        sections: notes.iter().map(|note| note.chunks.len()).sum(),
        embedded_sections: notes
            .iter()
            .flat_map(|note| &note.chunks)
            .filter(|chunk| chunk.vector.is_some())
            .count(),
        skipped,
    }
}

/// Unit length, one signed byte per dimension.
pub(crate) fn pack_vector(values: &[f32]) -> Option<String> {
    let length = values.iter().map(|value| value * value).sum::<f32>().sqrt();
    if values.is_empty() || !length.is_finite() || length == 0.0 {
        return None;
    }
    let bytes: Vec<u8> = values
        .iter()
        .map(|value| (value / length * 127.0).round() as i8 as u8)
        .collect();
    Some(STANDARD.encode(bytes))
}

fn similarity(left: &[u8], right: &[u8]) -> Option<f32> {
    if left.len() != right.len() {
        return None;
    }
    let (mut dot, mut a, mut b) = (0i64, 0i64, 0i64);
    for (x, y) in left.iter().zip(right) {
        let (x, y) = (i64::from(*x as i8), i64::from(*y as i8));
        dot += x * y;
        a += x * x;
        b += y * y;
    }
    let scale = (a as f32).sqrt() * (b as f32).sqrt();
    (scale > 0.0).then(|| dot as f32 / scale)
}

fn words(text: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    for character in text.chars() {
        // Scripts without spaces are matched one character at a time.
        if matches!(character, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}' | '\u{ac00}'..='\u{d7af}')
        {
            if !word.is_empty() {
                words.push(std::mem::take(&mut word));
            }
            words.push(character.to_string());
        } else if character.is_alphanumeric() {
            word.extend(character.to_lowercase());
        } else if !word.is_empty() {
            words.push(std::mem::take(&mut word));
        }
    }
    if !word.is_empty() {
        words.push(word);
    }
    words
}

/// Best matching sections, as `(note, chunk)` indexes. Word matches always
/// work offline; vectors refine them when present.
pub(crate) fn search(
    notes: &[IndexedNote],
    query: &str,
    query_vector: Option<&str>,
    limit: usize,
    per_note: usize,
) -> Vec<(usize, usize)> {
    let terms: HashSet<String> = words(query).into_iter().collect();
    let mut frequencies: HashMap<&str, usize> = HashMap::new();
    let mut candidates = Vec::new();
    let mut total_words = 0;
    for (note_index, note) in notes.iter().enumerate() {
        for (chunk_index, chunk) in note.chunks.iter().enumerate() {
            let words = words(&format!(
                "{} {} {} {}",
                note.path, note.title, chunk.heading, chunk.text
            ));
            let mut counts: HashMap<&str, usize> = HashMap::new();
            for word in &words {
                if let Some(term) = terms.get(word) {
                    *counts.entry(term.as_str()).or_default() += 1;
                }
            }
            for term in counts.keys() {
                *frequencies.entry(term).or_default() += 1;
            }
            total_words += words.len();
            candidates.push(((note_index, chunk_index), words.len(), counts));
        }
    }
    let count = candidates.len() as f32;
    let average = (total_words as f32 / count.max(1.0)).max(1.0);
    let mut by_words: Vec<_> = candidates
        .iter()
        .filter(|(_, _, counts)| !counts.is_empty())
        .map(|(position, length, counts)| {
            let score: f32 = counts
                .iter()
                .map(|(term, occurrences)| {
                    let matching = frequencies[term] as f32;
                    let rarity = (1.0 + (count - matching + 0.5) / (matching + 0.5)).ln();
                    let occurrences = *occurrences as f32;
                    rarity * occurrences * 2.2
                        / (occurrences + 1.2 * (0.25 + 0.75 * *length as f32 / average))
                })
                .sum();
            (*position, score)
        })
        .collect();
    let mut by_meaning: Vec<_> = query_vector
        .and_then(|vector| STANDARD.decode(vector).ok())
        .map(|query| {
            candidates
                .iter()
                .filter_map(|(position, _, _)| {
                    let vector = notes[position.0].chunks[position.1].vector.as_ref()?;
                    let score = similarity(&query, &STANDARD.decode(vector).ok()?)?;
                    Some((*position, score))
                })
                .collect()
        })
        .unwrap_or_default();
    let mut fused: HashMap<(usize, usize), f32> = HashMap::new();
    for ranking in [&mut by_words, &mut by_meaning] {
        ranking.sort_by(|left, right| right.1.total_cmp(&left.1).then(left.0.cmp(&right.0)));
        for (rank, (position, _)) in ranking.iter().take(100).enumerate() {
            *fused.entry(*position).or_default() += 1.0 / (RANK_OFFSET + rank as f32);
        }
    }
    let mut ranked: Vec<_> = fused.into_iter().collect();
    ranked.sort_by(|left, right| right.1.total_cmp(&left.1).then(left.0.cmp(&right.0)));
    let mut used: HashMap<usize, usize> = HashMap::new();
    ranked
        .into_iter()
        .map(|(position, _)| position)
        .filter(|(note, _)| {
            let used = used.entry(*note).or_default();
            *used += 1;
            *used <= per_note
        })
        .take(limit)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(path: &str, content: &str) -> IndexedNote {
        IndexedNote {
            path: path.into(),
            title: path.trim_end_matches(".md").into(),
            modified: 1,
            size: 1,
            embedding: None,
            chunks: chunk_note(content),
        }
    }

    #[test]
    fn chunks_follow_headings_and_keep_exact_line_ranges() {
        let content = "Intro\n\n# One\nfirst\n```\n# not a heading\n```\n## Two\nsecond\n";
        let chunks = chunk_note(content);
        let shape: Vec<_> = chunks
            .iter()
            .map(|chunk| (chunk.heading.as_str(), chunk.start_line, chunk.end_line))
            .collect();
        assert_eq!(shape, [("", 1, 2), ("One", 3, 7), ("Two", 8, 9)]);
    }

    #[test]
    fn long_sections_and_long_lines_are_split_without_losing_text() {
        let content = format!("# Long\n{}\n{}", "word ".repeat(600), "é".repeat(2_000));
        let chunks = chunk_note(&content);
        assert!(chunks.len() > 4);
        assert!(
            chunks
                .iter()
                .all(|chunk| chunk.text.len() <= CHUNK_CHARS + 1)
        );
        let letters: usize = chunks
            .iter()
            .map(|chunk| chunk.text.matches('é').count())
            .sum();
        assert_eq!(letters, 2_000);
        assert_eq!(chunks.last().unwrap().end_line, 3);
    }

    #[test]
    fn search_ranks_rare_words_first_and_limits_sections_per_note() {
        let notes = [
            note(
                "Garden.md",
                "# Tomatoes\nwater the tomatoes\n# Basil\nbasil and tomatoes\n# Mint\ntomatoes",
            ),
            note("Work.md", "# Budget\nquarterly budget review"),
            note("日記.md", "今日は庭で働いた"),
        ];
        assert_eq!(search(&notes, "budget?", None, 5, 2), [(1, 0)]);
        assert_eq!(search(&notes, "tomatoes", None, 5, 2).len(), 2);
        assert_eq!(search(&notes, "庭", None, 5, 2), [(2, 0)]);
        assert!(search(&notes, "zebra", None, 5, 2).is_empty());
    }

    #[test]
    fn vectors_find_sections_that_share_no_words() {
        let mut notes = [note("A.md", "alpha"), note("B.md", "beta")];
        notes[0].chunks[0].vector = pack_vector(&[1.0, 0.0]);
        notes[1].chunks[0].vector = pack_vector(&[0.0, 1.0]);
        let query = pack_vector(&[0.1, 0.9]).unwrap();
        assert_eq!(search(&notes, "unrelated", Some(&query), 1, 1), [(1, 0)]);
        assert_eq!(pack_vector(&[0.0, 0.0]), None);
    }
}
