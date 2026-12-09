import { useRouteError, isRouteErrorResponse } from "react-router-dom";

export default function RouteErrorFallback() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error?.message || "Something went wrong.";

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
        <h1 style={{ fontSize: "20px", margin: "0 0 8px" }}>
          Hey developer — something crashed.
        </h1>
        <p style={{ margin: "0 0 12px", color: "#475569", lineHeight: 1.5 }}>
          We could make a better experience for this. Reload to try again.
        </p>
        <pre
          style={{
            textAlign: "left",
            background: "#f1f5f9",
            padding: "12px",
            borderRadius: "8px",
            fontSize: "12px",
            overflow: "auto",
            maxHeight: "160px",
            margin: "0 0 20px",
          }}
        >
          {message}
        </pre>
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