// Stage (phase 2 Requirement 2): a 1920x1080 box scaled to fit the window with empty bars around it.
// A CSS transform keeps the page as normal HTML, so screen readers, Tab order and text selection still work.
import { useEffect, useState, type ReactNode } from "react";
import { stageScale } from "../../shared/stage-fit";

const fit = () => stageScale(window.innerWidth, window.innerHeight);

/** `variant` adds a layout class for another page on the same Stage (for example "dash", the dashboard). */
export function Stage({ children, variant }: { children: ReactNode; variant?: string }) {
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return (
    <div className="stage-frame">
      <div className={variant ? `stage ${variant}` : "stage"} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
