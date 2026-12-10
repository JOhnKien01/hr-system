import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  const message =
    errData.errors?.map((e) => e.msg).join(", ") ||
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`;
  const err = new Error(message);
  err.fields = errData.fields || null;
  err.status = response.status;
  return err;
}

// GET /settings/export-defaults — signatory values that prefill exported
// documents. They are defaults only; the export modals stay editable.
export async function getExportSettings() {
  const response = await apiFetch(`${API_URL}/settings/export-defaults`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /settings/export-defaults
export async function updateExportSettings(payload) {
  const response = await apiFetch(`${API_URL}/settings/export-defaults`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
