import { Bell, Archive, Cake, FileClock, UserRound, Settings, CheckCircle, AlertTriangle, XCircle } from "lucide-react";

export function getNotificationIcon(type, icon) {
  if (icon === "Archive" || type === "archive" || type === "retirement") return <Archive size={18} />;
  if (icon === "Cake" || type === "birthday") return <Cake size={18} />;
  if (icon === "FileClock" || type === "contract_expiration") return <FileClock size={18} />;
  if (icon === "UserRound" || type === "personnel_update") return <UserRound size={18} />;
  if (icon === "Settings" || type === "system_maintenance") return <Settings size={18} />;
  if (icon === "CheckCircle" || type === "success") return <CheckCircle size={18} />;
  if (icon === "AlertTriangle" || type === "warning") return <AlertTriangle size={18} />;
  if (icon === "XCircle" || type === "error") return <XCircle size={18} />;
  return <Bell size={18} />;
}

export function formatNotificationDate(date) {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
