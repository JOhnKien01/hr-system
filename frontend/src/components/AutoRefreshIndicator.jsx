import "../styles/components/AutoRefreshIndicator.css";

// Small live/activity dot shown next to page headers. Pulses while a
// background auto-refresh is in flight, sits steady when idle.
export default function AutoRefreshIndicator({ active = false }) {
  return (
    <span
      className={`auto-refresh-dot${active ? " is-active" : ""}`}
      title={
        active
          ? "Refreshing data..."
          : "Auto-refresh is on — data updates automatically."
      }
      aria-hidden="true"
    />
  );
}