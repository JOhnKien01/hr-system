import { useContext } from "react";

import { ThemeContext } from "../context/theme-context";

// Returns { theme, setTheme } where theme is "light" or "blue" and setTheme
// normalises anything unrecognised back to Light (see context/ThemeContext.jsx).
export function useTheme() {
  return useContext(ThemeContext);
}
