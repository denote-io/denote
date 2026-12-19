//! The words of a Markdown heading without their formatting.
//!
//! The table of contents does the same in `src/lib/markdown.ts`. Both are
//! tested with `src/lib/plainTitles.fixture.json`.

use std::{collections::HashSet, sync::LazyLock};

const TAG_NAMES_JSON: &str = include_str!("../../../src/lib/htmlTagNames.json");

static TAG_NAMES: LazyLock<HashSet<String>> =
    LazyLock::new(|| serde_json::from_str(TAG_NAMES_JSON).expect("the HTML tag names are valid"));

/// Reads the text after `# `. The note is needed to tell links from brackets.
pub(super) fn plain_title(heading: &str, note: &str) -> String {
    plain_text(without_closing_marker(heading.trim()), note)
        .trim()
        .to_string()
}

fn without_closing_marker(heading: &str) -> &str {
    let text = heading.trim_end_matches('#');
    if text.is_empty() || (text.len() < heading.len() && text.ends_with([' ', '\t'])) {
        text.trim_end()
    } else {
        heading
    }
}

enum Piece {
    Text(String),
    Markers(Markers),
}

/// A run such as `**` that can start or end formatted text.
struct Markers {
    marker: char,
    length: usize,
    left: usize,
    opens: bool,
    closes: bool,
}

fn plain_text(source: &str, note: &str) -> String {
    let mut pieces = Vec::new();
    let mut text = String::new();
    let mut offset = 0;
    while let Some(character) = source[offset..].chars().next() {
        let rest = &source[offset..];
        let found = match character {
            '\\' => escaped(rest),
            '`' => code(rest),
            '&' => reference(rest),
            '<' => angle(rest),
            '[' | '!' => link(rest, note),
            _ => None,
        };
        if let Some((value, length)) = found {
            text.push_str(&value);
            offset += length;
            continue;
        }
        let length = match character {
            '*' | '_' | '~' | '=' | '`' => {
                rest.chars().take_while(|next| *next == character).count()
            }
            _ => character.len_utf8(),
        };
        let formats = match character {
            '*' | '_' => true,
            '~' | '=' => length == 2,
            _ => false,
        };
        if formats {
            pieces.push(Piece::Text(std::mem::take(&mut text)));
            pieces.push(Piece::Markers(markers(source, offset, length, character)));
        } else {
            text.push_str(&rest[..length]);
        }
        offset += length;
    }
    pieces.push(Piece::Text(text));
    pair_markers(&mut pieces);
    pieces
        .into_iter()
        .map(|piece| match piece {
            Piece::Text(text) => text,
            Piece::Markers(Markers { marker, left, .. }) => marker.to_string().repeat(left),
        })
        .collect()
}

fn escaped(rest: &str) -> Option<(String, usize)> {
    let next = rest[1..].chars().next()?;
    next.is_ascii_punctuation().then(|| (next.to_string(), 2))
}

fn code(rest: &str) -> Option<(String, usize)> {
    let (content, length) = code_span(rest)?;
    let padded = content.len() > 2
        && content.starts_with(' ')
        && content.ends_with(' ')
        && !content.trim().is_empty();
    let content = if padded {
        &content[1..content.len() - 1]
    } else {
        content
    };
    Some((content.to_string(), length))
}

fn code_span(rest: &str) -> Option<(&str, usize)> {
    let run = |text: &str| text.bytes().take_while(|byte| *byte == b'`').count();
    let fence = run(rest);
    let mut offset = fence;
    while let Some(next) = rest[offset..].find('`') {
        let length = run(&rest[offset + next..]);
        if length == fence {
            return Some((&rest[fence..offset + next], offset + next + length));
        }
        offset += next + length;
    }
    None
}

fn reference(rest: &str) -> Option<(String, usize)> {
    let end = rest.find(';').filter(|end| *end <= 12)?;
    let name = &rest[1..end];
    let character = match name {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        "nbsp" => '\u{a0}',
        "copy" => '©',
        "reg" => '®',
        "trade" => '™',
        "hellip" => '…',
        "ndash" => '\u{2013}',
        "mdash" => '\u{2014}',
        "rarr" => '→',
        "larr" => '←',
        _ => {
            let digits = name.strip_prefix('#')?;
            let code = match digits.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                None => digits.parse().ok()?,
            };
            char::from_u32(code).filter(|character| *character != '\0')?
        }
    };
    Some((character.to_string(), end + 1))
}

/// A comment, a link in angle brackets, or a tag. Other text such as `<name>` stays.
fn angle(rest: &str) -> Option<(String, usize)> {
    if rest.starts_with("<!--") {
        return rest.find("-->").map(|end| (String::new(), end + 3));
    }
    let end = tag_end(rest)?;
    let body = &rest[1..end];
    if !body.contains(char::is_whitespace) {
        let scheme = body.split_once(':').is_some_and(|(scheme, _)| {
            (2..=32).contains(&scheme.len())
                && scheme.starts_with(|first: char| first.is_ascii_alphabetic())
                && scheme
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || "+.-".contains(character))
        });
        let email = !body.contains('/')
            && body
                .split_once('@')
                .is_some_and(|(user, host)| !user.is_empty() && !host.is_empty());
        if scheme || email {
            return Some((body.to_string(), end + 1));
        }
    }
    let name_source = body.strip_prefix('/').unwrap_or(body);
    if !name_source.starts_with(|first: char| first.is_ascii_alphabetic()) {
        return None;
    }
    let name = name_source
        .split(|character: char| !character.is_ascii_alphanumeric() && character != '-')
        .next()?;
    let markup = name.starts_with(|first: char| first.is_ascii_uppercase())
        || TAG_NAMES.contains(name)
        || body.contains(['=', '"', '\'', '`'])
        || body.trim_end().ends_with('/');
    markup.then(|| (String::new(), end + 1))
}

/// Where the tag ends, without the `>` in its attributes.
fn tag_end(rest: &str) -> Option<usize> {
    let mut quote = None;
    let mut after_equals = false;
    for (offset, character) in rest.char_indices().skip(1) {
        match (quote, character) {
            (Some(open), _) if open == character => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') if after_equals => quote = Some(character),
            (None, '>') => return Some(offset),
            (None, '<') => return None,
            _ => {}
        }
        after_equals = character == '=' || (after_equals && character.is_whitespace());
    }
    None
}

/// A link or an image, with its address or with a label that the note defines.
fn link(rest: &str, note: &str) -> Option<(String, usize)> {
    let start = usize::from(rest.starts_with('!'));
    if !rest[start..].starts_with('[') {
        return None;
    }
    let close = closing_bracket(&rest[start..])? + start;
    let label = &rest[start + 1..close];
    let after = &rest[close + 1..];
    if start == 0 && label.starts_with('^') {
        return is_defined(label, note).then(|| (String::new(), close + 1));
    }
    let length = if let Some(length) = address_length(after) {
        length
    } else if let Some(end) = after
        .starts_with('[')
        .then(|| closing_bracket(after))
        .flatten()
    {
        let explicit = &after[1..end];
        is_defined(if explicit.is_empty() { label } else { explicit }, note).then_some(end + 1)?
    } else {
        is_defined(label, note).then_some(0)?
    };
    Some((plain_text(label, note), close + 1 + length))
}

fn closing_bracket(rest: &str) -> Option<usize> {
    let mut depth = 0;
    let mut offset = 0;
    while let Some(character) = rest[offset..].chars().next() {
        let skipped = match character {
            '\\' => escaped(&rest[offset..]).map(|(_, length)| length),
            '`' => code_span(&rest[offset..]).map(|(_, length)| length),
            _ => None,
        };
        match character {
            '[' => depth += 1,
            ']' => depth -= 1,
            _ => {}
        }
        if depth == 0 {
            return Some(offset);
        }
        offset += skipped.unwrap_or(character.len_utf8());
    }
    None
}

/// The length of `(address "title")`.
fn address_length(rest: &str) -> Option<usize> {
    let inner = rest.strip_prefix('(')?;
    let lead = inner.len() - inner.trim_start().len();
    let address = &inner[lead..];
    let end = if address.starts_with('<') {
        address.find('>')? + 1
    } else {
        let mut depth = 0;
        let mut escape = false;
        address
            .char_indices()
            .find(|(_, character)| {
                if std::mem::take(&mut escape) {
                    return false;
                }
                match character {
                    '\\' => escape = true,
                    '(' => depth += 1,
                    ')' if depth == 0 => return true,
                    ')' => depth -= 1,
                    _ => {}
                }
                character.is_whitespace()
            })?
            .0
    };
    let after = &address[end..];
    let title = after.trim_start();
    let mut offset = 1 + lead + end + (after.len() - title.len());
    if let Some(quote) = title.chars().next().filter(|quote| "\"'(".contains(*quote)) {
        let closing = if quote == '(' { ')' } else { quote };
        let length = title[1..].find(closing)? + 2;
        let trail = &title[length..];
        offset += length + (trail.len() - trail.trim_start().len());
    }
    rest[offset..].starts_with(')').then_some(offset + 1)
}

fn is_defined(label: &str, note: &str) -> bool {
    let normalized = |label: &str| {
        label
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase()
    };
    let wanted = normalized(label);
    !wanted.is_empty()
        && note.lines().any(|line| {
            let line = line.trim_start_matches([' ', '\t', '>']);
            line.starts_with('[')
                && closing_bracket(line).is_some_and(|end| {
                    line[end + 1..].starts_with(':') && normalized(&line[1..end]) == wanted
                })
        })
}

/// Whether a run can open or close, by the characters around it.
fn markers(source: &str, offset: usize, length: usize, marker: char) -> Markers {
    let before = source[..offset].chars().next_back();
    let after = source[offset + length..].chars().next();
    let is_space = |character: Option<char>| character.is_none_or(char::is_whitespace);
    let is_mark = |character: Option<char>| {
        character.is_some_and(|it| !it.is_alphanumeric() && !it.is_whitespace())
    };
    let left = !is_space(after) && (!is_mark(after) || is_space(before) || is_mark(before));
    let right = !is_space(before) && (!is_mark(before) || is_space(after) || is_mark(after));
    let (opens, closes) = match marker {
        '_' => (
            left && (!right || is_mark(before)),
            right && (!left || is_mark(after)),
        ),
        '~' | '=' => (!is_space(after), !is_space(before)),
        _ => (left, right),
    };
    Markers {
        marker,
        length,
        left: length,
        opens,
        closes,
    }
}

/// Takes away the markers that belong together, as CommonMark pairs them.
fn pair_markers(pieces: &mut [Piece]) {
    let runs: Vec<usize> = pieces
        .iter()
        .enumerate()
        .filter_map(|(index, piece)| matches!(piece, Piece::Markers(_)).then_some(index))
        .collect();
    for closer in 0..runs.len() {
        let mut opener = closer;
        while opener > 0 {
            opener -= 1;
            let (head, tail) = pieces.split_at_mut(runs[closer]);
            let (Piece::Markers(open), Piece::Markers(close)) =
                (&mut head[runs[opener]], &mut tail[0])
            else {
                break;
            };
            if !close.closes || close.left == 0 {
                break;
            }
            let thirds = open.marker.is_ascii_punctuation()
                && (open.closes || close.opens)
                && (open.length + close.length) % 3 == 0
                && (open.length % 3 != 0 || close.length % 3 != 0);
            if !open.opens
                || open.left == 0
                || open.marker != close.marker
                || (thirds && "*_".contains(open.marker))
            {
                continue;
            }
            let used = if open.left >= 2 && close.left >= 2 {
                2
            } else {
                1
            };
            open.left -= used;
            close.left -= used;
            // Markers in between have no partner any more.
            for index in &runs[opener + 1..closer] {
                if let Piece::Markers(between) = &mut pieces[*index] {
                    between.opens = false;
                }
            }
            opener += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::plain_title;

    const CASES_JSON: &str = include_str!("../../../src/lib/plainTitles.fixture.json");

    #[test]
    fn reads_titles_like_the_table_of_contents() {
        let cases: Vec<(String, String)> = serde_json::from_str(CASES_JSON).unwrap();
        for (source, expected) in cases {
            let note = format!("# {source}\n\n[ref]: https://example.test\n\n[^1]: Text");
            assert_eq!(plain_title(&source, &note), expected, "{source}");
        }
    }

    #[test]
    fn keeps_unfinished_syntax_as_text() {
        for source in [
            "[",
            "![",
            "`",
            "<",
            "&",
            "\\",
            "[a](",
            "[a](b",
            "<a href=\"",
            "***",
            "&#x110000;",
        ] {
            assert_eq!(plain_title(source, ""), source);
        }
    }
}
