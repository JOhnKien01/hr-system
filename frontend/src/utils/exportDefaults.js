// Shared auto-fill defaults for exported documents (Service Record, Leave
// Record and certificates). The Settings → Auto Fill page saves these to the
// server; exports only PREFILL with them — every value stays editable in the
// export modal.
//
// The cache keeps the getters in utils/serviceRecordForm.js and
// utils/leaveRecordExport.js synchronous while still reflecting the saved
// settings. Before the settings have loaded, the shipped defaults apply.

export const DEFAULT_EXPORT_DEFAULTS = {
  serviceRecordSignatoryName: "AIRA TERRESSA V. BATAC",
  serviceRecordSignatoryPosition: "OIC Chief, Human Resource Management Section",
  leaveRecordSignatoryName: "AIRA TERRESSA V. BATAC",
  leaveRecordSignatoryPosition: "OIC Chief, Human Resource Management Section",
  certificateSignatoryName: "CECILIO D. GALLARDO",
  certificateSignatoryPosition: "Chief, Human Resources Management Section",
};

let cache = { ...DEFAULT_EXPORT_DEFAULTS };

export function getExportDefaults() {
  return { ...cache };
}

export function setExportDefaults(values) {
  if (!values || typeof values !== "object") return getExportDefaults();
  cache = { ...cache, ...values };
  return getExportDefaults();
}
