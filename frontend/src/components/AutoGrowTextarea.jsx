import { useCallback, useEffect, useRef } from "react";
import "../styles/components/AutoGrowTextarea.css";

// Multiline employee field: height follows the content. Resetting to "auto"
// before reading scrollHeight lets the box shrink again when text is removed.
export default function AutoGrowTextarea({ value = "", className = "", ...props }) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  // Covers mount, draft restore and programmatic edits — not just typing.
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
