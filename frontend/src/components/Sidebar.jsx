import { useRef, useState, useEffect, useLayoutEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import {
  LayoutDashboard,
  Users,
  BriefcaseBusiness,
  FileUser,
  Archive,
  Trash2,
  History,
  Shield,
  ChevronLeft,
} from "lucide-react";

import { useAccount, useAccountDisplay, initialsOf, effectiveAvatarUrl } from "../context/account";
import "../styles/components/Sidebar.css";

const NAV_ITEMS = [
  { id: "overview", to: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { id: "employees", to: "/employees", label: "Plantilla Employee", Icon: Users },
  {
    id: "contract-of-service",
    to: "/contract-of-service",
    label: "Contract of Service / Job Order",
    Icon: FileUser,
    twoLine: true,
  },
  {
    id: "position-history",
    to: "/positions",
    label: "Positions",
    Icon: BriefcaseBusiness,
  },
  { id: "archive", to: "/archive", label: "Archive", Icon: Archive },
  { id: "trash-bin", to: "/trash-bin", label: "Trash Bin", Icon: Trash2 },
  { id: "history", to: "/history", label: "History", Icon: History },
];

// Central route-to-sidebar map. Each base matches the page itself and every
// child route beneath it (profile tabs keep the parent highlighted). The
// employee and contract profile routes are shared by the Plantilla / COS lists
// and the Archive / Trash Bin, so those links carry their origin in `?from=`;
// that origin wins over the path match.
const SIDEBAR_ROUTE_MAP = [
  { id: "overview", bases: ["/dashboard"] },
  { id: "employees", bases: ["/employees", "/employee"] },
  { id: "position-history", bases: ["/positions", "/position-history"] },
  { id: "contract-of-service", bases: ["/contract-of-service"] },
  { id: "archive", bases: ["/archive"] },
  { id: "trash-bin", bases: ["/trash-bin"] },
  { id: "history", bases: ["/history"] },
];

const PROFILE_ORIGIN_SECTIONS = {
  archive: "archive",
  "trash-bin": "trash-bin",
};

function matchesBase(pathname, base) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function resolveActiveSection(pathname, search) {
  const origin = new URLSearchParams(search).get("from");
  if (
    origin &&
    PROFILE_ORIGIN_SECTIONS[origin] &&
    (pathname.startsWith("/employee/") ||
      pathname.startsWith("/contract-of-service/profile/"))
  ) {
    return PROFILE_ORIGIN_SECTIONS[origin];
  }

  const match = SIDEBAR_ROUTE_MAP.find(({ bases }) =>
    bases.some((base) => matchesBase(pathname, base)),
  );
  return match?.id ?? null;
}

export default function Sidebar({ isOpen, onToggle }) {
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const indicatorRef = useRef(null);
  const location = useLocation();
  const activeSection = resolveActiveSection(location.pathname, location.search);
  const { name: displayName, picture, initials } = useAccountDisplay();
  const { account } = useAccount();
  const isAdmin = account?.role === "admin";
  const [hoverId, setHoverId] = useState(null);
  const [tip, setTip] = useState({ label: "", y: 0, visible: false });
  const [avatarLoaded, setAvatarLoaded] = useState(false);
<<<<<<< HEAD
  const [avatarRetry, setAvatarRetry] = useState(0);
  const [hasRetried, setHasRetried] = useState(false);
  const avatarSrc = avatarRetry > 0 && picture
    ? `${picture}${picture.includes("?") ? "&" : "?"}r=${avatarRetry}`
    : picture;
=======
  const avatarImgRef = useRef(null);
  const avatarSrc = picture || "";

  // Cached images never fire `onLoad`, so check completeness after the URL
  // changes and flip the avatar visible if it already loaded.
  useEffect(() => {
    const img = avatarImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setAvatarLoaded(true);
    }
  }, [avatarSrc]);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

  // Reset load state whenever the picture URL changes.
  useEffect(() => {
    setAvatarLoaded(false);
<<<<<<< HEAD
    setAvatarRetry(0);
    setHasRetried(false);
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  }, [picture]);

  // Retry once on reconnect.
  useEffect(() => {
<<<<<<< HEAD
    const retry = () => {
      setAvatarLoaded(false);
      setAvatarRetry((n) => n + 1);
    };
=======
    const retry = () => setAvatarLoaded(false);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  // Ctrl+X toggles sidebar.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (
        event.key?.toLowerCase() !== "x" ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      const target = event.target;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        target?.isContentEditable ||
        tag === "input" ||
        tag === "textarea" ||
        tag === "select";
      if (isEditable) return;
      event.preventDefault();
      onToggle?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onToggle]);

  // Hover state can survive "the pointer left" when the browser itself loses
  // focus or the pointer never crosses an element leave event (alt-tab, switch
  // to another program, the browser button, ...). Clear it from anywhere: as
  // soon as the pointer isn't over the sidebar, or when the window regains
  // focus, so the rail never comes back with a pill or tooltip stuck on.
  useEffect(() => {
    const resetHover = () => {
      setHoverId(null);
      setTip((current) => ({ ...current, visible: false }));
    };
    const handleMouseOverOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) resetHover();
    };
    window.addEventListener("blur", resetHover);
    window.addEventListener("pagehide", resetHover);
    window.addEventListener("focus", resetHover);
    document.addEventListener("pointerleave", resetHover);
    document.addEventListener("visibilitychange", resetHover);
    document.addEventListener("mouseover", handleMouseOverOutside);
    return () => {
      window.removeEventListener("blur", resetHover);
      window.removeEventListener("pagehide", resetHover);
      window.removeEventListener("focus", resetHover);
      document.removeEventListener("pointerleave", resetHover);
      document.removeEventListener("visibilitychange", resetHover);
      document.removeEventListener("mouseover", handleMouseOverOutside);
    };
  }, []);

  // Sliding hover highlight: one tile per list that exists only under the pointer
  // (or keyboard focus); it fades in where you point and glides between rows.
  useLayoutEffect(() => {
    const list = listRef.current;
    const indicator = indicatorRef.current;
    if (!list || !indicator) return;
    const place = () => {
      const target = hoverId ? list.querySelector(`[data-nav-id="${hoverId}"]`) : null;
      if (!target) {
        indicator.dataset.visible = "false";
        return;
      }
      const wasHidden = indicator.dataset.visible !== "true";
      if (wasHidden) indicator.dataset.ready = "false";
      indicator.style.transform = `translateY(${target.offsetTop}px)`;
      indicator.dataset.visible = "true";
      if (wasHidden) {
        requestAnimationFrame(() => {
          indicator.dataset.ready = "true";
        });
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [hoverId]);

  // The collapsed rail expands each icon into a CSS pill (see Sidebar.css);
  // hoverId only drives the sliding highlight. Profile name keeps the shared tip.
  const onHoverChange = (target) => {
    const root = rootRef.current;
    if (!target || !root) {
      setTip((current) => ({ ...current, visible: false }));
      return;
    }
    const rootTop = root.getBoundingClientRect().top;
    const box = target.element.getBoundingClientRect();
    setTip({ label: target.label, y: box.top - rootTop + box.height / 2, visible: true });
  };

  const hover = (id) => setHoverId(id);

  const clearHover = () => {
    setHoverId(null);
    onHoverChange(null);
  };

  const handleItemPointerEnter = (id, event) => {
    if (!isOpen) {
      const item = event.currentTarget;
      const rect = item.getBoundingClientRect();
      const rootRect = rootRef.current?.getBoundingClientRect();
      const pointerX = event.clientX ?? rect.left;
      const pointerY = event.clientY ?? rect.top;
      const withinIconArea =
        pointerX >= rect.left &&
        pointerX <= rect.right &&
        pointerY >= rect.top &&
        pointerY <= rect.bottom;
      const withinSidebarBounds =
        rootRect &&
        pointerX >= rootRect.left &&
        pointerX <= rootRect.right &&
        pointerY >= rootRect.top &&
        pointerY <= rootRect.bottom;

      if (withinSidebarBounds && withinIconArea) {
        hover(id);
      }
    }
  };

  // Keyboard focus leaving the list clears the highlight, same as the pointer leaving.
  const onListBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) clearHover();
  };

  return (
    <aside
      ref={rootRef}
      className="sidebar sb-float"
      data-collapsed={!isOpen}
      aria-label="Sidebar"
    >
      <div className="sb-panel" data-collapsed={!isOpen}>
        <div className="sb-head">
          <NavLink
            to="/settings/profile-settings"
            className="sb-profile"
            onPointerEnter={(event) =>
              onHoverChange({ label: displayName, element: event.currentTarget })
            }
            onPointerLeave={() => onHoverChange(null)}
            onFocus={(event) =>
              onHoverChange({ label: displayName, element: event.currentTarget })
            }
            onBlur={() => onHoverChange(null)}
          >
            <span className="sb-pic">
               <span className="sb-pic__img">
                 <span className="sb-pic__initials" aria-hidden>{initials || "?"}</span>
                 {picture && (
                   <img
<<<<<<< HEAD
=======
                     ref={avatarImgRef}
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
                     src={avatarSrc}
                     alt=""
                     aria-hidden
                     style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover", borderRadius:"50%", opacity: avatarLoaded ? 1 : 0, transition:"opacity 150ms ease" }}
                     onLoad={() => setAvatarLoaded(true)}
                     onError={() => {
                       setAvatarLoaded(false);
<<<<<<< HEAD
                       if (!hasRetried) {
                         setHasRetried(true);
                         window.setTimeout(() => {
                           setAvatarLoaded(false);
                           setAvatarRetry((n) => n + 1);
                         }, 2000);
                       }
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
                     }}
                   />
                 )}
               </span>
            </span>
            <span className="sb-profile__name sb-fade">{displayName}</span>
          </NavLink>
        </div>

        <div className="sb-body">
          <nav aria-label="Main">
            <div
              ref={listRef}
              className="sb-list"
              onPointerLeave={clearHover}
              onBlur={onListBlur}
            >
              <span ref={indicatorRef} className="sb-indicator" aria-hidden />

              <div className="sb-group" role="group" aria-label="Menu">
                <div className="sb-group__label" aria-hidden={!isOpen || undefined}>
                  <span className="sb-fade">Menu</span>
                </div>

                {NAV_ITEMS.map(({ id, to, label, Icon, twoLine }) => (
                  <Link
                    key={id}
                    to={to}
                    data-nav-id={id}
                    className={
                      activeSection === id ? "sb-item sb-item--active" : "sb-item"
                    }
                    aria-current={activeSection === id ? "page" : undefined}
                    data-hover-active={hoverId === id}
                    onPointerEnter={(event) => {
                      if (isOpen) hover(id);
                      else handleItemPointerEnter(id, event);
                    }}
                    onPointerLeave={() => {
                      if (!isOpen) {
                        setHoverId((current) => (current === id ? null : current));
                      }
                    }}
                    onFocus={() => hover(id)}
                  >
                    <span
                      className="sb-item__icon"
                      onPointerEnter={(event) => {
                        if (!isOpen) handleItemPointerEnter(id, event);
                      }}
                    >
                      <Icon size={24} aria-hidden />
                    </span>

                    {twoLine ? (
                      <span className="sb-item__label contract-service-text sb-fade">
                        <span>Contract of Service /</span>
                        <span>Job Order</span>
                      </span>
                    ) : (
                      <span className="sb-item__label sb-fade">{label}</span>
                    )}
                  </Link>
                ))}

                {isAdmin && (
                  <Link
                    to="/admin"
                    data-nav-id="admin"
                    className="sb-item"
                    onPointerEnter={(event) => {
                      if (!isOpen) handleItemPointerEnter("admin", event);
                    }}
                    onPointerLeave={() => {
                      if (!isOpen) {
                        setHoverId((current) => (current === "admin" ? null : current));
                      }
                    }}
                  >
                    <span className="sb-item__icon">
                      <Shield size={24} aria-hidden />
                    </span>
                    <span className="sb-item__label sb-fade">Admin</span>
                  </Link>
                )}
              </div>
            </div>
          </nav>
        </div>
      </div>

      <button
        type="button"
        className="sb-toggle"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-keyshortcuts="Control+X"
      >
        <ChevronLeft size={20} strokeWidth={2.5} aria-hidden />

        <span className="sb-toggle__tip" aria-hidden>
          {isOpen ? "Collapse" : "Expand"}
        </span>
      </button>

      <span
        className="sb-tip"
        aria-hidden
        data-visible={!isOpen && tip.visible}
        style={{ "--tip-y": `${tip.y}px` }}
      >
        {tip.label}
      </span>
    </aside>
  );
}