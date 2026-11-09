import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";

import {
  Bell,
  X,
  Check,
  Sun,
  Moon,
  User,
  LogOut,
  ChevronDown,
  Lock,
  Settings,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import AutoRefreshIndicator from "./AutoRefreshIndicator";
import { logout } from "../api/authApi";
import { useAccountDisplay } from "../context/account";
import useNotifications from "../hooks/useNotifications";
import NotificationItem from "../components/NotificationItem";
import useDropdown from "../hooks/useDropdown";
import { getNotificationTarget } from "../utils/notificationCenter";

import "../styles/components/Navbar.css";
import { useTheme } from "../context/ThemeContext.jsx";
import { useSecurityPasscode } from "../context/SecurityPasscodeContext";



export default function Navbar() {
  const { isDarkMode, toggleTheme } = useTheme();
  const { lock: lockSystem } = useSecurityPasscode();

  const navigate = useNavigate();
  const {
    name: accountName,
    picture: accountPicture,
    initials: accountInitials,
  } = useAccountDisplay();

  // Same image Account Settings shows: the saved account photo when there is
  // one, otherwise its default logo. A broken image falls back to initials.
  const [failedAvatarSrc, setFailedAvatarSrc] = useState("");
  const avatarSrc = accountPicture || dotrLogo;
  const avatarShowsInitials = !avatarSrc || failedAvatarSrc === avatarSrc;

  // =========================================================
  // PROFILE DROPDOWN
  // =========================================================

  const [isProfileOpen, setIsProfileOpen] = useDropdown();

  const profileRef = useRef(null);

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
  // AUTO REFRESH STATE
  // =========================================================

  const [isRefreshing, setIsRefreshing] = useState(false);

  // =========================================================
  // LISTEN FOR AUTO REFRESH STATUS
  // =========================================================

  useEffect(() => {
    const handleRefreshStatus = (event) => {
      setIsRefreshing(event.detail?.active ?? false);
    };

    window.addEventListener("dashboard-refresh-status", handleRefreshStatus);

    return () => {
      window.removeEventListener("dashboard-refresh-status", handleRefreshStatus);
    };
  }, []);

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
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [setIsProfileOpen]);

  // =========================================================
  // SIGN OUT

  const handleSignOut = async () => {
    // Kill the server session too — the sign-out button must be a real logout,
    // not just clearing a local key.
    try {
      await logout();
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
            LEFT SIDE
        ================================================= */}

        <div className="navbar-left">

          {/* DOTr header accent (global) */}
          <svg
            className="navbar-header-accent"
            xmlns="http://www.w3.org/2000/svg"
            width="63"
            height="40"
            viewBox="0 0 63 40"
            aria-hidden="true"
          >
            <title>DOTr diagonal header accent</title>
            <rect width="63" height="40" fill="#FFFFFF" />
            <polygon points="0,0 39,0 10,40 0,40" fill="#0047BA" />
            <polygon points="39,0 47,0 18,40 10,40" fill="#FFFFFF" />
            <polygon points="47,0 63,0 34,40 18,40" fill="#ED1C24" />
          </svg>

       
 
          <h2 className="navbar-title">
            DOTr-Human Resource Information System
          </h2>

        </div>

        {/* =================================================
            RIGHT SIDE
        ================================================= */}

        <div className="navbar-right">

          {/* =================================================
              AUTO REFRESH
          ================================================= */}

          <AutoRefreshIndicator
            active={isRefreshing}
          />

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

              <span className={`profile-av${accountPicture && !avatarShowsInitials ? " profile-av-photo" : ""}`}>
                {avatarShowsInitials ? (
                  <span className="profile-initials">{accountInitials}</span>
                ) : (
                  <img
                    src={avatarSrc}
                    alt=""
                    aria-hidden
                    onError={() => setFailedAvatarSrc(avatarSrc)}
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

            {isProfileOpen && (
              <div className="profile-dropdown">

                {/* =================================================
                    PROFILE HEADER
                ================================================= */}

                <div className="profile-dropdown-header">

                  <div className={`profile-dropdown-avatar${accountPicture && !avatarShowsInitials ? " profile-av-photo" : ""}`}>
                    {avatarShowsInitials ? (
                      <span className="profile-initials">{accountInitials}</span>
                    ) : (
                      <img
                        src={avatarSrc}
                        alt=""
                        aria-hidden
                        onError={() => setFailedAvatarSrc(avatarSrc)}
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
                    DARK MODE
                ================================================= */}

                <div className="profile-menu-item theme-menu-item">

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon">

                      {isDarkMode ? (
                        <Moon size={17} />
                      ) : (
                        <Sun size={17} />
                      )}

                    </span>

                    <span>
                      Dark Mode
                    </span>

                  </span>

                  <button
                    type="button"
                    className={`dropdown-theme-toggle ${
                      isDarkMode
                        ? "dropdown-theme-dark"
                        : "dropdown-theme-light"
                    }`}
                    onClick={toggleTheme}
                    aria-label={
                      isDarkMode
                        ? "Switch to light mode"
                        : "Switch to dark mode"
                    }
                  >

                    <span className="dropdown-theme-track">

                      <span className="dropdown-theme-thumb">

                        {isDarkMode ? (
                          <Moon size={12} />
                        ) : (
                          <Sun size={12} />
                        )}

                      </span>

                    </span>

                  </button>

                </div>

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

              </div>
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
