import LeaveParticularItem from "./LeaveParticularItem";
import "../styles/components/LeaveParticularSidebar.css";

// Right-hand column of the picker: compact selection buttons for every
// applicable leave particular, the free-text Others field (which never uses the
// calendar) and one shared remarks box.
export default function LeaveParticularSidebar({
  items = [],
  activeKey = null,
  disabled = false,
  onSelect,
  remarks = "",
  onRemarksChange,
  others = null,
}) {
  const hasAnything = items.length > 0 || others?.visible;

  return (
    <aside className="leave-particular-sidebar" aria-label="Leave particulars">
      <header className="leave-particular-sidebar-head">
        <h3>Leave Particulars</h3>
      </header>

      <div className="leave-particular-sidebar-list">
        {!hasAnything && (
          <p className="leave-particular-sidebar-empty">
            Enter a leave amount in the Particulars column to select dates.
          </p>
        )}

        {items.map(({ particular, amount, required, selected }) => (
          <LeaveParticularItem
            key={particular.key}
            particular={particular}
            amount={amount}
            required={required}
            selected={selected}
            active={activeKey === particular.key}
            disabled={disabled}
            onSelect={() => onSelect?.(particular.key)}
          />
        ))}

        {others?.visible && (
          <div className="leave-particular-others">
            <div className="leave-particular-others-head">
              <span className="leave-particular-others-dot" aria-hidden="true" />
              <span className="leave-particular-others-label">Others</span>
              <span className="leave-particular-others-amount">
                {others.amount} {others.amount === 1 ? "day" : "days"}
              </span>
            </div>
            <textarea
              className="leave-particular-others-input"
              value={others.text}
              maxLength={120}
              rows={2}
              disabled={disabled}
              placeholder="Description (e.g. CTO, N/A)"
              aria-label="Other leave description"
              onChange={(event) => others.onChange?.(event.target.value)}
            />
          </div>
        )}

        <label className="leave-particular-remarks">
          <span>Remarks (Optional)</span>
          <textarea
            value={remarks}
            maxLength={200}
            rows={3}
            disabled={disabled}
            placeholder="Enter remarks for this leave record..."
            onChange={(event) => onRemarksChange?.(event.target.value)}
          />
        </label>
      </div>
    </aside>
  );
}
