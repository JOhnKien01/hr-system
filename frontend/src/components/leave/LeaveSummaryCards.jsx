import { CalendarDays } from "lucide-react";

const days = (value) => Number(value || 0).toFixed(3);

export default function LeaveSummaryCards({
  vlBalance,
  slBalance,
  caption = "Current available balance",
  annualOverview = null,
  onMonetize = null,
}) {
  // The overview is a tracking table for FL/ML, SPL and Wellness only; VL and SL
  // balances stay in the cards above and in the ledger itself.
  const categories = (annualOverview?.categories || []).filter((category) =>
    ["FL_ML", "SPL", "WL"].includes(category.code)
  );
  const visibleTotal = categories.reduce(
    (sum, category) => sum + Number(category.remaining || 0),
    0
  );

  const cards = (
    <div className="leave-summary-cards">
      <div className="leave-summary-card leave-summary-card--vl">
        <div className="leave-summary-card__icon">
          <CalendarDays size={20} />
        </div>
        <div className="leave-summary-card__body">
          <div className="leave-summary-card__label">Vacation Leave (VL)</div>
          <div className="leave-summary-card__value">{days(vlBalance)}</div>
          <div className="leave-summary-card__sub">{caption}</div>
        </div>
        {onMonetize ? (
          <button
            type="button"
            className="leave-summary-card__monetize"
            onClick={() => onMonetize("VL")}
            disabled={Number(vlBalance || 0) <= 3}
            title={
              Number(vlBalance || 0) <= 3
                ? "Monetization requires a balance above 3 days."
                : "Monetize Vacation Leave credits"
            }
          >
            Monetize
          </button>
        ) : null}
      </div>
      <div className="leave-summary-card leave-summary-card--sl">
        <div className="leave-summary-card__icon">
          <CalendarDays size={20} />
        </div>
        <div className="leave-summary-card__body">
          <div className="leave-summary-card__label">Sick Leave (SL)</div>
          <div className="leave-summary-card__value">{days(slBalance)}</div>
          <div className="leave-summary-card__sub">{caption}</div>
        </div>
        {onMonetize ? (
          <button
            type="button"
            className="leave-summary-card__monetize"
            onClick={() => onMonetize("SL")}
            disabled={Number(slBalance || 0) <= 3}
            title={
              Number(slBalance || 0) <= 3
                ? "Monetization requires a balance above 3 days."
                : "Monetize Sick Leave credits"
            }
          >
            Monetize
          </button>
        ) : null}
      </div>
    </div>
  );

  const legendCard = (
    <section className="leave-annual-card leave-legend-card" aria-label="Legend">
      <div className="leave-annual-header">
        <h4>LEGEND</h4>
      </div>
      <div className="leave-ledger-legend">
        <span><strong>FL/ML -</strong> Family Leave / Maternity Leave</span>
        <span><strong>SL -</strong> Sick Leave</span>
        <span><strong>VL -</strong> Vacation Leave</span>
        <span><strong>SPL -</strong> Special Privilege Leave</span>
        <span><strong>WL -</strong> Wellness Leave</span>
        <span><strong>UT -</strong> Undertime</span>
      </div>
    </section>
  );

  if (!annualOverview) return (
    <>
      {cards}
      {legendCard}
    </>
  );

  return (
    <div className="leave-summary-layout">
      {cards}
      <section className="leave-annual-card" aria-label="Annual Leave Overview">
        <div className="leave-annual-header">
          <h4>Annual Leave Overview</h4>
          <span className="leave-annual-year">{annualOverview.year}</span>
        </div>

        <div className="leave-annual-table-wrap">
          <table className="leave-annual-table">
            <thead>
              <tr>
                <th>Leave Category</th>
                <th>Total</th>
                <th>Used</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.code}>
                  <td className="leave-annual-category">{category.label}</td>
                  <td className="leave-annual-total">{Number(category.total || 0).toFixed(0)}</td>
                  <td className="leave-annual-used">{Number(category.used || 0).toFixed(0)}</td>
                  <td className="leave-annual-remaining">{Number(category.remaining || 0).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
            {categories.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>Total remaining annual credits</td>
                  <td className="leave-annual-remaining">
                    {Number(visibleTotal || 0).toFixed(0)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {categories.length === 0 && (
          <p className="leave-annual-note">No annual leave categories configured.</p>
        )}
      </section>

      {legendCard}
    </div>
  );
}
