import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

if (!API_URL) {
  throw new Error("VITE_API_URL is not set. Check your .env file.");
}

// Shared error shape identical to employeeApi's extractError. `code` carries
// the backend's machine-readable reason (FILE_UNAVAILABLE, FILE_NOT_RETAINED,
// EXPORT_NOT_SUCCESSFUL...) so the UI can explain what is missing.
async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  const message =
    errData.errors?.map((entry) => entry.msg).join(", ") ||
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`;

  const error = new Error(message);
  error.fields = errData.fields || null;
  error.status = response.status;
  error.code = errData.code || null;
  return error;
}

// The exact bytes of a generated document, base64-encoded for the JSON
// request body. FileReader streams it, so a multi-page PDF never risks the
// call-stack overflow of String.fromCharCode(...bytes).
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("Could not read the file."));
    reader.readAsDataURL(blob);
  });
}

// One key per attempted operation. Repeated submits (a wobbling click, a
// request retried by the browser) reuse the key, and the backend answers with
// the original record instead of creating a duplicate.
export function createRequestKey(prefix = "record") {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${random}`.slice(0, 80);
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName || "document";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ── CERTIFICATE HISTORY ───────────────────────────────────────────────────

// GET /employees/:id/certificates — the employee's certificate ledger.
export async function getCertificateHistory(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/certificates`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);

  const data = await response.json();
  return data.certificates || [];
}

// POST /employees/:id/certificates — stores the generated PDF and its record
// in one request, so a history row exists only after the file is saved.
export async function createCertificateRecord(employeeId, payload) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/certificates`, {
    credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await extractError(response);

  const data = await response.json();
  return data.certificate;
}

// DELETE /certificates/:certificateId — the server verifies the current
// session user's password before deleting the selected history record.
export async function deleteCertificateRecord(certificateId, password) {
  const response = await apiFetch(`${API_URL}/certificates/${certificateId}`, {
    credentials: "include",
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) throw await extractError(response);

  return response.json();
}

// ── EXPORT LOGS ───────────────────────────────────────────────────────────

// GET /employees/:id/export-logs — every export that included this employee.
export async function getExportLogs(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/export-logs`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);

  const data = await response.json();
  return data.logs || [];
}

// POST /export-logs — records a completed export and, when the file is sent,
// retains its exact bytes for "Download Again".
export async function createExportLog(payload) {
  const response = await apiFetch(`${API_URL}/export-logs`, {
    credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await extractError(response);

  const data = await response.json();
  return data.log;
}


// ── STORED FILE ACCESS ────────────────────────────────────────────────────

// The stored file is fetched through the authenticated API — never from a
// public URL — and handed back as a Blob for a preview or a download.
export async function fetchRecordFile(path) {
  const response = await apiFetch(`${API_URL}${path}`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.blob();
}

export async function downloadRecordFile(path, fileName) {
  const blob = await fetchRecordFile(path);
  downloadBlob(blob, fileName);
}

export async function previewRecordFile(path) {
  const blob = await fetchRecordFile(path);
  return URL.createObjectURL(blob);
}
