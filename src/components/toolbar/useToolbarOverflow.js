import { useLayoutEffect, useState } from "react";

/**
 * Decides which toolbar buttons fit on one line; the rest go into the
 * "More" menu. Works for any language: widths are measured, not guessed.
 *
 * boxRef:     the toolbar row. Its direct children without
 *             data-collapse-key / data-overflow-more are always shown
 *             ("fixed": logo, Files, Tools, guide, profile, ...).
 * measureRef: a hidden copy of every collapsible button
 *             ([data-measure-key="<key>"]) plus the More button
 *             ([data-measure-key="__more"]), so widths are known even for
 *             buttons that are currently hidden.
 * items:      [{ key, priority }] — higher priority stays visible longer.
 *
 * Second step, when even the fixed buttons don't fit: `compact` turns
 * buttons with an icon into icon-only. Their labels are marked
 * data-compact-label="<key>" in the toolbar, and measured from hidden
 * copies ([data-measure-label="<key>"]) so the decision never depends on
 * whether compact mode is currently on (no flip-flopping).
 *
 * Returns { hidden: Set of keys to hide, compact: boolean }.
 */
export default function useToolbarOverflow(boxRef, measureRef, items) {
  const [hidden, setHidden] = useState(() => new Set());
  const [compact, setCompact] = useState(false);

  // Re-run when the set of items (or their order) changes.
  const signature = items.map((item) => `${item.key}:${item.priority}`).join("|");

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return undefined;

    const compute = () => {
      const style = getComputedStyle(box);
      const gap = parseFloat(style.columnGap) || 0;
      const available =
        box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

      const widths = {};
      measure.querySelectorAll("[data-measure-key]").forEach((element) => {
        widths[element.dataset.measureKey] = element.getBoundingClientRect().width;
      });

      // Full label width + the gap to its icon, per compactable label.
      const labelWidths = {};
      measure.querySelectorAll("[data-measure-label]").forEach((element) => {
        labelWidths[element.dataset.measureLabel] = element.getBoundingClientRect().width;
      });
      const labelSaving = (element) =>
        (labelWidths[element.dataset.compactLabel] ?? 0) +
        (parseFloat(getComputedStyle(element.parentElement).columnGap) || 0);

      // Width of the fixed buttons with their full labels.
      let used = 0;
      let count = 0;
      const isCompact = box.classList.contains("toolbar_box--compact");
      for (const child of box.children) {
        if (child === measure || child.dataset.collapseKey || "overflowMore" in child.dataset) continue;
        used += child.getBoundingClientRect().width;
        count += 1;
        if (isCompact) {
          // Labels are hidden right now: add their full width back.
          child.querySelectorAll("[data-compact-label]").forEach((label) => {
            used += labelSaving(label);
          });
        }
      }
      used += Math.max(0, count - 1) * gap;

      const width = (key) => (widths[key] ?? 0) + gap;
      const all = items.reduce((sum, item) => sum + width(item.key), 0);

      let next;
      let nextCompact = false;
      if (used + all <= available) {
        next = new Set();
      } else {
        // Keep the most important buttons that fit next to the More button.
        let budget = available - used - width("__more");
        if (budget < 0) {
          // Not even the fixed buttons fit: icon-only buttons, and every
          // optional button stays in More (a narrower window never shows
          // more buttons than a wider one).
          nextCompact = true;
          budget = -Infinity;
        }
        const keep = new Set();
        [...items]
          .sort((a, b) => b.priority - a.priority)
          .forEach((item) => {
            if (width(item.key) <= budget) {
              keep.add(item.key);
              budget -= width(item.key);
            } else {
              budget = -Infinity; // keep priority order: nothing lower slips in
            }
          });
        next = new Set(items.map((item) => item.key).filter((key) => !keep.has(key)));
      }

      setHidden((current) =>
        current.size === next.size && [...next].every((key) => current.has(key)) ? current : next
      );
      setCompact(nextCompact);
    };

    compute();

    // Window resizes, language changes and late-loading fonts all change sizes.
    const observer = new ResizeObserver(compute);
    const observeChildren = () => {
      for (const child of box.children) {
        if (!child.dataset.collapseKey && !("overflowMore" in child.dataset)) observer.observe(child);
      }
    };
    observer.observe(box);
    observer.observe(measure);
    observeChildren();

    // Fixed buttons that appear or disappear (e.g. Signature once a document
    // is open) change the space left for the others.
    const mutations = new MutationObserver(() => {
      observeChildren();
      compute();
    });
    mutations.observe(box, { childList: true });

    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return { hidden, compact };
}
