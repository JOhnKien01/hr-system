import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";


/*
=========================================================
CREATE THEME CONTEXT
=========================================================
*/

const ThemeContext = createContext();


/*
=========================================================
THEME PROVIDER
=========================================================
*/

export function ThemeProvider({ children }) {

  const [isDarkMode, setIsDarkMode] = useState(() => {

    const savedTheme =
      localStorage.getItem("dotr-theme");

    return savedTheme === "dark";

  });


  /*
  ========================================================
  APPLY THEME TO ENTIRE SYSTEM
  ========================================================
  */

  useEffect(() => {

    const root =
      document.documentElement;


    if (isDarkMode) {

      root.setAttribute(
        "data-theme",
        "dark"
      );

      localStorage.setItem(
        "dotr-theme",
        "dark"
      );

    } else {

      root.setAttribute(
        "data-theme",
        "light"
      );

      localStorage.setItem(
        "dotr-theme",
        "light"
      );

    }

  }, [isDarkMode]);


  /*
  ========================================================
  TOGGLE THEME
  ========================================================
  */

  const toggleTheme = () => {

    setIsDarkMode(
      (previous) => !previous
    );

  };


  return (

    <ThemeContext.Provider
      value={{
        isDarkMode,
        toggleTheme,
      }}
    >

      {children}

    </ThemeContext.Provider>

  );

}


/*
=========================================================
CUSTOM HOOK
=========================================================
*/

export function useTheme() {

  return useContext(
    ThemeContext
  );

}