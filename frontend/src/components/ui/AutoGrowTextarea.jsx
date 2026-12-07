import { useCallback, useEffect, useRef } from "react";
import "../../styles/components/AutoGrowTextarea.css";

// Shared multiline field: height follows the content. Resetting to "auto"
// before reading scrollHeight lets the box shrink again when text is removed.
// Past maxHeight the field stops growing and scrolls internally, so a long
// description can never push its form or modal out of shape. resize is forced
// off inline because many field stylesheets still declare resize: vertical.
export default function AutoGrowTextarea({
  value = "",
  className = "",
  minHeight = 0,
  maxHeight = 320,
  style,
  onInput,
  ...props
}) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    el.style.height = "auto";

    const naturalHeight = el.scrollHeight;
    const min = Number(minHeight) || 0;
    const max = Number(maxHeight) || 0;
    const height = Math.max(naturalHeight, min);

    el.style.height = `${max > 0 ? Math.min(height, max) : height}px`;
    el.style.overflowY = max > 0 && height > max ? "auto" : "hidden";
  }, [minHeight, maxHeight]);

  // Covers mount, draft restore, prefilled edits and programmatic updates —
  // not just typing.
  useEffect(() => {
    resize();
  }, [value, resize]);

  return (
    <textarea
      ref={ref}
      value={value}
      className={`auto-grow-textarea ${className}`.trim()}
      style={{ ...style, resize: "none" }}
      onInput={(event) => {
        resize();
        onInput?.(event);
      }}
      {...props}
    />
  );
}
