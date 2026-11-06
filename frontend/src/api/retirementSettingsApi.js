import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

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

export async function getRetirementSettings() {
  const response = await apiFetch(`${API_URL}/settings/retirement`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function updateRetirementSettings(payload) {
  const response = await apiFetch(`${API_URL}/settings/retirement`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
