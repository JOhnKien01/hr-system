// Loads the Settings → Auto Fill values once per page session and hands them
// to utils/exportDefaults.js. Kept apart from the pure cache module so the
// export builders stay importable outside the browser (tests, PDF previews).
import { getExportSettings } from "../api/exportSettingsApi";
import { DEFAULT_EXPORT_DEFAULTS, getExportDefaults, setExportDefaults } from "./exportDefaults.js";

let loaded = false;
let pending = null;

export async function loadExportDefaults({ force = false } = {}) {
  if (loaded && !force) return getExportDefaults();
  if (pending) return pending;

  pending = (async () => {
    try {
      const data = await getExportSettings();
      setExportDefaults({ ...DEFAULT_EXPORT_DEFAULTS, ...(data || {}) });
      loaded = true;
    } catch {
      // Signed out, offline or table missing — keep the shipped defaults and
      // allow a later retry.
    } finally {
      pending = null;
    }
    return getExportDefaults();
  })();

  return pending;
}
