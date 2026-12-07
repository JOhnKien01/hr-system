import { Check, CloudOff, Loader2 } from "lucide-react";
import "./draftStatus.css";

// Tiny inline status pill showing whether the current form keeps a local
// draft (auto-saved). variant: "idle" (hidden), "saving", "saved", "failed".
const TEXT = {
  saving: "Saving draft…",
  saved: "Draft saved",
  failed: "Couldn't save draft",
};

export default function DraftStatusIndicator({ status, savedAt }) {
  if (!status || status === "idle" || status === "checking") return null;
  if (!TEXT[status]) return null;

  const time = savedAt
    ? new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";
  const label = status === "failed"
    ? TEXT.failed
    : `${TEXT[status]}${time ? ` · ${time}` : ""}`;

  return (
    <div className={`draft-status draft-status--${status}`} role="status">
      {status === "saving" && <Loader2 size={13} className="draft-status__spin" aria-hidden="true" />}
      {status === "saved" && <Check size={13} aria-hidden="true" />}
      {status === "failed" && <CloudOff size={13} aria-hidden="true" />}
      <span>{label}</span>
    </div>
  );
}
