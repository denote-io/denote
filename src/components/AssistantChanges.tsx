import { useMemo, useState } from "react";
import { errorMessage } from "../lib/api";
import { changeLines, type AssistantChange, type UsableChange } from "../lib/assistant";

const CHANGE_LABELS: Record<UsableChange["type"], string> = {
  edit: "Edit",
  create: "New note",
  move: "Move",
};

const LINE_MARKS = { added: "+", removed: "-", context: " ", gap: "" } as const;

function ChangeDiff({ path, before, after }: { path: string; before: string; after: string }) {
  const lines = useMemo(() => changeLines(before, after), [before, after]);
  return <div className="assistant-diff" role="region" tabIndex={0} aria-label={`Changes in ${path}`}>
    {lines.map((line, index) => {
      const content = <><span aria-hidden="true">{LINE_MARKS[line.kind]}</span>{line.text || " "}</>;
      const className = `assistant-diff__line assistant-diff__line--${line.kind}`;
      if (line.kind === "added") return <ins key={index} className={className}>{content}</ins>;
      if (line.kind === "removed") return <del key={index} className={className}>{content}</del>;
      if (line.kind === "gap") return <span key={index} className={className} aria-label="Unchanged lines hidden">⋯</span>;
      return <span key={index} className={className}>{content}</span>;
    })}
  </div>;
}

function Change({ change, onApply, onDismiss, onReview }: {
  change: AssistantChange;
  onApply: (change: UsableChange) => Promise<void>;
  onDismiss: () => void;
  onReview: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (change.type === "unusable") {
    return <li className="assistant-change">
      <strong>{change.path || "Unreadable change"}</strong>
      <p className="authoring-muted">This suggestion cannot be used. {change.reason}</p>
    </li>;
  }
  const accept = async () => {
    setBusy(true);
    setError("");
    try {
      await onApply(change);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };
  return <li className="assistant-change">
    <strong>{CHANGE_LABELS[change.type]}: {change.path}</strong>
    {change.type === "move" ? <p>Moves to {change.to}. Links to this note are updated.</p> :
      <ChangeDiff path={change.path} before={change.type === "edit" ? change.before : ""} after={change.after} />}
    {error ? <p role="alert" className="authoring-error">{error}</p> : null}
    <div className="authoring-actions">
      <button type="button" className="secondary-button" disabled={busy} aria-label={`Accept change to ${change.path}`}
        onClick={() => void accept()}>{busy ? "Applying…" : "Accept"}</button>
      <button type="button" className="secondary-button" disabled={busy} aria-label={`Dismiss change to ${change.path}`}
        onClick={onDismiss}>Dismiss</button>
      {error ? <button type="button" className="secondary-button" onClick={onReview}>Compare again</button> : null}
    </div>
  </li>;
}

export function AssistantChanges({ changes, settled, onApply, onSettle, onReview }: {
  changes: AssistantChange[] | undefined;
  settled: readonly string[];
  onApply: (change: UsableChange) => Promise<void>;
  onSettle: (path: string) => void;
  onReview: () => void;
}) {
  if (!changes) {
    return <button type="button" className="secondary-button" onClick={onReview}>Review suggested changes</button>;
  }
  const open = changes.filter((change) => !settled.includes(change.path));
  return <section aria-label="Suggested changes">
    <p role="status">{open.length === 0 ? "No suggested changes left to review." :
      `${open.length} suggested ${open.length === 1 ? "change" : "changes"}. Nothing is written until you accept.`}</p>
    <ul className="assistant-changes">
      {open.map((change, index) => <Change key={`${change.type}:${change.path}:${index}`} change={change} onReview={onReview}
        onDismiss={() => onSettle(change.path)}
        onApply={async (usable) => { await onApply(usable); onSettle(usable.path); }} />)}
    </ul>
  </section>;
}
