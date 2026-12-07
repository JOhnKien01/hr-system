import { isEmptyStateText } from "../../utils/serviceRecord";
import NotSpecified from "./NotSpecified";

/**
 * Wraps an empty-state text value (e.g. "No service record yet") with the
 * highlighted empty-state label, or passes normal values through unchanged.
 */
export default function EmptyStateLabel({ value, fallback = "Not specified" }) {
  if (isEmptyStateText(value)) return <NotSpecified>{value}</NotSpecified>;
  if (value) return value;
  return <NotSpecified>{fallback}</NotSpecified>;
}