import "../styles/components/InfoRow.css";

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
                {option}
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
          {value || "-"}
        </span>
      )}
    </div>
  );
}