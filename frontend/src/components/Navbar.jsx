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
  Archive,
  Cake,
  FileClock,
  UserRound,
  Settings,
  CheckCircle,
  AlertTriangle,
  XCircle,
  ChevronRight,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import AutoRefreshIndicator from "./AutoRefreshIndicator";
import { getDashboardStats } from "../api/employeeApi";
import { logout } from "../api/authApi";
import { useAccountDisplay } from "../context/account";
import { getNotifications, getUnreadNotificationCount, markNotificationAsRead, markAllNotificationsAsRead } from "../api/notificationApi";

import "../styles/components/Navbar.css";
import { useTheme } from "../context/ThemeContext.jsx";

const BIRTHDAY_NOTIFICATION_STATE_KEY = "hrms-birthday-notification-state";
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatTimeAgo(date) {
  if (!date) return '';
  const now = new Date();
  const past = new Date(date);
  const diffMs = now - past;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  
  return past.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: past.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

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
  const [backendNotifications, setBackendNotifications] = useState([]);
  const [unreadBackendCount, setUnreadBackendCount] = useState(0);
  const [activeTab, setActiveTab] = useState('all'); // all, unread, read
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState(null);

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

  const loadBackendNotifications = useCallback(async () => {
    try {
      setNotificationsLoading(true);
      setNotificationsError(null);
      const [notifRes, countRes] = await Promise.all([
        getNotifications({ limit: 100 }),
        getUnreadNotificationCount(),
      ]);
      if (notifRes?.notifications) {
        setBackendNotifications(notifRes.notifications);
      }
      if (countRes?.count !== undefined) {
        setUnreadBackendCount(countRes.count);
      } else if (countRes?.unreadCount !== undefined) {
        setUnreadBackendCount(countRes.unreadCount);
      }
    } catch (error) {
      console.error("Failed to load backend notifications:", error);
      setNotificationsError(error);
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => loadBirthdayAlerts(() => cancelled);
    const loadWhenVisible = () => {
      if (document.visibilityState === "visible") load();
    };

    load();
    loadBackendNotifications();
    const refreshTimer = window.setInterval(load, 60 * 60 * 1000);
    const notifRefreshTimer = window.setInterval(loadBackendNotifications, 5 * 60 * 1000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", loadWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.clearInterval(notifRefreshTimer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [loadBirthdayAlerts, loadBackendNotifications]);

  const getNotificationIcon = (type, icon) => {
    if (icon === 'Archive' || type === 'archive' || type === 'retirement') return <Archive size={18} />;
    if (icon === 'Cake' || type === 'birthday') return <Cake size={18} />;
    if (icon === 'FileClock' || type === 'contract_expiration') return <FileClock size={18} />;
    if (icon === 'UserRound' || type === 'personnel_update') return <UserRound size={18} />;
    if (icon === 'Settings' || type === 'system_maintenance') return <Settings size={18} />;
    if (icon === 'CheckCircle' || type === 'success') return <CheckCircle size={18} />;
    if (icon === 'AlertTriangle' || type === 'warning') return <AlertTriangle size={18} />;
    if (icon === 'XCircle' || type === 'error') return <XCircle size={18} />;
    return <Bell size={18} />;
  };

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
        description: `${birthday.name}'s birthday is ${birthdayDate} (${birthday.date}).`,
        time: timeLabel,
        type: "birthday",
        read: Boolean(status.read),
        dismissed: Boolean(status.dismissed),
        icon: <Cake size={18} />,
        source: 'birthday',
      };
    })
    .filter((notification) => !notification.dismissed);

  const formattedBackendNotifications = backendNotifications.map((notif) => ({
    id: notif.id || notif.notification_id,
    title: notif.title,
    message: notif.message || notif.description,
    description: notif.description || notif.message,
    time: notif.time || formatTimeAgo(notif.created_at),
    type: notif.type || notif.category,
    read: notif.read || notif.is_read,
    icon: getNotificationIcon(notif.type || notif.category, notif.icon),
    source: 'backend',
    related_personnel_id: notif.related_personnel_id,
    related_record_id: notif.related_record_id,
    related_record_type: notif.related_record_type,
    action_url: notif.action_url,
  }));

  const visibleNotifications = [
    ...formattedBackendNotifications,
    ...notifications,
    ...liveBirthdayNotifications,
  ];

  const filteredNotifications = activeTab === 'unread' 
    ? visibleNotifications.filter(n => !n.read)
    : activeTab === 'read'
    ? visibleNotifications.filter(n => n.read)
    : visibleNotifications;

  const unreadCount = visibleNotifications.filter(
    (notification) => !notification.read
  ).length;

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

  const markAsRead = async (id) => {
    const isBirthdayNotification = liveBirthdayNotifications.some(
      (notification) => notification.id === id,
    );
    const isBackendNotification = backendNotifications.some(
      (notification) => (notification.id || notification.notification_id) == id,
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

    setBackendNotifications(
      (previousNotifications) =>
        previousNotifications.map((notification) =>
          (notification.id || notification.notification_id) == id
            ? {
                ...notification,
                read: true,
                is_read: true,
              }
            : notification
        )
    );

    if (isBirthdayNotification) {
      updateBirthdayNotificationState(id, { read: true });
    }

    if (isBackendNotification) {
      try {
        await markNotificationAsRead(id);
        setUnreadBackendCount((prev) => Math.max(0, prev - 1));
      } catch (error) {
        console.error("Failed to mark notification as read:", error);
      }
    }
  };

  // =========================================================
  // MARK ALL AS READ
  // =========================================================

  const markAllAsRead = async () => {
    setNotifications(
      (previousNotifications) =>
        previousNotifications.map((notification) => ({
          ...notification,
          read: true,
        }))
    );

    setBackendNotifications(
      (previousNotifications) =>
        previousNotifications.map((notification) => ({
          ...notification,
          read: true,
          is_read: true,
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

    try {
      await markAllNotificationsAsRead();
      setUnreadBackendCount(0);
    } catch (error) {
      console.error("Failed to mark all notifications as read:", error);
    }
  };

  // =========================================================
  // HANDLE NOTIFICATION CLICK
  // =========================================================

  const handleNotificationClick = (notification) => {
    markAsRead(notification.id);
    
    // Navigate based on notification type
    try {
      if (notification.type === 'birthday' || notification.source === 'birthday') {
        // Stay on current page or could navigate to dashboard
        setIsNotificationOpen(false);
        return;
      }
      if (notification.type === 'archive' || notification.type === 'retirement') {
        setIsNotificationOpen(false);
        navigate('/employees/state/archived');
        return;
      }
      if (notification.type === 'contract_expiration') {
        setIsNotificationOpen(false);
        navigate('/employees/contract');
        return;
      }
      if (notification.related_personnel_id) {
        setIsNotificationOpen(false);
        navigate(`/employees/${notification.related_personnel_id}`);
        return;
      }
    } catch (e) {
      console.error('Navigation failed:', e);
    }
    setIsNotificationOpen(false);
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

    setBackendNotifications(
      (previousNotifications) =>
        previousNotifications.filter(
          (notification) =>
            (notification.id || notification.notification_id) != id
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

        <div className="notification-actions">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="mark-all-button"
            >
              <Check size={15} />
              Mark all as read
            </button>
          )}
        </div>

        {/* =================================================
            TABS
        ================================================= */}

        <div className="notification-tabs">
          <button
            type="button"
            className={`notification-tab ${activeTab === 'all' ? 'notification-tab-active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            All
          </button>
          <button
            type="button"
            className={`notification-tab ${activeTab === 'unread' ? 'notification-tab-active' : ''}`}
            onClick={() => setActiveTab('unread')}
          >
            Unread
          </button>
          <button
            type="button"
            className={`notification-tab ${activeTab === 'read' ? 'notification-tab-active' : ''}`}
            onClick={() => setActiveTab('read')}
          >
            Read
          </button>
        </div>

        {/* =================================================
            NOTIFICATION LIST
        ================================================= */}

        <div className="notification-list">

          {birthdayNotificationError && (
            <div className="notification-load-error" role="alert">
              Couldn't load upcoming birthday notifications:{" "}
              {birthdayNotificationError.message}
              <button type="button" onClick={() => { loadBirthdayAlerts(); loadBackendNotifications(); }}>
                Retry
              </button>
            </div>
          )}
          {notificationsError && (
            <div className="notification-load-error" role="alert">
              Couldn't load notifications:{" "}
              {notificationsError.message}
              <button type="button" onClick={() => loadBackendNotifications()}>
                Retry
              </button>
            </div>
          )}

          {filteredNotifications.length > 0 ? (
            filteredNotifications.map(
              (notification) => (

                <div
                  key={notification.id}
                  className={`notification-item ${
                    !notification.read
                      ? "notification-unread"
                      : ""
                  }`}
                  onClick={() => handleNotificationClick(notification)}
                >

                  {!notification.read && (
                    <span className="notification-unread-dot" />
                  )}

                  <div className="notification-icon">
                    {notification.icon || getNotificationIcon(notification.type, notification.icon)}
                  </div>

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
                      {notification.description || notification.message}
                    </p>

                    <div className="notification-meta">
                      <span className="notification-time">
                        {notification.time}
                      </span>
                      <ChevronRight size={14} className="notification-chevron" />
                    </div>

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
                {activeTab === 'unread' ? 'No unread notifications' : activeTab === 'read' ? 'No read notifications' : 'No notifications'}
              </h4>

              <p>
                {activeTab === 'all' ? "You're all caught up." : "Nothing to see here."}
              </p>

            </div>

          )}

        </div>

      </aside>
    </>
  );
}