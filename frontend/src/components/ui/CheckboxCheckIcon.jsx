import { Check } from "lucide-react";

// Overlay icon rendered inside the row-select checkbox
// (the native input has appearance:none, so we draw the
// check mark ourselves with a lucide icon, not an SVG data-URI)
export default function CheckboxCheckIcon() {
  return (
    <span className="checkbox-check-icon" aria-hidden="true">
      <Check size={10} strokeWidth={4} color="white" />
    </span>
  );
}
