import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, X } from "lucide-react";
import { GUIDES } from "./guideSteps";
import "./guide.css";
import { useI18n } from "@/i18n";

// End the tour if a step's target hasn't appeared after this long
// (e.g. the user closed the document mid-tour).
const MISSING_TARGET_TIMEOUT = 1500;
const GAP = 12;
const MARGIN = 8;

/**
 * The "?" button (top right of the toolbar) plus the tour it starts.
 * `mode` picks the tour: "viewer", "editor" or "start".
 */
export default function GuideButton({ mode }) {
  const { t } = useI18n();
  const [tour, setTour] = useState(null); // { mode, index }

  // Switching between viewer / editor / start screen ends the tour.
  const [previousMode, setPreviousMode] = useState(mode);
  if (mode !== previousMode) {
    setPreviousMode(mode);
    setTour(null);
  }

  const steps = tour ? GUIDES[tour.mode] : null;
  const step = steps?.[tour.index];

  const stop = () => setTour(null);
  const next = () =>
    setTour((current) => {
      if (!current) return null;
      const index = current.index + 1;
      return index < GUIDES[current.mode].length ? { ...current, index } : null;
    });

  return (
    <>
      <button
        type="button"
        data-guide="guide"
        className={`guide-button ${tour ? "active" : ""}`}
        title={t("Guide")}
        aria-label={t("Guide")}
        onClick={() => setTour(tour ? null : { mode, index: 0 })}
      >
        <CircleHelp size={20} strokeWidth={1.8} />
      </button>

      {step &&
        createPortal(
          <GuideStep
            key={`${tour.mode}-${tour.index}`}
            step={step}
            index={tour.index}
            total={steps.length}
            onNext={next}
            onCancel={stop}
          />,
          document.body
        )}
    </>
  );
}

function GuideStep({ step, index, total, onNext, onCancel }) {
  const { t } = useI18n();
  const popupRef = useRef(null);
  const [layout, setLayout] = useState(null);

  // Latest callbacks, so the listeners below don't need to re-subscribe.
  const callbacks = useRef({ onNext, onCancel });
  useLayoutEffect(() => {
    callbacks.current = { onNext, onCancel };
  });

  // Track the target's position every frame (it can move: dropdowns open,
  // panels resize, the page scrolls) and place the popup next to it.
  useEffect(() => {
    let frame;
    let missingSince = null;
    let previousKey = "";

    const tick = () => {
      const target = findTarget(step.target);
      const rect = target?.getBoundingClientRect();
      const visible = rect && rect.width > 0 && rect.height > 0;

      if (!visible) {
        missingSince ??= performance.now();
        if (performance.now() - missingSince > MISSING_TARGET_TIMEOUT) {
          callbacks.current.onCancel();
          return;
        }
        if (previousKey !== "hidden") {
          previousKey = "hidden";
          setLayout(null);
        }
      } else {
        missingSince = null;
        const popup = popupRef.current;
        const next = computeLayout(
          rect,
          popup?.offsetWidth ?? 280,
          popup?.offsetHeight ?? 120,
          step.placement ?? "bottom"
        );
        const key = JSON.stringify(next);
        if (key !== previousKey) {
          previousKey = key;
          setLayout(next);
        }
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // Advance when the user performs the suggested action.
  useEffect(() => {
    const advance = step.advance;
    if (!advance) return;

    if (advance.type === "click") {
      const onClick = (event) => {
        const target = findTarget(step.target);
        if (target && target.contains(event.target)) {
          callbacks.current.onNext();
        }
      };
      // Capture phase: runs even if the button stops propagation.
      document.addEventListener("click", onClick, true);
      return () => document.removeEventListener("click", onClick, true);
    }

    if (advance.type === "event") {
      const onEvent = () => callbacks.current.onNext();
      window.addEventListener(advance.name, onEvent);
      return () => window.removeEventListener(advance.name, onEvent);
    }
  }, [step]);

  // Escape cancels the tour.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") callbacks.current.onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isLast = index === total - 1;
  const ready = layout !== null;

  return (
    <>
      {ready && (
        <div
          className="guide-highlight"
          style={{
            top: layout.highlight.top,
            left: layout.highlight.left,
            width: layout.highlight.width,
            height: layout.highlight.height,
          }}
        />
      )}

      <div
        ref={popupRef}
        role="dialog"
        aria-live="polite"
        aria-label={step.title}
        className={`guide-popup guide-popup--${layout?.placement ?? "bottom"}`}
        style={{
          top: layout?.top ?? -9999,
          left: layout?.left ?? -9999,
          visibility: ready ? "visible" : "hidden",
          "--guide-arrow": `${layout?.arrow ?? 0}px`,
        }}
      >
        <div className="guide-popup__header">
          <span className="guide-popup__title">{t(step.title)}</span>
          <button
            type="button"
            className="guide-popup__close"
            aria-label={t("Cancel guide")}
            title={t("Cancel guide")}
            onClick={onCancel}
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>

        <p className="guide-popup__text">{t(step.text)}</p>

        <div className="guide-popup__footer">
          <span className="guide-popup__count">
            {index + 1} / {total}
          </span>

          <div className="guide-popup__actions">
            <button
              type="button"
              className="guide-popup__secondary"
              onClick={onCancel}
            >
              {t("Cancel")}
            </button>

            {!step.advance && (
              <button
                type="button"
                className="guide-popup__primary"
                onClick={onNext}
              >
                {isLast ? t("Finish") : t("Next")}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// A toolbar button that moved into the "More" menu (narrow window, long
// translation) is pointed at through the More button instead.
function findTarget(selector) {
  const target = document.querySelector(selector);
  const rect = target?.getBoundingClientRect();
  if (rect && rect.width > 0 && rect.height > 0) return target;

  const id = /^\[data-guide="([^"]+)"\]$/.exec(selector)?.[1];
  const more = id && document.querySelector(`[data-guide-more~="${CSS.escape(id)}"]`);
  return more ?? target;
}

// --------------------------------------------------
// Positioning
// --------------------------------------------------

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

function computeLayout(rect, width, height, preferred) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const round = Math.round;

  // Large targets (e.g. the page canvas): place the popup inside, near the top.
  let placement = preferred;
  if (placement === "bottom" && rect.height > vh * 0.5) placement = "inside";

  // Flip when there isn't room on the preferred side.
  if (placement === "bottom" && rect.bottom + GAP + height > vh - MARGIN) placement = "top";
  if (placement === "top" && rect.top - GAP - height < MARGIN) placement = "bottom";
  if (placement === "right" && rect.right + GAP + width > vw - MARGIN) placement = "left";
  if (placement === "left" && rect.left - GAP - width < MARGIN) placement = "right";

  let top;
  let left;
  let arrow = 0;

  if (placement === "bottom" || placement === "top") {
    const centerX = rect.left + rect.width / 2;
    left = clamp(centerX - width / 2, MARGIN, vw - width - MARGIN);
    top = placement === "bottom" ? rect.bottom + GAP : rect.top - GAP - height;
    arrow = clamp(centerX - left, 16, width - 16);
  } else if (placement === "right" || placement === "left") {
    // Anchor tall targets (sidebars) near their top rather than the middle.
    const anchorY = rect.top + Math.min(rect.height / 2, 40);
    top = clamp(anchorY - 28, MARGIN, vh - height - MARGIN);
    left = placement === "right" ? rect.right + GAP : rect.left - GAP - width;
    arrow = clamp(anchorY - top, 14, height - 14);
  } else {
    // inside
    left = clamp(rect.left + rect.width / 2 - width / 2, MARGIN, vw - width - MARGIN);
    top = clamp(rect.top + 24, MARGIN, vh - height - MARGIN);
  }

  const pad = 4;
  return {
    placement,
    top: round(top),
    left: round(left),
    arrow: round(arrow),
    highlight: {
      top: round(rect.top - pad),
      left: round(rect.left - pad),
      width: round(rect.width + pad * 2),
      height: round(rect.height + pad * 2),
    },
  };
}
