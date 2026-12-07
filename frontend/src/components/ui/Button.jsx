import "../../styles/components/Button.css";

// Reusable button component. Variants mirror the shared bulk-action buttons.
export default function Button({
  variant = "primary",
  className = "",
  type = "button",
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={["ui-btn", `ui-btn--${variant}`, className].filter(Boolean).join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
