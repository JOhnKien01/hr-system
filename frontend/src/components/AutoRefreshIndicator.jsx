import { RefreshCw } from "lucide-react";
import "../styles/components/AutoRefreshIndicator.css";

export default function AutoRefreshIndicator({ active = false }) {
  return (
    <span
      className={`auto-refresh-indicator${active ? " is-active" : ""}`}
      title={
        active
          ? "Refreshing data..."
          : "Auto-refresh is on — data updates automatically."
      }
      aria-hidden="true"
    >
      <RefreshCw size={18} strokeWidth={2} />
    </span>
  );
}