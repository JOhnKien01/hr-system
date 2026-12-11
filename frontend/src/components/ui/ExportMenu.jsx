import { useEffect, useRef } from "react";

import useDropdown from "../../hooks/useDropdown";
import { ChevronDown, Download } from "lucide-react";

import "../../styles/components/ExportMenu.css";

// Header action menu for export choices.
//
// `categories` is an array of { id, label, description, disabled?, onClick }.
// Each category is a row: a title, a short description and a chevron.
// Clicking one opens that export's preview card (where the formats live) —
// the menu itself offers no formats.
//
// When `scope` is provided the panel shows a small scope selector above the
// categories: { options: [{ value, label }], value, onChange }. Clicking a scope
// keeps the menu open so the user can pick scope then a category.
export default function ExportMenu({
  label = "Export",
  categories = [],
  scope = null,
  busy = false,
}) {
  const [open, setOpen] = useDropdown();
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [setOpen]);

  const handleCategory = (category) => {
    setOpen(false);
    category.onClick?.();
  };

  // While the export roster is being fetched the trigger reports the wait
  // instead of looking unresponsive (the menu has already closed).
  return (
    <div className="export-menu" ref={wrapperRef}>
      <button
        type="button"
        className="export-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        aria-busy={busy}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Download size={15} />
        <span>{busy ? "Preparing…" : label}</span>
        <ChevronDown size={15} className={`export-menu-chevron${open ? " open" : ""}`} />
      </button>

      {open && (
        <div className="export-menu-panel" role="menu">
          {scope && (
            <div className="export-menu-scope" role="group" aria-label="Export scope">
              <span className="export-menu-scope-label">Export scope</span>
              <div className="export-menu-scope-options">
                {scope.options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`export-menu-scope-option${
                      scope.value === option.value ? " active" : ""
                    }`}
                    role="menuitemradio"
                    aria-checked={scope.value === option.value}
                    onClick={() => scope.onChange(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {categories.map((category, index) => (
            <div key={category.id} className="export-menu-category">
              {index > 0 && <div className="export-menu-divider" />}

              <button
                type="button"
                className="export-menu-category-button"
                role="menuitem"
                disabled={category.disabled}
                onClick={() => handleCategory(category)}
              >
                <span className="export-menu-category-text">
                  <span className="export-menu-category-label">{category.label}</span>
                  <span className="export-menu-category-description">
                    {category.description}
                  </span>
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
