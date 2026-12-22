import { DEFAULT_TAG_COLOR } from "../../utils/tagColor";
import "../../styles/components/Tags.css";

// Small colored circle for a tag. The CSS outline keeps light and dark custom
// colors visible in both themes. Decorative: always paired with a name or an
// aria-label from its parent.
export default function TagDot({ color, size = 8, className = "" }) {
  return (
    <span
      className={`tag-dot${className ? ` ${className}` : ""}`}
      style={{
        backgroundColor: color || DEFAULT_TAG_COLOR,
        width: size,
        height: size,
      }}
      aria-hidden="true"
    />
  );
}
