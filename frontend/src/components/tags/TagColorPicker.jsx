import { useState } from "react";
import TagDot from "./TagDot";
import {
  DEFAULT_TAG_COLOR,
  TAG_COLOR_PRESETS,
  normalizeHexColor,
  parseTagColorInput,
} from "../../utils/tagColor";

// Tag color form: 8 preset swatches, a custom color wheel, and a text field
// that accepts #RRGGBB (or #RGB) and rgb()/rgba() text. `value` is always the
// last valid HEX color; `onChange` fires only with a valid uppercase #RRGGBB.
export default function TagColorPicker({ value, onChange, disabled = false, idPrefix = "tag-color" }) {
  const current = normalizeHexColor(value) || DEFAULT_TAG_COLOR;
  const [text, setText] = useState(current);
  const [invalid, setInvalid] = useState(false);
  const [lastValue, setLastValue] = useState(current);

  // Keep the text field in sync when the parent changes the value (for
  // example when a preset or the color wheel is picked). Adjusting state
  // during render is the React-recommended way to follow a prop change.
  if (current !== lastValue) {
    setLastValue(current);
    setText(current);
    setInvalid(false);
  }

  const applyColor = (hex) => {
    onChange?.(hex);
  };

  const handleText = (raw) => {
    setText(raw);
    const parsed = parseTagColorInput(raw);
    if (parsed) {
      setInvalid(false);
      if (parsed !== current) applyColor(parsed);
    } else {
      setInvalid(Boolean(raw.trim()));
    }
  };

  const handleTextBlur = () => {
    const parsed = parseTagColorInput(text);
    if (parsed) {
      setInvalid(false);
      setText(parsed);
      if (parsed !== current) applyColor(parsed);
    } else if (!text.trim()) {
      setInvalid(false);
      setText(current);
    }
  };

  return (
    <div className="tag-color-picker">
      <div className="tag-color-presets" role="group" aria-label="Preset tag colors">
        {TAG_COLOR_PRESETS.map((preset) => {
          const selected = preset.value === current;
          return (
            <button
              key={preset.value}
              type="button"
              className={`tag-color-swatch${selected ? " is-selected" : ""}`}
              onClick={() => applyColor(preset.value)}
              disabled={disabled}
              aria-label={preset.name}
              aria-pressed={selected}
              title={preset.name}
            >
              <TagDot color={preset.value} size={16} />
            </button>
          );
        })}
      </div>

      <div className="tag-color-custom">
        <label className="tag-color-wheel" title="Custom color">
          <span className="tag-color-wheel-label">Custom</span>
          <input
            type="color"
            value={current}
            onChange={(event) => applyColor(normalizeHexColor(event.target.value) || current)}
            disabled={disabled}
            aria-label="Pick a custom tag color"
          />
        </label>
        <input
          type="text"
          className={`tag-color-text${invalid ? " is-invalid" : ""}`}
          value={text}
          onChange={(event) => handleText(event.target.value)}
          onBlur={handleTextBlur}
          disabled={disabled}
          maxLength={32}
          placeholder="#3B82F6 or rgb(59, 130, 246)"
          aria-label="HEX or RGB tag color"
          id={`${idPrefix}-text`}
        />
      </div>
      {invalid && (
        <p className="tag-field-hint tag-field-hint--error" role="alert">
          Use a HEX code like #3B82F6, or rgb(59, 130, 246).
        </p>
      )}

      <div className="tag-color-preview" aria-live="polite">
        <TagDot color={current} size={10} />
        <span className="tag-sample-chip">
          <TagDot color={current} size={8} />
          <span>{current}</span>
        </span>
      </div>
    </div>
  );
}
