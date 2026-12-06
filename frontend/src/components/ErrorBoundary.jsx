import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    // Keep the details in the console for debugging; the UI stays friendly.
    console.error("App crashed:", error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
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
            <p style={{ margin: "0 0 20px", color: "#475569", lineHeight: 1.5 }}>
              We could make a better experience for this. Reload to try again, or
              check the console for details.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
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

    return this.props.children;
  }
}