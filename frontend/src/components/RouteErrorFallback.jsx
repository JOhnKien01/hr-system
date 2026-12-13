import { useEffect } from "react";
import { useRouteError, isRouteErrorResponse } from "react-router-dom";

// Shown when a route fails to load or render. The text is written for end
// users, not developers: technical details go to the console only.
export default function RouteErrorFallback() {
  const error = useRouteError();

  useEffect(() => {
    if (error) {
      console.error("Route error:", error);
    }
  }, [error]);

  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? "Page not found" : "Something went wrong";
  const message = notFound
    ? "This page does not exist or is no longer available."
    : "The page could not be loaded. Reload to try again. If it keeps happening, contact your HRIS administrator.";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        background: "#f0f4f8",
        color: "#0f172a",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: "520px",
          width: "100%",
          background: "#ffffff",
          borderRadius: "12px",
          padding: "32px 28px",
          boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12)",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "20px", margin: "0 0 8px" }}>{title}</h1>
        <p style={{ margin: "0 0 20px", color: "#475569", lineHeight: 1.5 }}>
          {message}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            background: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            padding: "10px 18px",
            fontSize: "14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Reload
        </button>
      </div>
    </div>
  );
}
