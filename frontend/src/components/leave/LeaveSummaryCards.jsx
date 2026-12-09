<<<<<<< HEAD
import { CalendarDays, Coins } from "lucide-react";
=======
import { CalendarDays } from "lucide-react";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

const days = (value) => Number(value || 0).toFixed(3);

export default function LeaveSummaryCards({
  vlBalance,
  slBalance,
  caption = "Current available balance",
  annualOverview = null,
<<<<<<< HEAD
  onMonetize = null,
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
          {onMonetize && (
            <button
              type="button"
              className="leave-monetize-button"
              onClick={() => onMonetize("VL")}
            >
              <Coins size={14} />
              Monetize
            </button>
          )}
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
          {onMonetize && (
            <button
              type="button"
              className="leave-monetize-button"
              onClick={() => onMonetize("SL")}
            >
              <Coins size={14} />
              Monetize
            </button>
          )}
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        </div>
      </div>
    </div>
  );

  if (!annualOverview) return cards;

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
                    {days(visibleTotal)}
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
    </div>
  );
}
