import { useContext } from "react";

import { ThemeContext } from "../context/theme-context";

// Theme and refresh settings share one provider (ThemeContext); this hook is
// the narrow read API for the refresh bus, navbar and settings panel.
export function useAutoRefreshPreferences() {
  return useContext(ThemeContext);
}
