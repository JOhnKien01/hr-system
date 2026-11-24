import { CalendarDays } from "lucide-react";

const days = (value) => Number(value || 0).toFixed(3);

export default function LeaveSummaryCards({
  vlBalance,
  slBalance,
  caption = "Current available balance",
  annualOverview = null,
}) {
  const categories = annualOverview?.categories || [];
  const entitlementsMissing =
    categories.length > 0 && categories.every((category) => !Number(category.total));

  return (
    <>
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
        </div>
      </div>

      {annualOverview && (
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
                    <td className="leave-annual-total">{days(category.total)}</td>
                    <td className="leave-annual-used">{days(category.used)}</td>
                    <td className="leave-annual-remaining">{days(category.remaining)}</td>
                  </tr>
                ))}
              </tbody>
              {categories.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total remaining annual credits</td>
                    <td className="leave-annual-remaining">
                      {days(annualOverview.totalRemaining)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {categories.length === 0 && (
            <p className="leave-annual-note">No annual leave categories configured.</p>
          )}
          {entitlementsMissing && (
            <p className="leave-annual-note">
              Annual entitlements are not configured yet. Set them in Settings &rarr; Leave
              Entitlements.
            </p>
          )}
        </section>
      )}
    </>
  );
}
