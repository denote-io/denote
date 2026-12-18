import { GitCompare, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { diffVersions, type DiffLine } from "../lib/diskState";

export interface DiskVersionDialogState {
  title: string;
  /** Where the other version comes from, for example a commit. */
  source: string;
  loading: boolean;
  /** Shown instead of a comparison, for example when nothing was found. */
  message: string | null;
  current: string;
  other: string | null;
  binary: boolean;
  primary: { label: string; run: () => void } | null;
  secondary: { label: string; run: () => void } | null;
}

interface DiskVersionDialogProps {
  state: DiskVersionDialogState | null;
  onClose: () => void;
}

const MARKERS: Record<DiffLine["kind"], string> = {
  added: "+",
  removed: "-",
  same: " ",
  gap: "…",
};

export function DiskVersionDialog({ state, onClose }: DiskVersionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [lines, setLines] = useState<DiffLine[] | "failed" | null>(null);
  const open = state !== null;
  const current = state?.current ?? "";
  const other = state?.other ?? null;
  const comparable = other !== null && !state?.binary;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    setLines(null);
    if (!comparable) {
      return;
    }
    let active = true;
    diffVersions(current, other)
      .then((result) => {
        if (active) setLines(result ?? "failed");
      })
      .catch((caught) => {
        console.error("Unable to compare versions:", caught);
        if (active) setLines("failed");
      });
    return () => {
      active = false;
    };
  }, [comparable, current, other]);

  const note =
    state?.message ??
    (state?.loading
      ? "Reading…"
      : state?.binary && other !== null
        ? "This file is not text, so its versions cannot be shown side by side."
        : lines === "failed"
          ? "These versions differ too much to show here."
          : lines !== null && lines.every((line) => line.kind === "same" || line.kind === "gap")
            ? "Both versions are the same."
            : comparable && lines === null
              ? "Comparing…"
              : null);

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog disk-version-dialog"
      aria-labelledby="disk-version-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) onClose();
      }}
    >
      <header className="dialog-header">
        <div>
          <span className="dialog-kicker">
            <GitCompare aria-hidden="true" size={15} />
            {state?.source}
          </span>
          <h2 id="disk-version-title">{state?.title}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Close comparison"
          onClick={onClose}
        >
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {note ? (
        <p className="dialog-empty" role="status">
          {note}
        </p>
      ) : null}
      {Array.isArray(lines) && note === null ? (
        <div className="disk-version-diff" tabIndex={0} aria-label="Changed lines">
          <p>− your version, + the other version</p>
          <pre>
            {lines.map((line, index) => (
              <span key={index} data-line={line.kind}>
                {`${MARKERS[line.kind]} ${line.text}\n`}
              </span>
            ))}
          </pre>
        </div>
      ) : null}
      {state?.primary || state?.secondary ? (
        <footer className="disk-version-dialog__actions">
          {state.secondary ? (
            <button
              type="button"
              className="secondary-button"
              disabled={state.loading}
              onClick={state.secondary.run}
            >
              {state.secondary.label}
            </button>
          ) : null}
          {state.primary ? (
            <button
              type="button"
              className="primary-button"
              disabled={state.loading}
              onClick={state.primary.run}
            >
              {state.primary.label}
            </button>
          ) : null}
        </footer>
      ) : null}
    </dialog>
  );
}
