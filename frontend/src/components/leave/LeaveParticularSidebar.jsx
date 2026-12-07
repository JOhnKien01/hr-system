import { useEffect, useState } from "react";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import LeaveParticularItem from "./LeaveParticularItem";
import "../../styles/components/LeaveParticularSidebar.css";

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
  const [remarksOpen, setRemarksOpen] = useState(
    Boolean(String(remarks || "").trim())
  );
  useEffect(() => {
    if (String(remarks || "").trim()) setRemarksOpen(true);
  }, [remarks]);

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
            onSelect={() =>
              particular.key === "othersDays" && activeKey === "othersDays"
                ? onSelect?.(null)
                : onSelect?.(particular.key)
            }
          />
        ))}

        <button
          type="button"
          className="leave-particular-item"
          style={{ "--leave-particular-color": "#000000" }}
          onClick={() => setRemarksOpen((value) => !value)}
          disabled={disabled}
          aria-pressed={remarksOpen}
        >
          <span className="leave-particular-item-dot" aria-hidden="true" />
          <span className="leave-particular-item-label">Remarks</span>
          <span className="leave-particular-item-amount">Optional</span>
        </button>
      </div>

      <div
        className={`leave-particular-expanded${
          others?.visible &&
          activeKey === "othersDays" &&
          remarksOpen
            ? " is-two-column"
            : ""
        }`}
      >
        {others?.visible && activeKey === "othersDays" && (
          <div className="leave-particular-others">
            <div className="leave-particular-others-head">
              <span className="leave-particular-others-dot" aria-hidden="true" />
              <span className="leave-particular-others-label">Others</span>
              <span className="leave-particular-others-amount">
                {others.amount} {others.amount === 1 ? "day" : "days"}
              </span>
            </div>
            <AutoGrowTextarea
              className="leave-particular-others-input"
              value={others.text}
              maxLength={120}
              minHeight={36}
              maxHeight={120}
              disabled={disabled}
              placeholder="Description (e.g. CTO, N/A)"
              aria-label="Other leave description"
              onChange={(event) => others.onChange?.(event.target.value.toUpperCase())}
            />
          </div>
        )}

        {remarksOpen && (
          <label className="leave-particular-remarks">
            <span>Remarks (Optional)</span>
            <AutoGrowTextarea
              value={remarks}
              maxLength={200}
              minHeight={46}
              maxHeight={160}
              disabled={disabled}
              placeholder="Enter remarks for this leave record..."
              onChange={(event) => onRemarksChange?.(event.target.value.toUpperCase())}
            />
          </label>
        )}
      </div>
    </aside>
  );
}
