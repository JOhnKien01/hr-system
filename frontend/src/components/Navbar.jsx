import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

import {
  Bell,
  X,
  Check,
  User,
  LogOut,
  ChevronDown,
  Lock,
  Settings,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import { logout } from "../api/authApi";
import { useAccountDisplay } from "../context/account";
import useNotifications from "../hooks/useNotifications";
import NotificationItem from "./notifications/NotificationItem";
import useDropdown from "../hooks/useDropdown";
import { getNotificationTarget } from "../utils/notificationCenter";

import "../styles/components/Navbar.css";
import { useSecurityPasscode } from "../context/SecurityPasscodeContext";



export default function Navbar() {
  
  const { lock: lockSystem, locked } = useSecurityPasscode();

  const navigate = useNavigate();
  const {
    name: accountName,
    picture: accountPicture,
    initials: accountInitials,
  } = useAccountDisplay();

  const [failedAvatarSrc, setFailedAvatarSrc] = useState("");
  const avatarSrc = accountPicture || "";
  const avatarShowsInitials = !accountPicture || failedAvatarSrc === accountPicture;

  useEffect(() => {
    setFailedAvatarSrc("");
  }, [accountPicture]);

  useEffect(() => {
    const retry = () => setFailedAvatarSrc("");
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  // Retry the avatar after a network hiccup instead of staying on initials.
  useEffect(() => {
    setFailedAvatarSrc("");
  }, [avatarSrc]);

  useEffect(() => {
    const retry = () => setFailedAvatarSrc("");
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  // =========================================================
  // PROFILE DROPDOWN
  // =========================================================

  const [isProfileOpen, setIsProfileOpen] = useDropdown();

  const profileRef = useRef(null);
  const profileDropdownRef = useRef(null);
  const [profileDropdownStyle, setProfileDropdownStyle] = useState(null);

  // =========================================================
  // NOTIFICATION STATE (hook-owned; dropdown chrome only here)
  // =========================================================

  const [isNotificationOpen, setIsNotificationOpen] = useDropdown();
  const notificationRef = useRef(null);
  const notificationBellRef = useRef(null);

  const notifications = useNotifications({ poll: true });

  const toggleNotifications = () => {
    setIsNotificationOpen((previous) => !previous);
    setIsProfileOpen(false);
  };

  const closeNotifications = () => setIsNotificationOpen(false);

  const handleNotificationOpen = (notification) => {
    const id = notification.id || notification.notification_id;
    if (!notification.read) notifications.markRead(id);
    const target = getNotificationTarget(notification);
    if (target) {
      setIsNotificationOpen(false);
      navigate(target.path, { state: target.state });
    }
  };

  // Close both dropdowns when the app becomes locked, so the account menu
  // never stays open above the unlock screen.
  useEffect(() => {
    if (locked) {
      setIsProfileOpen(false);
      setIsNotificationOpen(false);
    }
  }, [locked, setIsProfileOpen, setIsNotificationOpen]);

  // Close the dropdown on outside click / Escape.
  useEffect(() => {
    if (!isNotificationOpen) return undefined;
    const onOutside = (event) => {
      if (
        (notificationBellRef.current && notificationBellRef.current.contains(event.target)) ||
        (notificationRef.current && notificationRef.current.contains(event.target))
      ) {
        return;
      }
      setIsNotificationOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setIsNotificationOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [isNotificationOpen, setIsNotificationOpen]);


  // =========================================================
  // TOGGLE PROFILE
  // =========================================================

  const toggleProfile = () => {
    setIsProfileOpen((previous) => !previous);
    setIsNotificationOpen(false);
  };

  // =========================================================
  // CLOSE PROFILE WHEN CLICKING OUTSIDE
  // =========================================================

  useEffect(() => {
    const handleOutsideClick = (event) => {
      const insideTrigger = profileRef.current && profileRef.current.contains(event.target);
      const insideMenu = profileDropdownRef.current && profileDropdownRef.current.contains(event.target);
      if (!insideTrigger && !insideMenu) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [setIsProfileOpen]);

  // The dropdown is portalled to <body> so it is not capped by the navbar's
  // stacking context and page layers cannot cover it. Position it under the
  // account button with fixed coordinates.
  useLayoutEffect(() => {
    if (!isProfileOpen) return undefined;
    const updatePosition = () => {
      const rect = profileRef.current?.getBoundingClientRect();
      if (!rect) return;
      setProfileDropdownStyle({
        position: "fixed",
        top: rect.bottom + 10,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isProfileOpen]);

  // =========================================================
  // SIGN OUT

  const handleSignOut = async () => {
    // Kill the server session too — the sign-out button must be a real logout,
    // not just clearing a local key.
    try {
      await Promise.race([
        logout(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {
      /* backend down — nothing to invalidate remotely; UI signs out regardless */
    }

    // Close dropdown
    setIsProfileOpen(false);

    // Close notifications
    setIsNotificationOpen(false);

    // Return to login page
    navigate("/");
  };

  return (
    <>
      {/* =================================================
          NAVBAR
      ================================================= */}

      <header className="navbar">

        {/* =================================================
            BRANDED IDENTITY FIELD
            The branding sits on the Banner.png artwork, which
            supplies the flag ribbon, the blue field and the
            red/yellow ribbons sweeping to the right.
        ================================================= */}

        <div className="navbar-identity">

          {/* =================================================
              LEFT SIDE — DOTr branding
          ================================================= */}

          <div className="navbar-brand">

            {/* Official DOTr logo — primary identity */}
            <img
              className="navbar-brand-logo"
              src={dotrLogo}
              alt="Department of Transportation"
            />

            <div className="navbar-brand-text">
              <h2 className="navbar-department">
                Department of Transportation (DOTr)
              </h2>
              <span className="navbar-subtitle">
                Human Resource Information System (HRIS)
              </span>
            </div>

          </div>

          {/* =================================================
              BAGONG PILIPINAS BRANDING
          ================================================= */}

          <div className="navbar-bagong">

            <span className="navbar-bagong-mark">
              <img
                className="navbar-bagong-logo"
                src="/Bagong_Pilipinas_Logo.svg.webp"
                alt=""
              />
            </span>

            <span className="navbar-bagong-name">
              BAGONG
              <br />
              PILIPINAS
            </span>
          </div>

        </div>

        {/* =================================================
            RIGHT SIDE
        ================================================= */}

        <div className="navbar-right">

          {/* =================================================
              AGENCY LOGOS
          ================================================= */}

          <img
            className="navbar-agency-logo"
            src="/Land_Transportation_Office.svg.webp"
            alt="Land Transportation Office"
          />

          <img
            className="navbar-agency-logo"
            src="/LTFRB_Seal.svg.webp"
            alt="Land Transportation Franchising and Regulatory Board"
          />

          <span className="navbar-divider" aria-hidden="true" />

          {/* =================================================
              NOTIFICATION
          ================================================= */}

          <div className="notification-bell-wrapper" ref={notificationBellRef}>
            <button
              type="button"
              className={`notification-button ${
                isNotificationOpen
                  ? "notification-active"
                  : ""
              }`}
              onClick={toggleNotifications}
              aria-label="Notifications"
            >
              <Bell size={21} />

              {notifications.counts.unread > 0 && (
                <span className="notification-badge">
                  {notifications.counts.unread > 9
                    ? "9+"
                    : notifications.counts.unread}
                </span>
              )}
            </button>
          </div>

          {/* =================================================
              PROFILE
          ================================================= */}

          <div
            className="profile-wrapper"
            ref={profileRef}
          >

            <button
              type="button"
              className={`profile-button ${
                isProfileOpen
                  ? "profile-active"
                  : ""
              }`}
              onClick={toggleProfile}
              aria-label="Open profile menu"
              aria-expanded={isProfileOpen}
              aria-haspopup="menu"
            >

              <span className="profile-av profile-av-photo">
                <span className="profile-initials">{accountInitials || "?"}</span>
                {accountPicture && (
                  <img
                    src={avatarSrc}
                    alt=""
                    aria-hidden
                    style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover", borderRadius:"50%", opacity: avatarShowsInitials ? 0 : 1, transition:"opacity 150ms ease" }}
                    onLoad={() => setFailedAvatarSrc("")}
                    onError={() => {
                      setFailedAvatarSrc(accountPicture);
                    }}
                  />
                )}
              </span>

              <span className="profile-info">

                <span className="profile-name">
                  {accountName}
                </span>

              </span>

              <ChevronDown
                size={16}
                className={`profile-chevron ${
                  isProfileOpen
                    ? "profile-chevron-open"
                    : ""
                }`}
              />

            </button>

            {/* =================================================
                PROFILE DROPDOWN
            ================================================= */}

            {isProfileOpen && createPortal(
              <div
                className="profile-dropdown"
                ref={profileDropdownRef}
                style={profileDropdownStyle || undefined}
              >

                {/* =================================================
                    PROFILE HEADER
                ================================================= */}

                <div className="profile-dropdown-header">

                   <div className="profile-dropdown-avatar profile-av-photo">
                     <span className="profile-initials">{accountInitials || "?"}</span>
                     {accountPicture && (
                       <img
                         src={avatarSrc}
                         alt=""
                         aria-hidden
                         style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover", borderRadius:"50%", opacity: avatarShowsInitials ? 0 : 1, transition:"opacity 150ms ease" }}
                         onLoad={() => setFailedAvatarSrc("")}
                         onError={() => {
                           setFailedAvatarSrc(accountPicture);
                           if (!hasRetried) {
                             setHasRetried(true);
                             window.setTimeout(() => {
                               setFailedAvatarSrc("");
                               setAvatarRetry((n) => n + 1);
                             }, 2000);
                           }
                         }}
                       />
                     )}
                   </div>

                  <h4>
                    {accountName}
                  </h4>

                </div>

                <div className="profile-divider" />

                {/* =================================================
                    MY PROFILE
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate(
                      "/settings/profile-settings"
                    );
                  }}
                >

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon">
                      <User size={17} />
                    </span>

                    <span>
                      My Profile
                    </span>

                  </span>

                </button>

                {/* =================================================
                    SETTINGS
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate(
                      "/settings"
                    );
                  }}
                >

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon">
                      <Settings size={17} />
                    </span>

                    <span>
                      Settings
                    </span>

                  </span>

                </button>

                <div className="profile-divider" />

                {/* =================================================
                    LOCK SYSTEM
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    lockSystem();
                  }}
                >
                  <span className="profile-menu-left">
                    <span className="profile-menu-icon">
                      <Lock size={17} />
                    </span>
                    <span>
                      Lock System
                    </span>
                  </span>
                </button>

                {/* =================================================
                    SIGN OUT
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item signout-menu-item"
                  onClick={handleSignOut}
                >

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon signout-icon">
                      <LogOut size={17} />
                    </span>

                    <span>
                      Sign out
                    </span>

                  </span>

                </button>

              </div>,
              document.body
            )}

          </div>

        </div>

      </header>

      {/* =====================================================
          NOTIFICATION DROPDOWN
      ===================================================== */}
      <div className="notification-wrapper" ref={notificationRef}>
        {isNotificationOpen && (
          <div className="notification-dropdown" role="dialog" aria-label="Notifications">
            <div className="notification-dropdown-header">
              <div>
                <h3>Notifications</h3>
                <p>
                  {notifications.counts.unread > 0
                    ? `${notifications.counts.unread} unread notification${notifications.counts.unread > 1 ? "s" : ""}`
                    : "No unread notifications"}
                </p>
              </div>
              <button
                type="button"
                className="notification-close"
                onClick={closeNotifications}
                aria-label="Close notifications"
              >
                <X size={18} />
              </button>
            </div>

            {notifications.counts.unread > 0 && (
              <div className="notification-actions">
                <button
                  type="button"
                  className="mark-all-button"
                  onClick={notifications.markAllRead}
                >
                  <Check size={15} />
                  Mark all as read
                </button>
              </div>
            )}

            {notifications.error && (
              <div className="notification-load-error" role="alert">
                Couldn't load notifications: {notifications.error.message}
                <button type="button" onClick={() => notifications.reload()}>
                  Retry
                </button>
              </div>
            )}

            <div className="notification-list">
              {notifications.loading && notifications.notifications.length === 0 ? (
                <div className="notification-loading">Loading notifications�</div>
              ) : notifications.notifications.length > 0 ? (
                notifications.notifications.map((notification) => (
                  <NotificationItem
                    key={notification.id || notification.notification_id}
                    notification={notification}
                    pending={notifications.pendingIds}
                    compact
                    onOpen={handleNotificationOpen}
                    actions={{
                      onMarkRead: notifications.markRead,
                      onMarkUnread: notifications.markUnread,
                      onArchive: notifications.archive,
                      onRestore: notifications.restore,
                    }}
                  />
                ))
              ) : (
                <div className="no-notifications">
                  <Bell size={30} strokeWidth={1.4} />
                  <h4>No notifications</h4>
                  <p>You're all caught up.</p>
                </div>
              )}
            </div>

            <div className="notification-dropdown-footer">
              <button
                type="button"
                className="notification-dropdown-link"
                onClick={() => {
                  closeNotifications();
                  navigate("/notifications");
                }}
              >
                View all notifications
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
