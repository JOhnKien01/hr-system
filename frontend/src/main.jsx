import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";

import App from "./App.jsx";
import ErrorBoundary from "./components/ui/ErrorBoundary.jsx";

import "./styles/global.css";


createRoot(
  document.getElementById("root")
).render(

  <StrictMode>

    <HelmetProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </HelmetProvider>

  </StrictMode>

);