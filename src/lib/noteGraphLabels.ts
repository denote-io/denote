export interface NoteGraphLabelCandidate {
  id: string;
  title: string;
  x: number;
  y: number;
  radius: number;
}

export interface NoteGraphLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
}

export const NOTE_GRAPH_LABEL_HEIGHT = 14;

const LABEL_OFFSET = 5;
const LABEL_GAP = 7;
const CHARACTER_WIDTH = 6.6;
const WIDE_CHARACTER_WIDTH = 11;
const FIRST_WIDE_CODE_POINT = 0x1100;

/** Places labels in priority order, leaving out any that would overlap. */
export function placeNoteGraphLabels(
  candidates: readonly NoteGraphLabelCandidate[],
): NoteGraphLabel[] {
  const placed: NoteGraphLabel[] = [];
  for (const { id, title, x, y, radius } of candidates) {
    const text = truncateLabel(title);
    const label: NoteGraphLabel = {
      id,
      text,
      x: x + radius + LABEL_OFFSET,
      y,
      width: estimateWidth(text),
    };
    if (!placed.some((other) => labelsOverlap(label, other))) {
      placed.push(label);
    }
  }
  return placed;
}

function labelsOverlap(first: NoteGraphLabel, second: NoteGraphLabel): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    Math.abs(first.y - second.y) < NOTE_GRAPH_LABEL_HEIGHT
  );
}

function estimateWidth(text: string): number {
  let width = LABEL_GAP;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    width +=
      codePoint >= FIRST_WIDE_CODE_POINT && character !== "…"
        ? WIDE_CHARACTER_WIDTH
        : CHARACTER_WIDTH;
  }
  return width;
}

function truncateLabel(value: string): string {
  return value.length <= 24 ? value : `${value.slice(0, 21)}…`;
}
