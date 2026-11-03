import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";

import {
  Bell,
  X,
  Check,
  Sun,
  Moon,
  User,
  Palette,
  DatabaseBackup,
  LogOut,
  ChevronDown,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import AutoRefreshIndicator from "./AutoRefreshIndicator";
import { getDashboardStats } from "../api/employeeApi";
import { logout } from "../api/authApi";
import { useAccountDisplay } from "../context/account";

import "../styles/components/Navbar.css";
import { useTheme } from "../context/ThemeContext.jsx";

const BIRTHDAY_NOTIFICATION_STATE_KEY = "hrms-birthday-notification-state";
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function getBirthdayCountdown(birthdayDate, today = new Date()) {
  const match = /^([A-Za-z]+)\s+(\d{1,2})$/.exec(
    String(birthdayDate || "").trim(),
  );
  if (!match) return null;

  const month = MONTHS.indexOf(match[1]);
  const day = Number(match[2]);
  if (month < 0 || day < 1 || day > 31) return null;

  const todayDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const makeBirthday = (year) =>
    new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));

  let nextBirthday = makeBirthday(todayDate.getFullYear());
  if (nextBirthday < todayDate) {
    nextBirthday = makeBirthday(todayDate.getFullYear() + 1);
  }

  const utcToday = Date.UTC(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate(),
  );
  const utcBirthday = Date.UTC(
    nextBirthday.getFullYear(),
    nextBirthday.getMonth(),
    nextBirthday.getDate(),
  );

  return {
    daysUntil: Math.round((utcBirthday - utcToday) / 86_400_000),
    birthdayYear: nextBirthday.getFullYear(),
  };
}

function readBirthdayNotificationStates() {
  try {
    const stored = localStorage.getItem(BIRTHDAY_NOTIFICATION_STATE_KEY);
    const states = stored ? JSON.parse(stored) : {};
    if (!states || typeof states !== "object" || Array.isArray(states)) {
      throw new Error("Stored birthday notification state is invalid.");
    }
    return states;
  } catch (error) {
    console.error("Failed to read birthday notification state:", error);
    return {};
  }
}

function persistBirthdayNotificationStates(states) {
  try {
    localStorage.setItem(
      BIRTHDAY_NOTIFICATION_STATE_KEY,
      JSON.stringify(states),
    );
  } catch (error) {
    console.error("Failed to save birthday notification state:", error);
  }
}

export default function Navbar() {
  const { isDarkMode, toggleTheme } = useTheme();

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

  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const profileRef = useRef(null);

  // =========================================================
  // NOTIFICATION STATE
  // =========================================================

  const [isNotificationOpen, setIsNotificationOpen] =
    useState(false);

  const [notifications, setNotifications] = useState([]);
  const [birthdayAlerts, setBirthdayAlerts] = useState([]);
  const [birthdayNotificationStates, setBirthdayNotificationStates] =
    useState(readBirthdayNotificationStates);
  const [birthdayNotificationError, setBirthdayNotificationError] =
    useState(null);

  const loadBirthdayAlerts = useCallback(async (isCancelled = () => false) => {
    try {
      const dashboardStats = await getDashboardStats();
      if (!Array.isArray(dashboardStats.upcomingBirthdays)) {
        throw new Error("Dashboard response did not include upcoming birthdays.");
      }

      const alerts = dashboardStats.upcomingBirthdays
        .map((birthday) => {
          const countdown = getBirthdayCountdown(birthday.date);
          return countdown && countdown.daysUntil <= 3
            ? { ...birthday, ...countdown }
            : null;
        })
        .filter(Boolean);

      if (isCancelled()) return;
      setBirthdayAlerts(alerts);
      setBirthdayNotificationError(null);
    } catch (error) {
      console.error("Failed to load birthday notifications:", error);
      if (!isCancelled()) setBirthdayNotificationError(error);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => loadBirthdayAlerts(() => cancelled);
    const loadWhenVisible = () => {
      if (document.visibilityState === "visible") load();
    };

    load();
    const refreshTimer = window.setInterval(load, 60 * 60 * 1000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", loadWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [loadBirthdayAlerts]);

  const liveBirthdayNotifications = birthdayAlerts
    .map((birthday) => {
      const id = `birthday-${birthday.id}-${birthday.birthdayYear}`;
      const status = birthdayNotificationStates[id] || {};
      const timeLabel =
        birthday.daysUntil === 0
          ? "Today"
          : birthday.daysUntil === 1
            ? "Tomorrow"
            : `In ${birthday.daysUntil} days`;
      const birthdayDate =
        birthday.daysUntil === 0
          ? "today"
          : birthday.daysUntil === 1
            ? "tomorrow"
            : `in ${birthday.daysUntil} days`;

      return {
        id,
        title: "Upcoming Birthday",
        message: `${birthday.name}'s birthday is ${birthdayDate} (${birthday.date}).`,
        time: timeLabel,
        type: "birthday",
        read: Boolean(status.read),
        dismissed: Boolean(status.dismissed),
      };
    })
    .filter((notification) => !notification.dismissed);

  const visibleNotifications = [
    ...notifications,
    ...liveBirthdayNotifications,
  ];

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

    window.addEventListener(
      "dashboard-refresh-status",
      handleRefreshStatus
    );

    return () => {
      window.removeEventListener(
        "dashboard-refresh-status",
        handleRefreshStatus
      );
    };
  }, []);

  // =========================================================
  // COUNT UNREAD NOTIFICATIONS
  // =========================================================

  const unreadCount = visibleNotifications.filter(
    (notification) => !notification.read
  ).length;

  const updateBirthdayNotificationState = (id, updates) => {
    const nextStates = {
      ...birthdayNotificationStates,
      [id]: {
        ...(birthdayNotificationStates[id] || {}),
        ...updates,
      },
    };

    setBirthdayNotificationStates(nextStates);
    persistBirthdayNotificationStates(nextStates);
  };

  // =========================================================
  // TOGGLE NOTIFICATIONS
  // =========================================================

  const toggleNotifications = () => {
    setIsNotificationOpen((previous) => !previous);

    // Close profile dropdown when notification opens
    setIsProfileOpen(false);
  };

  // =========================================================
  // TOGGLE PROFILE
  // =========================================================

  const toggleProfile = () => {
    setIsProfileOpen((previous) => !previous);

    // Close notification panel when profile opens
    setIsNotificationOpen(false);
  };

  // =========================================================
  // CLOSE PROFILE WHEN CLICKING OUTSIDE
  // =========================================================

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target)
      ) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );
    };
  }, []);

  // =========================================================
  // MARK SINGLE NOTIFICATION AS READ
  // =========================================================

  const markAsRead = (id) => {
    const isBirthdayNotification = liveBirthdayNotifications.some(
      (notification) => notification.id === id,
    );

    setNotifications(
      (previousNotifications) =>
        previousNotifications.map((notification) =>
          notification.id === id
            ? {
                ...notification,
                read: true,
              }
            : notification
        )
    );

    if (isBirthdayNotification) {
      updateBirthdayNotificationState(id, { read: true });
    }
  };

  // =========================================================
  // MARK ALL AS READ
  // =========================================================

  const markAllAsRead = () => {
    setNotifications(
      (previousNotifications) =>
        previousNotifications.map((notification) => ({
          ...notification,
          read: true,
        }))
    );

    if (liveBirthdayNotifications.length > 0) {
      const nextStates = { ...birthdayNotificationStates };
      liveBirthdayNotifications.forEach(({ id }) => {
        nextStates[id] = {
          ...(nextStates[id] || {}),
          read: true,
        };
      });
      setBirthdayNotificationStates(nextStates);
      persistBirthdayNotificationStates(nextStates);
    }
  };

  // =========================================================
  // REMOVE NOTIFICATION
  // =========================================================

  const removeNotification = (id) => {
    setNotifications(
      (previousNotifications) =>
        previousNotifications.filter(
          (notification) =>
            notification.id !== id
        )
    );

    if (liveBirthdayNotifications.some((notification) => notification.id === id)) {
      updateBirthdayNotificationState(id, { dismissed: true });
    }
  };

  // =========================================================
  // SIGN OUT
  // =========================================================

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

            {unreadCount > 0 && (
              <span className="notification-badge">
                {unreadCount > 9
                  ? "9+"
                  : unreadCount}
              </span>
            )}
          </button>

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
                    BACKUP & RECOVERY
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate(
                      "/settings/backup-recovery"
                    );
                  }}
                >

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon">
                      <DatabaseBackup size={17} />
                    </span>

                    <span>
                      Backup & Recovery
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

                {/* =================================================
                    DISPLAY & PREFERENCES
                ================================================= */}

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate(
                      "/settings/display"
                    );
                  }}
                >

                  <span className="profile-menu-left">

                    <span className="profile-menu-icon">
                      <Palette size={17} />
                    </span>

                    <span>
                      Display & Preferences
                    </span>

                  </span>

                </button>

                <div className="profile-divider" />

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
          NOTIFICATION OVERLAY
      ===================================================== */}

      {isNotificationOpen && (
        <div
          className="notification-overlay"
          onClick={() =>
            setIsNotificationOpen(false)
          }
        />
      )}

      {/* =====================================================
          NOTIFICATION SIDE PANEL
      ===================================================== */}

      <aside
        className={`notification-panel ${
          isNotificationOpen
            ? "notification-panel-open"
            : ""
        }`}
      >

        {/* =================================================
            PANEL HEADER
        ================================================= */}

        <div className="notification-header">

          <div>

            <h3>
              Notifications
            </h3>

            <p>
              {unreadCount > 0
                ? `${unreadCount} unread notification${
                    unreadCount > 1
                      ? "s"
                      : ""
                  }`
                : "No unread notifications"}
            </p>

          </div>

          <button
            type="button"
            className="notification-close"
            onClick={() =>
              setIsNotificationOpen(false)
            }
            aria-label="Close notifications"
          >
            <X size={20} />
          </button>

        </div>

        {/* =================================================
            MARK ALL AS READ
        ================================================= */}

        {unreadCount > 0 && (
          <div className="notification-actions">

            <button
              type="button"
              onClick={markAllAsRead}
              className="mark-all-button"
            >
              <Check size={15} />
              Mark all as read
            </button>

          </div>
        )}

        {/* =================================================
            NOTIFICATION LIST
        ================================================= */}

        <div className="notification-list">

          {birthdayNotificationError && (
            <div className="notification-load-error" role="alert">
              Couldn't load upcoming birthday notifications:{" "}
              {birthdayNotificationError.message}
              <button type="button" onClick={() => loadBirthdayAlerts()}>
                Retry
              </button>
            </div>
          )}

          {visibleNotifications.length > 0 ? (
            visibleNotifications.map(
              (notification) => (

                <div
                  key={notification.id}
                  className={`notification-item ${
                    !notification.read
                      ? "notification-unread"
                      : ""
                  }`}
                  onClick={() =>
                    markAsRead(
                      notification.id
                    )
                  }
                >

                  {!notification.read && (
                    <span className="notification-unread-dot" />
                  )}

                  <div className="notification-content">

                    <div className="notification-item-header">

                      <h4>
                        {notification.title}
                      </h4>

                      {!notification.read && (
                        <span className="unread-label">
                          Unread
                        </span>
                      )}

                    </div>

                    <p>
                      {notification.message}
                    </p>

                    <span className="notification-time">
                      {notification.time}
                    </span>

                  </div>

                  {/* MARK READ */}

                  {!notification.read && (
                    <button
                      type="button"
                      className="mark-read-button"
                      onClick={(event) => {
                        event.stopPropagation();

                        markAsRead(
                          notification.id
                        );
                      }}
                      title="Mark as read"
                    >
                      <Check size={16} />
                    </button>
                  )}

                  {/* REMOVE */}

                  <button
                    type="button"
                    className="remove-notification-button"
                    onClick={(event) => {
                      event.stopPropagation();

                      removeNotification(
                        notification.id
                      );
                    }}
                    title="Remove notification"
                  >
                    <X size={14} />
                  </button>

                </div>

              )
            )
          ) : (

            <div className="no-notifications">

              <Bell size={30} strokeWidth={1.4} />

              <h4>
                No notifications
              </h4>

              <p>
                You're all caught up.
              </p>

            </div>

          )}

        </div>

      </aside>
    </>
  );
}