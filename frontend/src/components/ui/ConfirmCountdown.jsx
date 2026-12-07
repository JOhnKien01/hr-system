import { CONFIRM_COUNTDOWN_MS } from "../../hooks/useConfirmCountdown";
import "../../styles/components/ConfirmCountdown.css";

export default function ConfirmCountdown({ accent = "var(--primary-color)" }) {
  return (
    <div className="confirm-countdown" aria-hidden="true">
      <span
        className="confirm-countdown-fill"
        style={{
          "--confirm-countdown-accent": accent,
          "--confirm-countdown-duration": `${CONFIRM_COUNTDOWN_MS}ms`,
        }}
      />
    </div>
  );
}
