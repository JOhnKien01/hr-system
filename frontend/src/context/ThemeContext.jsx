import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

const ThemeContext = createContext();

const themes = ["light", "dark", "blue", "midnight", "forest", "royal"];

export function ThemeProvider({ children }) {

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("dotr-theme") || "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    localStorage.setItem("dotr-theme", theme);
  }, [theme]);

  const setThemeByName = (name) => {
    if (themes.includes(name)) {
      setTheme(name);
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const isDarkMode = ["dark", "midnight"].includes(theme);

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme: setThemeByName, toggleTheme, isDarkMode }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
