import { memo, type ReactNode } from "react";

interface PaneSurfaceProps {
  visible: boolean;
  render: (visible: boolean) => ReactNode;
}

/**
 * Holds the editor of one tab. A hidden editor renders once more to learn that
 * it is hidden, then not at all, so it costs nothing while another is in use.
 */
export const PaneSurface = memo(
  function PaneSurface({ visible, render }: PaneSurfaceProps) {
    return (
      <div className="pane-surface" hidden={!visible}>
        {render(visible)}
      </div>
    );
  },
  (previous, next) => !previous.visible && !next.visible,
);
