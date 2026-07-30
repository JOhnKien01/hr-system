import "../styles/pages/History.css";

export default function History() {
  return (
    <div className="history-page">
      <h1 className="history-title">History</h1>

      <p className="history-description">
        The History module records employee-related activities such as
        additions, updates, deletions, promotions, and other system
        transactions. This helps administrators monitor and review changes
        made within the Human Resource Information System.
      </p>
    </div>
  );
}