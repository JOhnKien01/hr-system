import API_URL from "./apiBase.js";

const BASE = `${API_URL}/backups`;

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const error = new Error(data.error || data.message || fallback);
  // Keep the server's machine-readable code: the Backup page needs
  // "google_reconnect_required" to offer the Connect button instead of a retry.
  if (data.code) error.code = data.code;
  error.status = response.status;
  return error;
}

export async function listBackups() {
  const response = await fetch(`${BASE}`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not load backups.");
  const data = await response.json();
  return Array.isArray(data.backups) ? data.backups : [];
}

export async function createBackup() {
  const response = await fetch(`${BASE}`, { method: "POST", credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not create backup.");
  const data = await response.json();
  return data.backup;
}

export async function deleteBackup(id) {
  const response = await fetch(`${BASE}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Could not delete backup.");
  return true;
}

export async function deleteBackups(ids) {
  const response = await fetch(`${BASE}/bulk-delete`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw await readError(response, "Could not delete backups.");
  return response.json();
}

export async function restoreLocalBackup(id) {
  const response = await fetch(`${BASE}/${encodeURIComponent(id)}/restore`, {
    method: "POST",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Restore failed.");
  return response.json();
}

export async function getFileKeyStatus() {
  const response = await fetch(`${BASE}/file-key`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not load the Backup File key status.");
  return response.json();
}

export async function saveFileKey(fileKey, hint) {
  const response = await fetch(`${BASE}/file-key`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileKey, hint }),
  });
  if (!response.ok) throw await readError(response, "Could not save the Backup File key.");
  return response.json();
}

export async function getBackupSchedule() {
  const response = await fetch(`${BASE}/schedule`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not load automatic backup settings.");
  return response.json();
}

export async function saveBackupSchedule(settings) {
  const response = await fetch(`${BASE}/schedule`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!response.ok) throw await readError(response, "Could not save automatic backup settings.");
  return response.json();
}

export async function exportBackupFile(id) {
  const response = await fetch(`${BASE}/${encodeURIComponent(id)}/export`, {
    method: "POST",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Could not create the transfer file.");
  return response.blob();
}

export async function importBackupFile(file, fileKey) {
  const response = await fetch(`${BASE}/import`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/octet-stream",
      // Header values must be ISO-8859-1; encode so any file key or file
      // name (accents, spaces) survives the trip.
      "x-backup-file-key": encodeURIComponent(fileKey || ""),
      "x-backup-filename": encodeURIComponent(file?.name || ""),
    },
    body: file,
  });
  if (!response.ok) throw await readError(response, "Could not import the transfer file.");
  const data = await response.json();
  return data.backup;
}

export async function getCloudStatus() {
  const response = await fetch(`${BASE}/cloud/status`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not get cloud status.");
  return response.json();
}

export async function connectCloud() {
  const response = await fetch(`${BASE}/cloud/connect`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not connect to Google Drive.");
  return response.json();
}

export async function disconnectCloud() {
  const response = await fetch(`${BASE}/cloud/disconnect`, { method: "POST", credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not disconnect Google Drive.");
  return response.json();
}

export async function listCloudBackups() {
  const response = await fetch(`${BASE}/cloud`, { credentials: "include" });
  if (!response.ok) throw await readError(response, "Could not list cloud backups.");
  const data = await response.json();
  return Array.isArray(data.backups) ? data.backups : [];
}

export async function uploadCloudBackup(id) {
  const response = await fetch(`${BASE}/cloud/upload`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!response.ok) throw await readError(response, "Could not upload to cloud.");
  return response.json();
}

export async function deleteCloudBackup(fileId) {
  const response = await fetch(`${BASE}/cloud/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Could not delete cloud backup.");
  return true;
}

export async function deleteCloudBackups(ids) {
  const response = await fetch(`${BASE}/cloud/bulk-delete`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw await readError(response, "Could not delete cloud backups.");
  return response.json();
}

export async function retrieveCloudBackups(ids, fileKey, hint) {
  const response = await fetch(`${BASE}/cloud/bulk-retrieve`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, fileKey: fileKey || undefined, hint: hint || undefined }),
  });
  if (!response.ok) throw await readError(response, "Could not retrieve cloud backups.");
  return response.json();
}

export async function retrieveCloudBackup(fileId, fileKey, hint) {
  const response = await fetch(`${BASE}/cloud/${encodeURIComponent(fileId)}/retrieve`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileKey: fileKey || undefined, hint: hint || undefined }),
  });
  if (!response.ok) throw await readError(response, "Retrieve failed.");
  const data = await response.json();
  return data.backup;
}
