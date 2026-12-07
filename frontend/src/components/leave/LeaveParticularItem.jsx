import "../../styles/components/LeaveParticularSidebar.css";

// One compact sidebar selection button: color indicator, abbreviation, the
// number of days required and the current selection progress.
export default function LeaveParticularItem({
  particular,
  amount,
  required,
  selected = [],
  active = false,
  disabled = false,
  onSelect,
}) {
  const count = selected.length;
  const complete = required > 0 && count === required;

  return (
    <button
      type="button"
      className={`leave-particular-item${active ? " is-active" : ""}`}
      style={{ "--leave-particular-color": particular.color }}
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={active}
      title={`${particular.label} — ${count} of ${required} day${
        required === 1 ? "" : "s"
      } selected`}
    >
      <span className="leave-particular-item-dot" aria-hidden="true" />
      <span className="leave-particular-item-label">{particular.short}</span>
      <span className="leave-particular-item-amount">
        {amount} {amount === 1 ? "day" : "days"}
      </span>
      <span
        className={`leave-particular-item-progress${complete ? " is-complete" : ""}`}
      >
        {count}/{required}
      </span>
    </button>
  );
}
