import { Mars, Venus } from "lucide-react";
import "../styles/components/SexRadio.css";

export default function SexRadio({
  label = "Sex",
  name,
  value,
  onSelect,
  error,
}) {
  const options = [
    { value: "Male", label: "Male", Icon: Mars },
    { value: "Female", label: "Female", Icon: Venus },
  ];

  return (
    <div className="sex-radio-field">
      {/* LABEL */}
      <span className="sex-radio-label">
        <span>{label}</span>
      </span>

      {/* OPTIONS */}
      <div className="sex-radio-group">
        {options.map((option) => {
          const isSelected = value === option.value;
          const Icon = option.Icon;

          return (
            <button
              key={option.value}
              type="button"
              className={`sex-radio-option ${
                isSelected ? "selected" : ""
              } sex-radio-${option.value.toLowerCase()}`}
              onClick={() => onSelect(name, option.value)}
              aria-pressed={isSelected}
              aria-label={`Select ${option.label}`}
            >
              <span className="sex-radio-icon">
                <Icon size={18} strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="sex-radio-text">{option.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <span className="field-error">
          {error}
        </span>
      )}
    </div>
  );
};

