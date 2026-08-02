import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";

import App from "./App.jsx";

import { ThemeProvider } from "./context/ThemeContext";

import "./styles/global.css";


createRoot(
  document.getElementById("root")
).render(

  <StrictMode>

    <HelmetProvider>

      <ThemeProvider>

        <App />

      </ThemeProvider>

    </HelmetProvider>

  </StrictMode>

);