export default function ContractInfoRow({
  label,
  field,
  type = "text",
  options,
  isEditing,
  displayValue,
  renderInput,
  renderSelect,
}) {
  return (
    <div className="contract-info-row">

      <span className="contract-info-label">
        {label}
      </span>

      <div className="contract-info-value">

        {isEditing ? (
          options ? (
            renderSelect(
              field,
              options
            )
          ) : (
            renderInput(
              field,
              type
            )
          )
        ) : (
          displayValue(field)
        )}

      </div>

    </div>
  );
}