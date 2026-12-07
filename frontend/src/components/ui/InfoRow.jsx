import "../../styles/components/InfoRow.css";
import NotSpecified from "./NotSpecified";
import { cleanDisplayLabel } from "../../utils/display";

export default function InfoRow({
  label,
  value,
  editMode = false,
  type = "text",
  options = [],
  onChange,
}) {
  return (
    <div className="info-row">
      <span className="info-label">
        {label}
      </span>

      {editMode ? (
        type === "select" ? (
          <select
            className="info-input"
            value={value || ""}
            onChange={(e) => onChange?.(e.target.value)}
          >
            {options.map((option) => (
              <option key={option} value={option}>
                {cleanDisplayLabel(option)}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="info-input"
            type={type}
            value={value || ""}
            onChange={(e) => onChange?.(e.target.value)}
          />
        )
      ) : (
        <span className="info-value">
          {value === "N/A" ? <NotSpecified /> : value || <NotSpecified />}
        </span>
      )}
    </div>
  );
}