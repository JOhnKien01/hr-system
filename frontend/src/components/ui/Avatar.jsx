import { useEffect, useState } from "react";

// Reusable avatar: shows the image when it loads, falls back to initials on
// missing/failed loads. Never shows the browser's broken-image icon.
export default function Avatar({ src, name, initials, className = "", alt = "" }) {
  const [status, setStatus] = useState(src ? "loading" : "error");

  useEffect(() => {
    setStatus(src ? "loading" : "error");
  }, [src]);

  const showImage = status === "loaded";
  const showInitials = !showImage;

  return (
    <span className={className} style={{ position: "relative", display: "inline-flex" }}>
      {showInitials && (
        <span
          className="avatar-initials"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
          }}
        >
          {initials || "?"}
        </span>
      )}
      {src && status !== "error" && (
        <img
          src={src}
          alt={alt}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: status === "loaded" ? 1 : 0,
            transition: "opacity 150ms ease",
          }}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
        />
      )}
    </span>
  );
}