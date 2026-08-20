import { useState, useEffect, useRef } from "react";
import { Sun, Moon, Palette, Type, ChevronDown, Search } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import "../styles/pages/DisplaySettings.css";

const themeOptions = [
  { id: "light", label: "Light", icon: Sun, bg: "#f4f7fb", fg: "#0f172a", accent: "#2563eb" },
  { id: "dark", label: "Dark", icon: Moon, bg: "#0f172a", fg: "#f8fafc", accent: "#60a5fa" },
  { id: "blue", label: "Blue", icon: Sun, bg: "#f0f5ff", fg: "#0c1b3a", accent: "#2563eb" },
  { id: "midnight", label: "Midnight", icon: Moon, bg: "#0a0e1a", fg: "#e2e8f0", accent: "#818cf8" },
  { id: "forest", label: "Forest", icon: Sun, bg: "#f0faf4", fg: "#0a2e1c", accent: "#16a34a" },
  { id: "royal", label: "Royal", icon: Sun, bg: "#f5f0ff", fg: "#1a0a3e", accent: "#7c3aed" },
];

const fontOptions = [
  { id: "arial", label: "Arial", value: "Arial, sans-serif" },
  { id: "inter", label: "Inter", value: "Inter, sans-serif" },
  { id: "roboto", label: "Roboto", value: "Roboto, sans-serif" },
  { id: "open-sans", label: "Open Sans", value: "'Open Sans', sans-serif" },
  { id: "poppins", label: "Poppins", value: "Poppins, sans-serif" },
  { id: "lato", label: "Lato", value: "Lato, sans-serif" },
  { id: "montserrat", label: "Montserrat", value: "Montserrat, sans-serif" },
  { id: "nunito", label: "Nunito", value: "Nunito, sans-serif" },
  { id: "raleway", label: "Raleway", value: "Raleway, sans-serif" },
  { id: "source-sans", label: "Source Sans 3", value: "'Source Sans 3', sans-serif" },
  { id: "work-sans", label: "Work Sans", value: "'Work Sans', sans-serif" },
  { id: "quicksand", label: "Quicksand", value: "Quicksand, sans-serif" },
  { id: "dm-sans", label: "DM Sans", value: "'DM Sans', sans-serif" },
  { id: "plus-jakarta", label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', sans-serif" },
  { id: "outfit", label: "Outfit", value: "Outfit, sans-serif" },
  { id: "manrope", label: "Manrope", value: "Manrope, sans-serif" },
  { id: "figtree", label: "Figtree", value: "Figtree, sans-serif" },
  { id: "urbanist", label: "Urbanist", value: "Urbanist, sans-serif" },
  { id: "sora", label: "Sora", value: "Sora, sans-serif" },
  { id: "mulish", label: "Mulish", value: "Mulish, sans-serif" },
  { id: "rubik", label: "Rubik", value: "Rubik, sans-serif" },
  { id: "karla", label: "Karla", value: "Karla, sans-serif" },
  { id: "barlow", label: "Barlow", value: "Barlow, sans-serif" },
  { id: "fira-sans", label: "Fira Sans", value: "'Fira Sans', sans-serif" },
  { id: "cantarell", label: "Cantarell", value: "Cantarell, sans-serif" },
  { id: "verdana", label: "Verdana", value: "Verdana, sans-serif" },
  { id: "tahoma", label: "Tahoma", value: "Tahoma, sans-serif" },
  { id: "segoe-ui", label: "Segoe UI", value: "'Segoe UI', sans-serif" },
  { id: "georgia", label: "Georgia", value: "Georgia, serif" },
  { id: "times", label: "Times New Roman", value: "'Times New Roman', serif" },
  { id: "courier", label: "Courier New", value: "'Courier New', monospace" },
];

const fontSizes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24];

export default function DisplaySettings() {
  const { theme, setTheme } = useTheme();

  const [selectedFont, setSelectedFont] = useState(() => {
    return localStorage.getItem("dotr-font") || "arial";
  });

  const [fontSize, setFontSize] = useState(() => {
    return parseInt(localStorage.getItem("dotr-font-size"), 10) || 14;
  });

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const font = fontOptions.find((f) => f.id === selectedFont);
    if (font) {
      document.documentElement.style.setProperty("--font-family", font.value);
      localStorage.setItem("dotr-font", selectedFont);
    }
  }, [selectedFont]);

  useEffect(() => {
    document.documentElement.style.setProperty("--font-size", fontSize + "px");
    localStorage.setItem("dotr-font-size", fontSize);
  }, [fontSize]);

  useEffect(() => {
    if (dropdownOpen && searchRef.current) {
      searchRef.current.focus();
    }
  }, [dropdownOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredFonts = fontOptions.filter((f) =>
    f.label.toLowerCase().includes(search.toLowerCase())
  );

  const currentFont = fontOptions.find((f) => f.id === selectedFont);

  const handleSelectFont = (id) => {
    setSelectedFont(id);
    setDropdownOpen(false);
    setSearch("");
  };

  return (
    <div className="display-settings-page">

      <div className="display-header">
        <h1>Display</h1>
        <p>Customize the look and feel of the system.</p>
      </div>


      {/* ==========================================
          THEME
      ========================================== */}

      <div className="display-card">

        <div className="display-card-header">
          <div className="display-card-icon">
            <Palette size={20} />
          </div>
          <div>
            <h2>Theme</h2>
            <p>Choose your preferred color theme.</p>
          </div>
        </div>

        <div className="theme-grid">

          {themeOptions.map((t) => {

            const Icon = t.icon;

            return (
              <button
                key={t.id}
                type="button"
                className={
                  "theme-card" +
                  (theme === t.id ? " theme-card-active" : "")
                }
                onClick={() => setTheme(t.id)}
              >
                <div
                  className="theme-card-preview"
                  style={{ background: t.bg, borderColor: theme === t.id ? t.accent : "transparent" }}
                >
                  <div
                    className="theme-card-mini-header"
                    style={{ background: t.fg, opacity: 0.15 }}
                  />
                  <div className="theme-card-mini-row">
                    <div className="theme-card-mini-sidebar" style={{ background: t.accent, opacity: 0.25 }} />
                    <div className="theme-card-mini-content" style={{ background: t.fg, opacity: 0.08 }} />
                  </div>
                </div>
                <div className="theme-card-info">
                  <Icon size={14} style={{ color: theme === t.id ? t.accent : undefined }} />
                  <span>{t.label}</span>
                </div>
              </button>
            );

          })}

        </div>

      </div>


      {/* ==========================================
          FONT
      ========================================== */}

      <div className="display-card">

        <div className="display-card-header">
          <div className="display-card-icon">
            <Type size={20} />
          </div>
          <div>
            <h2>Font</h2>
            <p>Change the font family and size used across the system.</p>
          </div>
        </div>

        <div className="font-settings">

          {/* FONT FAMILY */}
          <div className="font-field">
            <label>Font Family</label>
            <div className="font-dropdown" ref={dropdownRef}>

              <button
                type="button"
                className="font-dropdown-trigger"
                onClick={() => { setDropdownOpen((prev) => !prev); setSearch(""); }}
              >
                <span
                  className="font-dropdown-value"
                  style={{ fontFamily: currentFont?.value }}
                >
                  {currentFont?.label}
                </span>
                <ChevronDown
                  size={16}
                  className={"font-dropdown-chevron" + (dropdownOpen ? " open" : "")}
                />
              </button>

              {dropdownOpen && (
                <div className="font-dropdown-menu">

                  <div className="font-dropdown-search-wrap">
                    <Search size={14} className="font-dropdown-search-icon" />
                    <input
                      ref={searchRef}
                      type="text"
                      className="font-dropdown-search"
                      placeholder="Search fonts..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>

                  <div className="font-dropdown-list">

                    {filteredFonts.length === 0 && (
                      <div className="font-dropdown-empty">No fonts found</div>
                    )}

                    {filteredFonts.map((font) => (
                      <button
                        key={font.id}
                        type="button"
                        className={
                          "font-dropdown-item" +
                          (selectedFont === font.id ? " font-dropdown-item-active" : "")
                        }
                        onClick={() => handleSelectFont(font.id)}
                      >
                        <span
                          className="font-dropdown-item-label"
                          style={{ fontFamily: font.value }}
                        >
                          {font.label}
                        </span>
                      </button>
                    ))}

                  </div>

                </div>
              )}

            </div>
          </div>

          {/* FONT SIZE */}
          <div className="font-field">
            <label>Font Size</label>
            <div className="font-size-row">
              {fontSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={
                    "font-size-btn" +
                    (fontSize === size ? " font-size-btn-active" : "")
                  }
                  onClick={() => setFontSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* PREVIEW */}
          <div className="font-preview">
            <span className="font-preview-label">Preview</span>
            <p
              className="font-preview-text"
              style={{
                fontFamily: currentFont?.value,
                fontSize: fontSize + "px",
              }}
            >
              The quick brown fox jumps over the lazy dog
            </p>
          </div>

        </div>

      </div>

    </div>
  );
}
