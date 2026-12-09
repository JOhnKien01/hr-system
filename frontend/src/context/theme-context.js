import { createContext } from "react";

// The context object lives in its own module so `ThemeContext.jsx` exports
// only the provider component (react-refresh/only-export-components) and the
// hook can sit in hooks/useTheme.js instead of next to the provider.
export const ThemeContext = createContext(null);
