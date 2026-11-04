// Fixed Light Mode surfaces — the export dialogs and the Add forms — mark
// their root with this class; global.css re-declares the light colour tokens
// inside it, so the surface stays light whatever theme the app is in.
export const LIGHT_SURFACE_CLASS = "force-light-theme";

// Panels that are portalled to <body> (date pickers, dropdown menus) leave
// their trigger's DOM subtree, so they do not inherit the surface by
// ancestry. The trigger still lives inside it, so the panel copies the class
// from there while it is open.
export function lightSurfaceClass(element) {
  return element?.closest?.(`.${LIGHT_SURFACE_CLASS}`)
    ? ` ${LIGHT_SURFACE_CLASS}`
    : "";
}
