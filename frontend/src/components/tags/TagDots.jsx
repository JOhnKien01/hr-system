import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import TagDot from "./TagDot";

const MAX_DOTS = 3;
const TOOLTIP_WIDTH = 240;

// Compact tag cell for the tables: up to 3 colored dots + "+N". Hover or
// keyboard focus shows a tooltip listing EVERY tag name with its dot. Clicking
// calls `onOpen(anchorRect)` (the parent opens the TagPicker).
export default function TagDots({
  tags = [],
  onOpen,
  canAssign = true,
  recordLabel = "record",
}) {
  const [tooltip, setTooltip] = useState(null);
  const triggerRef = useRef(null);
  const list = Array.isArray(tags) ? tags : [];
  const visible = list.slice(0, MAX_DOTS);
  const extra = list.length - visible.length;
  const names = list.map((tag) => tag.name).join(", ");

  const showTooltip = useCallback(() => {
    if (!list.length || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth || 1024;
    const left = Math.max(8, Math.min(rect.left, viewportWidth - TOOLTIP_WIDTH - 8));
    const below = rect.bottom + 6;
    const placeAbove = below + 160 > (window.innerHeight || 768);
    setTooltip({
      left,
      top: placeAbove ? Math.max(8, rect.top - 8) : below,
      placeAbove,
    });
  }, [list.length]);

  const hideTooltip = useCallback(() => setTooltip(null), []);

  useEffect(() => {
    if (!tooltip) return undefined;
    const close = () => setTooltip(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [tooltip]);

  const handleClick = () => {
    if (!onOpen || !canAssign || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    hideTooltip();
    onOpen(rect);
  };

  return (
    <div
      className="tag-dots"
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
    >
      <button
        type="button"
        ref={triggerRef}
        className={`tag-dots-trigger${canAssign && onOpen ? " is-clickable" : ""}`}
        onClick={handleClick}
        onFocus={showTooltip}
        onBlur={hideTooltip}
        aria-label={
          list.length
            ? `Tags for ${recordLabel}: ${names}${canAssign && onOpen ? ". Press to edit tags." : ""}`
            : canAssign && onOpen
              ? `Add a tag to ${recordLabel}`
              : `No tags for ${recordLabel}`
        }
        aria-haspopup={canAssign && onOpen ? "dialog" : undefined}
      >
        {list.length === 0 && canAssign && onOpen && (
          <span className="tag-dots-add" aria-hidden="true">+</span>
        )}
        {visible.map((tag) => (
          <TagDot key={tag.tag_id} color={tag.color} size={9} />
        ))}
        {extra > 0 && <span className="tag-dots-more">+{extra}</span>}
      </button>

      {tooltip && list.length > 0 && createPortal(
        <div
          className={`tag-tooltip${tooltip.placeAbove ? " tag-tooltip--above" : ""}`}
          role="tooltip"
          style={{
            left: `${tooltip.left}px`,
            top: `${tooltip.top}px`,
            width: `${TOOLTIP_WIDTH}px`,
          }}
        >
          <ul className="tag-tooltip-list">
            {list.map((tag) => (
              <li key={tag.tag_id} className="tag-tooltip-item">
                <TagDot color={tag.color} size={8} />
                <span>{tag.name}</span>
              </li>
            ))}
          </ul>
        </div>,
        document.body
      )}
    </div>
  );
}
