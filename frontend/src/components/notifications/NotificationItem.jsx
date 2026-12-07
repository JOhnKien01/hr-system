import { useEffect, useRef, useState } from "react";

import {
  Archive,
  ArchiveRestore,
  Check,
  MoreHorizontal,
} from "lucide-react";

import "../../styles/components/NotificationItem.css";
import { getNotificationIcon, formatNotificationDate, getNotificationAccent } from "../../utils/notificationIcons";

// =========================================================
// NOTIFICATION ITEM (shared row)
//
// One notification as rendered in the navbar dropdown and the
// Notification Center page: category icon, title, description,
// quick links to affected employees, relative + absolute
// timestamps, unread distinction, and a three-dot action menu
// that shows only the actions valid for the row's current
// state (read/unread × archived/active).
//
// Every row's actions target the CURRENT user's per-recipient
// state on the backend — archiving here never affects other
// recipients and never deletes the shared record.
// =========================================================

function ActionMenu({ notification, actions, pending }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const id = notification.id || notification.notification_id;
  const isPending = pending.has(id);
  const archived = Boolean(notification.archived);

  // State-dependent actions only — no permanent delete in the lifecycle.
  // Archive↔Restore depends on the row, and only the read toggle matching the
  // current state is enabled (the other stays visible but disabled).
  const items = archived
    ? [
        { key: "restore", label: "Restore", icon: ArchiveRestore, run: actions.onRestore },
        { key: "read", label: "Mark as read", icon: Check, run: actions.onMarkRead, disabled: notification.read },
        { key: "unread", label: "Mark as unread", icon: Check, run: actions.onMarkUnread, disabled: !notification.read },
      ]
    : [
        { key: "read", label: "Mark as read", icon: Check, run: actions.onMarkRead, disabled: notification.read },
        { key: "unread", label: "Mark as unread", icon: Check, run: actions.onMarkUnread, disabled: !notification.read },
        { key: "archive", label: "Archive", icon: Archive, run: actions.onArchive },
      ];

  return (
    <div className={`notification-menu${archived ? " notification-menu-archived" : ""}`} ref={menuRef}>
      <button
        type="button"
        className="notification-menu-button"
        title="Actions"
        aria-label={`Actions for: ${notification.title}`}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={isPending}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((previous) => !previous);
        }}
      >
        <MoreHorizontal size={16} />
      </button>

      {open && (
        <div className="notification-menu-list" role="menu" onClick={(event) => event.stopPropagation()}>
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={isPending || item.disabled}
              className={`notification-menu-item${item.key === "archive" ? " notification-menu-item-archive" : ""}`}
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                item.run(id);
              }}
            >
              <item.icon size={15} />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function NotificationItem({ notification, actions, pending, onOpen, compact = false }) {
  const id = notification.id || notification.notification_id;
  const isPending = pending.has(id);
  const unread = !notification.read;
  const archived = Boolean(notification.archived);

  const open = () => onOpen(notification);

  // The person's name embedded in the description becomes the navigation
  // trigger (instead of a separate clickable title or the whole row). When the
  // name is not present in the text, the description stays plain text.
  const description = notification.description || notification.message;
  const person = Array.isArray(notification.personnel) && notification.personnel.length > 0
    ? notification.personnel[0]
    : null;
  const personName = person?.full_name;
  const nameIndex = personName && description ? description.indexOf(personName) : -1;
  const hasNameLink = nameIndex >= 0;

  let descriptionNode;
  if (!description) {
    descriptionNode = null;
  } else if (hasNameLink) {
    const before = description.slice(0, nameIndex);
    const after = description.slice(nameIndex + personName.length);
    descriptionNode = (
      <p>
        {before}
        <button
          type="button"
          className="notification-name-link"
          onClick={(event) => {
            event.stopPropagation();
            open();
          }}
        >
          {personName}
        </button>
        {after}
      </p>
    );
  } else {
    descriptionNode = <p>{description}</p>;
  }

  // Only the compact (dropdown) preview navigates from the whole row; the full
  // Notification Center navigates only from the in-sentence name, so the action
  // menu and other controls are not mistaken for navigation.
  const rowClickable = compact;
  const accent = getNotificationAccent(notification.type);

  return (
    <div
      style={{ "--notification-accent": accent }}
      role={rowClickable ? "button" : undefined}
      tabIndex={rowClickable ? 0 : undefined}
      className={[
        "notification-item",
        unread ? "notification-unread" : "",
        isPending ? "notification-item-pending" : "",
        compact ? "notification-item-compact" : "",
        rowClickable ? "notification-item-row-clickable" : "",
      ].filter(Boolean).join(" ")}
      onClick={rowClickable ? open : undefined}
      onKeyDown={
        rowClickable
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                open();
              }
            }
          : undefined
      }
    >
      {unread && <span className="notification-unread-dot" />}

      <div className="notification-icon">
        {getNotificationIcon(notification.type || notification.category, notification.icon)}
      </div>

      <div className="notification-content">
        <div className="notification-item-header">
          <h4>{notification.title}</h4>
          {unread && <span className="unread-label">Unread</span>}
          {archived && <span className="archived-label">Archived</span>}
        </div>

        {descriptionNode}

        <div className="notification-meta">
          <span className="notification-time">{notification.time}</span>
          {notification.created_at && (
            <span className="notification-time notification-time-absolute">
              {formatNotificationDate(notification.created_at)}
            </span>
          )}
        </div>
      </div>

      <ActionMenu notification={notification} actions={actions} pending={pending} />
    </div>
  );
}
