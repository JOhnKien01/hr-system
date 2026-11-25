import { RefreshCw } from "lucide-react";
import "../styles/components/AutoRefreshIndicator.css";

export default function AutoRefreshIndicator({ active = false, onClick }) {
  return (
    <button
      type="button"
      className={`auto-refresh-indicator${active ? " is-active" : ""}`}
      title={active ? "Refreshing data..." : "Refresh data now"}
      aria-label="Refresh data now"
      onClick={onClick}
      disabled={active}
    >
      <RefreshCw size={20} strokeWidth={2} />
    </button>
  );
}
