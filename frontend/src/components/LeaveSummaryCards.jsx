import { CalendarDays } from "lucide-react";

export default function LeaveSummaryCards({ vlBalance, slBalance, caption = "Current available balance" }) {
  return (
    <div className="leave-summary-cards">
      <div className="leave-summary-card leave-summary-card--vl">
        <div className="leave-summary-card__icon">
          <CalendarDays size={20} />
        </div>
        <div className="leave-summary-card__body">
          <div className="leave-summary-card__label">Vacation Leave (VL)</div>
          <div className="leave-summary-card__value">{Number(vlBalance).toFixed(3)}</div>
          <div className="leave-summary-card__sub">{caption}</div>
        </div>
      </div>
      <div className="leave-summary-card leave-summary-card--sl">
        <div className="leave-summary-card__icon">
          <CalendarDays size={20} />
        </div>
        <div className="leave-summary-card__body">
          <div className="leave-summary-card__label">Sick Leave (SL)</div>
          <div className="leave-summary-card__value">{Number(slBalance).toFixed(3)}</div>
          <div className="leave-summary-card__sub">{caption}</div>
        </div>
      </div>
    </div>
  );
}
