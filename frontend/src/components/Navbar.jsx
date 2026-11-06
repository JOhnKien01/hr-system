import { useState, useRef, useEffect, useCallback } from "react";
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
  Archive,
  Cake,
  FileClock,
  Lock,
  UserRound,
  Settings,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import AutoRefreshIndicator from "./AutoRefreshIndicator";
import { logout } from "../api/authApi";
import { useAccountDisplay } from "../context/account";
import { getNotifications, getUnreadNotificationCount, markNotificationAsRead, markAllNotificationsAsRead, deleteNotification } from "../api/notificationApi";
import { showDelete, showError } from "../utils/toast";

import "../styles/components/Navbar.css";
import { useTheme } from "../context/ThemeContext.jsx";
import { useSecurityPasscode } from "../context/SecurityPasscodeContext";

const BIRTHDAY_NOTIFICATION_STATE_KEY = "hrms-birthday-notification-state";
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatNotificationDate(date) {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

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
  const [confirmDeleteNotificationId, setConfirmDeleteNotificationId] = useState(null);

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
    loadBackendNotifications();
    const notifRefreshTimer = window.setInterval(loadBackendNotifications, 5 * 60 * 1000);
    window.addEventListener("focus", loadBackendNotifications);
    const loadWhenVisible = () => {
      if (document.visibilityState === "visible") loadBackendNotifications();
    };
    document.addEventListener("visibilitychange", loadWhenVisible);

    return () => {
      window.clearInterval(notifRefreshTimer);
      window.removeEventListener("focus", loadBackendNotifications);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [loadBackendNotifications]);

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

  const liveBirthdayNotifications = [];

  const formattedBackendNotifications = backendNotifications.map((notif) => ({
    id: notif.id || notif.notification_id,
    title: notif.title,
    message: notif.message || notif.description,
    description: notif.description || notif.message,
    time: notif.time || formatTimeAgo(notif.created_at),
    createdAt: notif.created_at || null,
    type: notif.type || notif.category,
    read: notif.read || notif.is_read,
    is_read: notif.is_read,
    icon: getNotificationIcon(notif.type || notif.category, notif.icon),
    source: 'backend',
    related_personnel_id: notif.related_personnel_id,
    related_record_id: notif.related_record_id,
    related_record_type: notif.related_record_type,
    action_url: notif.action_url,
    personnel: notif.personnel || notif.data?.personnel || null,
    personnelCount: notif.personnelCount || notif.data?.count || null,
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

    try {
      await markAllNotificationsAsRead();
      setUnreadBackendCount(0);
    } catch (error) {
      console.error("Failed to mark all notifications as read:", error);
    }
  };

  // =========================================================
  // DELETE NOTIFICATION (with inline two-step confirmation)
  // =========================================================

  const requestDeleteNotification = (id) => {
    setConfirmDeleteNotificationId(id);
  };

  const deleteNotificationById = async (notificationId) => {
    setConfirmDeleteNotificationId(null);

    setNotifications(
      (previousNotifications) =>
        previousNotifications.filter(
          (notification) => notification.id !== notificationId
        )
    );

    setBackendNotifications(
      (previousNotifications) =>
        previousNotifications.filter(
          (notification) =>
            (notification.id || notification.notification_id) != notificationId
        )
    );

    const removed = backendNotifications.find(
      (notification) => (notification.id || notification.notification_id) === notificationId
    );
    if (removed && removed.is_read !== 1) {
      setUnreadBackendCount((previous) => Math.max(0, previous - 1));
    }

    try {
      await deleteNotification(notificationId);
      showDelete("Notification deleted");
    } catch (error) {
      console.error("Failed to delete notification:", error);
      showError("Failed to delete notification");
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
        if (notification.related_personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.related_personnel_id}`, { state: { tab: notification.type === 'suspension_ended' ? 'suspension' : 'personal' } });
          return;
        }
        if (notification.personnel && Array.isArray(notification.personnel) && notification.personnel.length === 1 && notification.personnel[0]?.personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.personnel[0].personnel_id}`, { state: { tab: notification.type === 'suspension_ended' ? 'suspension' : 'personal' } });
          return;
        }
        setIsNotificationOpen(false);
        return;
      }
      if (notification.type === 'optional_retirement') {
        if (notification.personnel && Array.isArray(notification.personnel) && notification.personnel.length === 1 && notification.personnel[0]?.personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.personnel[0].personnel_id}`);
          return;
        }
        setIsNotificationOpen(false);
        navigate('/employees', { state: { filter: 'optional_retirement' } });
        return;
      }
      if (notification.type === 'retirement' || notification.type === 'archive') {
        if (notification.related_personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.related_personnel_id}`, { state: { tab: 'personal' } });
          return;
        }
        if (notification.personnel && Array.isArray(notification.personnel) && notification.personnel[0]?.personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.personnel[0].personnel_id}`, { state: { tab: 'personal' } });
          return;
        }
        setIsNotificationOpen(false);
        navigate('/employees/state/archived');
        return;
      }
      if (notification.type === 'contract_expiration' || notification.type === 'contract_ended') {
        setIsNotificationOpen(false);
        navigate('/contract-of-service');
        return;
      }
      if (notification.type === 'suspension_ended') {
        if (notification.related_personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.related_personnel_id}`, { state: { tab: 'suspension' } });
          return;
        }
        if (notification.personnel && Array.isArray(notification.personnel) && notification.personnel[0]?.personnel_id) {
          setIsNotificationOpen(false);
          navigate(`/employee/${notification.personnel[0].personnel_id}`, { state: { tab: 'suspension' } });
          return;
        }
        setIsNotificationOpen(false);
        navigate('/employees');
        return;
      }
      if (notification.related_personnel_id) {
        setIsNotificationOpen(false);
        navigate(`/employee/${notification.related_personnel_id}`, { state: { tab: 'personal' } });
        return;
      }
    } catch (e) {
      console.error('Navigation failed:', e);
    }
    setIsNotificationOpen(false);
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
                  role="button"
                  tabIndex={0}
                  className={`notification-item ${
                    !notification.read
                      ? "notification-unread"
                      : ""
                  }`}
                  onClick={() => handleNotificationClick(notification)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleNotificationClick(notification);
                    }
                  }}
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

                    {(notification.type === 'optional_retirement' || notification.type === 'birthday' || notification.type === 'retirement' || notification.type === 'archive' || notification.type === 'suspension_ended' || notification.type === 'contract_ended' || notification.type === 'contract_expiration') && notification.personnel && Array.isArray(notification.personnel) && notification.personnel.length > 0 && (
                      <div className="notification-personnel-list" style={{ marginBottom: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {notification.personnel.slice(0, 3).map((person, idx) => (
                          <button
                            key={person.personnel_id || idx}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsRead(notification.id);
                              setIsNotificationOpen(false);
                              if (person.personnel_id) {
                                const tab = notification.type === 'suspension_ended' ? 'suspension' : 'personal';
                                navigate(`/employee/${person.personnel_id}`, { state: { tab } });
                              }
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: '2px 0',
                              textAlign: 'left',
                              color: 'var(--primary-color)',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              textDecoration: 'none'
                            }}
                          >
                            {person.full_name}
                          </button>
                        ))}
                        {notification.personnel.length > 3 && (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            +{notification.personnel.length - 3} more
                          </span>
                        )}
                      </div>
                    )}

                    <div className="notification-meta">
                      <span className="notification-time">
                        {notification.time}
                      </span>
                      {notification.createdAt && (
                        <span className="notification-time notification-time-absolute">
                          {formatNotificationDate(notification.createdAt)}
                        </span>
                      )}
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

                  {/* DELETE (two-step confirmation) */}

                  <button
                    type="button"
                    className={`notification-action-button notification-delete-button ${
                      confirmDeleteNotificationId === notification.id
                        ? "notification-delete-confirm"
                        : ""
                    }`}
                    onClick={(event) => {
                      event.stopPropagation();

                      if (confirmDeleteNotificationId === notification.id) {
                        deleteNotificationById(
                          notification.id
                        );
                      } else {
                        requestDeleteNotification(
                          notification.id
                        );
                      }
                    }}
                    title={
                      confirmDeleteNotificationId === notification.id
                        ? "Click again to confirm permanent delete"
                        : "Delete notification"
                    }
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
                {activeTab === 'unread'
                  ? 'No unread notifications'
                  : activeTab === 'read'
                  ? 'No read notifications'
                  : 'No notifications'}
              </h4>

              <p>
                {activeTab === 'all'
                  ? "You're all caught up."
                  : 'Nothing to see here.'}
              </p>

            </div>

          )}

        </div>

      </aside>
    </>
  );
}