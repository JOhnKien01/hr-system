import { useCallback, useEffect, useRef } from "react";

// Textarea that grows with its content. Height is reset to "auto"
// then set to the scrollHeight on every value change, so long text
// expands the box vertically instead of scrolling inside a fixed
// one. Growth is capped at maxHeight, after which the box scrolls
// internally.
export default function AutoGrowTextarea({
  value,
  maxHeight = 220,
  className = "",
  ...props
}) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [maxHeight]);

  // Keep height in sync with programmatic/value changes too,
  // not just typing (covers mount and editor activation).
  useEffect(() => {
    resize();
  }, [value, resize]);

  return (
    <textarea
      ref={ref}
      value={value}
      className={`auto-grow-textarea ${className}`.trim()}
      onInput={resize}
      {...props}
    />
  );
}
