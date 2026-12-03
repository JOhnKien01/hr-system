import { Bell, Archive, Cake, FileClock, UserRound, Settings, CheckCircle, AlertTriangle, XCircle } from "lucide-react";

export function getNotificationAccent(type) {
  const accents = {
    suspension_ended: "#dc2626",
    birthday: "#06b6d4",
    retirement: "#d97706",
    optional_retirement: "#d97706",
    contract_expiration: "#2563eb",
    contract_ended: "#2563eb",
    archive: "#64748b",
    personnel_update: "#0d9488",
    system_maintenance: "#7c3aed",
    success: "#16a34a",
    warning: "#d97706",
    error: "#dc2626",
  };
  return accents[type] || "#2563eb";
}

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
