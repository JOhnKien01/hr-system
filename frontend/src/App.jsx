import { RouterProvider,  } from "react-router-dom";
import { router } from "../src/routes/index";
import ToastHost from "./components/ui/ToastHost";
import { useEffect } from "react";
import { purgeExpiredDrafts } from "./utils/drafts";
import { RefreshProvider } from "./context/RefreshContext";
import { ThemeProvider } from "./context/ThemeContext";

export default function App() {
  // Draft expiry sweeps: once at start, then a lazy every-5-minutes pass —
  // the lowest-frequency interval that still keeps an always-running dev tab
  // from accumulating rows.
  useEffect(() => {
    purgeExpiredDrafts();
    const timer = setInterval(purgeExpiredDrafts, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <ThemeProvider>
      <RefreshProvider>
        <RouterProvider router={router}/>
        {/* One toast stack for the whole app - mounted here so every route
            shares it, and it renders in a portal above the dialogs. */}
        <ToastHost />
      </RefreshProvider>
    </ThemeProvider>
  )}