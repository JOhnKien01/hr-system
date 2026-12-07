import { Mars, Venus, AlertCircle } from "lucide-react";
import "../../styles/components/SexRadio.css";

export default function SexRadio({
  label = "Sex",
  name,
  value,
  onSelect,
  error,
  required,
}) {
  const options = [
    {
      value: "Male",
      label: "Male",
      Icon: Mars,
    },
    {
      value: "Female",
      label: "Female",
      Icon: Venus,
    },
  ];

  const selectedIndex = options.findIndex(
    (option) => option.value === value
  );

  const selectedOption =
    selectedIndex !== -1 ? options[selectedIndex] : null;

  const SelectedIcon = selectedOption?.Icon;

  return (
    <div className="sex-toggle-field">

      {/* LABEL */}
      <span className="sex-toggle-label">
        {label}
        {required && <span className="required-mark"> *</span>}
      </span>

      {/* TOGGLE */}
      <div
        className={`sex-toggle-track ${
          error ? "field-invalid" : ""
        }`}
        data-selected={
          selectedOption
            ? selectedOption.value.toLowerCase()
            : "none"
        }
      >

        {/* MOVING CIRCLE */}
        {selectedOption && (
          <span className="sex-toggle-thumb">
            <span className="sex-toggle-thumb-icon">
              <SelectedIcon
                size={20}
                strokeWidth={2.2}
                aria-hidden="true"
              />
            </span>
          </span>
        )}

        {/* MALE */}
        <button
          type="button"
          className={`sex-toggle-option sex-toggle-male ${
            value === "Male" ? "selected" : ""
          }`}
          onClick={() => onSelect(name, value === "Male" ? "" : "Male")}
          aria-pressed={value === "Male"}
        >
          <span className="sex-toggle-text">
            MALE
          </span>
        </button>

        {/* FEMALE */}
        <button
          type="button"
          className={`sex-toggle-option sex-toggle-female ${
            value === "Female" ? "selected" : ""
          }`}
          onClick={() => onSelect(name, value === "Female" ? "" : "Female")}
          aria-pressed={value === "Female"}
        >
          <span className="sex-toggle-text">
            FEMALE
          </span>
        </button>

      </div>

      {/* ERROR */}
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}
    </div>
  );
}