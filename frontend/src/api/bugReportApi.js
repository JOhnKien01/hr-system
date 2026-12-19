import API_URL from "./apiBase.js";
import { apiFetch } from "../utils/logger";

const BUG_REPORT_URL = `${API_URL}/bug-reports`;

export async function sendBugReport({ subject, description, page, attachments = [] }) {
  const response = await apiFetch(BUG_REPORT_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subject, description, page, attachments }),
  });

  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;

  const error = new Error(
    data.error ||
      (response.status === 401
        ? "Not signed in. Sign in again to send a bug report."
        : "Could not send the bug report. Please try again."),
  );
  error.status = response.status;
  error.fields = data.fields || null;
  throw error;
}
