import { useState } from "react";
import {
  Search,
  Bell,
  X,
  Check,
  Sun,
  Moon,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import menuIcon from "../assets/menu-icon.png";
import menuWhite from "../assets/menu-white.png";

import "../styles/components/Navbar.css";
import {useTheme} from "../context/ThemeContext.jsx";

export default function Navbar({ toggleSidebar }) {

  const { isDarkMode, toggleTheme } = useTheme();

  /*
  =========================================================
  NOTIFICATION STATE
  =========================================================
  */

  const [isNotificationOpen, setIsNotificationOpen] =
    useState(false);

  const [notifications, setNotifications] = useState([

    {
      id: 1,
      title: "New Employee Added",
      message:
        "A new employee record has been added to the system.",
      time: "5 minutes ago",
      type: "employee",
      read: false,
    },

    {
      id: 2,
      title: "Upcoming Birthday",
      message:
        "Maria Cruz has an upcoming birthday on August 5.",
      time: "1 hour ago",
      type: "birthday",
      read: false,
    },

    {
      id: 3,
      title: "Employee Promotion",
      message:
        "Michael Ramos has been promoted to Administrative Officer III.",
      time: "3 hours ago",
      type: "promotion",
      read: false,
    },

    {
      id: 4,
      title: "System Backup",
      message:
        "The latest system backup was completed successfully.",
      time: "Yesterday",
      type: "system",
      read: true,
    },

  ]);


  /*
  =========================================================
  COUNT UNREAD NOTIFICATIONS
  =========================================================
  */

  const unreadCount = notifications.filter(
    (notification) => !notification.read
  ).length;


  /*
  =========================================================
  TOGGLE NOTIFICATION PANEL
  =========================================================
  */

  const toggleNotifications = () => {

    setIsNotificationOpen(
      (previous) => !previous
    );

  };


  /*
  =========================================================
  MARK SINGLE NOTIFICATION AS READ
  =========================================================
  */

  const markAsRead = (id) => {

    setNotifications(
      (previousNotifications) =>
        previousNotifications.map(
          (notification) =>
            notification.id === id
              ? {
                  ...notification,
                  read: true,
                }
              : notification
        )
    );

  };


  /*
  =========================================================
  MARK ALL AS READ
  =========================================================
  */

  const markAllAsRead = () => {

    setNotifications(
      (previousNotifications) =>
        previousNotifications.map(
          (notification) => ({
            ...notification,
            read: true,
          })
        )
    );

  };


  /*
  =========================================================
  DELETE / DISMISS NOTIFICATION
  =========================================================
  */

  const removeNotification = (id) => {

    setNotifications(
      (previousNotifications) =>
        previousNotifications.filter(
          (notification) =>
            notification.id !== id
        )
    );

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

          <button
            className="menu-button"
            onClick={toggleSidebar}
            type="button"
            aria-label="Toggle sidebar"
          >

            <img
              src={isDarkMode ? menuWhite : menuIcon}
              alt="Menu"
              className="menu-icon"
            />

          </button>


          <img
            src={dotrLogo}
            alt="DOTr Logo"
            className="navbar-logo"
          />


          <h2 className="navbar-title">

            DOTr-Human Resource Information System

          </h2>

        </div>


        {/* =================================================
            SEARCH
        ================================================= */}

       {/* <div className="navbar-center">

          <div className="search-box">

            <Search
              size={18}
              className="search-icon"
            />

            <input
              type="text"
              required
              placeholder=" "
            />

            <label>
              Search Employee
            </label>

          </div>

        </div> */}


        {/* =================================================
            RIGHT SIDE
        ================================================= */}

        <div className="navbar-right">


  {/* =================================================
      DARK / LIGHT MODE
  ================================================= */}

  <button
    type="button"
    className={`theme-toggle ${
      isDarkMode
        ? "theme-dark"
        : "theme-light"
    }`}
    onClick={toggleTheme}
    aria-label={
      isDarkMode
        ? "Switch to light mode"
        : "Switch to dark mode"
    }
    title={
      isDarkMode
        ? "Switch to light mode"
        : "Switch to dark mode"
    }
  >

    <span className="theme-toggle-track">

      <span className="theme-toggle-icon">

        {isDarkMode ? (

          <Moon size={16} />

        ) : (

          <Sun size={16} />

        )}

      </span>

    </span>

  </button>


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
      ADMIN
  ================================================= */}

  <span className="admin-text">
    ADMIN
  </span>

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

          {notifications.length > 0 ? (

            notifications.map(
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


                  {/* UNREAD DOT */}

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


                  {/* MARK READ BUTTON */}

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


                  {/* REMOVE BUTTON */}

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

              <Bell size={38} />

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