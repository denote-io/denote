import type { EditorTab } from "../types";

interface SanitizeBannerProps {
  tab: EditorTab;
  disabled: boolean;
  onKeep: () => void;
  onReset: () => void;
}

export function SanitizeBanner({
  tab,
  disabled,
  onKeep,
  onReset,
}: SanitizeBannerProps) {
  const failure = tab.sanitizeAttempt?.failure;
  if (!failure) {
    return null;
  }
  return (
    <section className="disk-banner" aria-label={`Sanitize result for ${tab.title}`}>
      <p>
        {tab.title} still cannot open in Rich view. {failure} The file is
        unchanged until you keep or edit this version.
      </p>
      <div className="disk-banner__actions">
        <button
          type="button"
          className="secondary-button"
          disabled={disabled}
          onClick={onKeep}
        >
          Keep changes
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={disabled}
          onClick={onReset}
        >
          Reset file
        </button>
      </div>
    </section>
  );
}
