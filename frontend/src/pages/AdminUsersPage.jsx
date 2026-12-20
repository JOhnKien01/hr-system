import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Helmet } from "react-helmet-async";
import { KeyRound, MoreVertical, Search, Shield, Trash2, UserCheck, UserX, Users } from "lucide-react";

import { getMe } from "../api/authApi";
import { deleteAdminUser, getAdminUsers, updateAdminUserStatus } from "../api/adminApi";
import SelectDropdown from "../components/ui/SelectDropdown";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SecurityPasscodeConfirmDialog from "../components/auth/SecurityPasscodeConfirmDialog";
import { showError, showSuccess } from "../utils/toast";
import UserPermissionsDrawer from "../components/UserPermissionsDrawer";
import "../styles/pages/AdminUsers.css";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function displayNameOf(user) {
  return user.name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

function parseProviders(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const SORT_OPTIONS = [
  { value: "created_desc", label: "Newest first" },
  { value: "created_asc", label: "Oldest first" },
  { value: "name_asc", label: "Name A-Z" },
  { value: "name_desc", label: "Name Z-A" },
  { value: "email_asc", label: "Email A-Z" },
  { value: "role", label: "Role" },
  { value: "status", label: "Status" },
];

export default function AdminUsersPage() {
  const [me, setMe] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("created_desc");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [permissionTarget, setPermissionTarget] = useState(null);
  const [menuUser, setMenuUser] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meData, usersData] = await Promise.all([getMe(), getAdminUsers()]);
      setMe(meData);
      setUsers(Array.isArray(usersData?.users) ? usersData.users : []);
    } catch (err) {
      setError(err.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = (e) => {
      if (
        !e.target.closest(".admin-kebab-wrap") &&
        !e.target.closest(".admin-kebab-menu")
      ) {
        setMenuUser(null);
        setMenuPos(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleDelete = async (passcode) => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteAdminUser(deleteTarget.id, passcode);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      showSuccess(`Deleted ${deleteTarget.email}.`, { key: "admin-delete-user" });
      setDeleteTarget(null);
    } catch (err) {
      showError(err.message || "Failed to delete user.", { key: "admin-delete-user" });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (passcode) => {
    if (!statusTarget) return;
    setBusy(true);
    setBusyId(statusTarget.user.id);
    try {
      await updateAdminUserStatus(statusTarget.user.id, statusTarget.nextStatus, passcode);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === statusTarget.user.id ? { ...u, status: statusTarget.nextStatus } : u
        )
      );
      showSuccess(
        statusTarget.approve
          ? `${statusTarget.user.email} approved. The user can sign in now.`
          : `${statusTarget.user.email} is now ${statusTarget.nextStatus}.`,
        { key: "admin-status-user" }
      );
      setStatusTarget(null);
    } catch (err) {
      showError(err.message || "Failed to update user status.", { key: "admin-status-user" });
    } finally {
      setBusy(false);
      setBusyId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result = users.filter((user) => {
      const displayName = displayNameOf(user).toLowerCase();
      const email = String(user.email || "").toLowerCase();
      const role = String(user.role || "user").toLowerCase();
      const status = String(user.status || "active").toLowerCase();
      const providers = parseProviders(user.linked_providers)
        .map((p) => String(p.provider || "").toLowerCase())
        .join(" ");

      if (roleFilter !== "all" && role !== roleFilter) return false;
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (!needle) return true;
      return (
        displayName.includes(needle) ||
        email.includes(needle) ||
        role.includes(needle) ||
        status.includes(needle) ||
        providers.includes(needle)
      );
    });

    const sorted = [...result].sort((a, b) => {
      const nameA = displayNameOf(a).toLowerCase();
      const nameB = displayNameOf(b).toLowerCase();
      const emailA = String(a.email || "").toLowerCase();
      const emailB = String(b.email || "").toLowerCase();
      const roleA = String(a.role || "user").toLowerCase();
      const roleB = String(b.role || "user").toLowerCase();
      const statusA = String(a.status || "active").toLowerCase();
      const statusB = String(b.status || "active").toLowerCase();
      const createdA = new Date(a.created_at || 0).getTime();
      const createdB = new Date(b.created_at || 0).getTime();

      switch (sort) {
        case "created_asc":
          return createdA - createdB;
        case "name_asc":
          return nameA.localeCompare(nameB);
        case "name_desc":
          return nameB.localeCompare(nameA);
        case "email_asc":
          return emailA.localeCompare(emailB);
        case "role":
          return roleA.localeCompare(roleB);
        case "status":
          return statusA.localeCompare(statusB);
        case "created_desc":
        default:
          return createdB - createdA;
      }
    });

    return sorted;
  }, [users, query, roleFilter, statusFilter, sort]);

  const hasFilters = query.trim() || roleFilter !== "all" || statusFilter !== "all";

  const adminCount = users.filter((u) => String(u.role || "").toLowerCase() === "admin").length;
  const activeCount = users.filter((u) => String(u.status || "active").toLowerCase() === "active").length;
  const inactiveCount = users.filter((u) => String(u.status || "").toLowerCase() === "inactive").length;

  return (
    <>
      <Helmet>
        <title>User Account Management | HRIS</title>
      </Helmet>

      <div className="admin-page">
        <header className="admin-header">
          <div>
            <h1 className="admin-title">User Account Management</h1>
          </div>
        </header>

        {selectedUser ? (
          <main className="admin-main">
            <div className="admin-permissions-page">
              <div className="admin-permissions-page-header">
                <button type="button" className="admin-refresh-btn" onClick={() => setSelectedUser(null)}>
                  ← Back to Users
                </button>
              </div>
              <UserPermissionsDrawer open user={selectedUser} onClose={() => setSelectedUser(null)} onSaved={() => {}} pageMode />
            </div>
          </main>
        ) : (
          <main className="admin-main">
          <section className="admin-card">
            <div className="admin-stats-grid" aria-label="User account summary">
              <div className="admin-stat-card">
                <div className="admin-stat-icon admin-stat-icon-total"><Users size={18} /></div>
                <div>
                  <div className="admin-stat-label">Total Users</div>
                  <div className="admin-stat-value">{users.length}</div>
                </div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-icon admin-stat-icon-active"><UserCheck size={18} /></div>
                <div>
                  <div className="admin-stat-label">Active</div>
                  <div className="admin-stat-value">{activeCount}</div>
                </div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-icon admin-stat-icon-inactive"><UserX size={18} /></div>
                <div>
                  <div className="admin-stat-label">Inactive</div>
                  <div className="admin-stat-value">{inactiveCount}</div>
                </div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-icon admin-stat-icon-admin"><Shield size={18} /></div>
                <div>
                  <div className="admin-stat-label">Administrators</div>
                  <div className="admin-stat-value">{adminCount}</div>
                </div>
              </div>
            </div>

            <div className="admin-filters">
              <label className="admin-filter-field admin-filter-search">
                <span className="admin-filter-label">Search</span>
                <span className="admin-search-wrap">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Name, email, role, status, provider"
                    aria-label="Search users"
                  />
                </span>
              </label>

              <div className="admin-filter-field">
                <SelectDropdown
                  id="admin-role-filter"
                  label="Role"
                  value={roleFilter}
                  options={[
                    { value: "all", label: "All roles" },
                    { value: "admin", label: "Admin" },
                    { value: "user", label: "User" },
                  ]}
                  onChange={setRoleFilter}
                  fixedPanel
                />
              </div>

              <div className="admin-filter-field">
                <SelectDropdown
                  id="admin-status-filter"
                  label="Status"
                  value={statusFilter}
                  options={[
                    { value: "all", label: "All statuses" },
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                    { value: "pending_approval", label: "Pending approval" },
                    { value: "pending_verification", label: "Pending verification" },
                  ]}
                  onChange={setStatusFilter}
                  fixedPanel
                />
              </div>

              <div className="admin-filter-field">
                <SelectDropdown
                  id="admin-sort-filter"
                  label="Sort"
                  value={sort}
                  options={SORT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                  onChange={setSort}
                  fixedPanel
                />
              </div>
            </div>

            {error ? <div className="admin-error" role="alert">{error}</div> : null}

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Linked Accounts</th>
                    <th>Last Login</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="admin-empty">
                        {users.length === 0 ? "No users found." : "No users match the current filters."}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const isSelf = Number(user.id) === Number(me?.id);
                      const displayName = displayNameOf(user);
                      const providers = parseProviders(user.linked_providers);
                      const status = user.status || "active";
                      const isActive = status === "active";
                      const isBusy = busyId === user.id;
                      const initials = (displayName && displayName !== "—" ? displayName : user.email || "?")
                        .split(/\s+/)
                        .map((part) => part[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase();

                      return (
                        <tr
                          key={user.id}
                          className={`admin-user-row${isSelf ? " admin-user-row--self" : ""}`}
                          style={{ cursor: isSelf ? "default" : "pointer" }}
                          title={isSelf ? "You cannot edit your own permissions." : "Open roles & permissions"}
                          onClick={() => {
                            if (isSelf) return;
                            setSelectedUser(user);
                          }}
                        >
                          <td>
                            <div className="admin-user-cell">
                              <div className="admin-avatar">{initials}</div>
                              <div>
                                <div className="admin-name">{displayName}</div>
                                <div className="admin-email">{user.email}</div>
                                {isSelf ? <div className="admin-self">Current account</div> : null}
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`admin-pill admin-pill-${user.role === "admin" ? "admin" : "user"}`}>
                              {user.role || "user"}
                            </span>
                          </td>
                          <td>
                            <span className={`admin-pill admin-pill-status-${status}`}>
                              {status === "pending_approval" ? "pending approval" : status}
                            </span>
                          </td>
                          <td>
                            <div className="admin-linked">
                              {user.has_password ? (
                                <span className="admin-pill admin-pill-user">Password</span>
                              ) : (
                                <span className="admin-pill admin-pill-nopw">No password</span>
                              )}
                              {providers.map((p, i) => (
                                <span
                                  key={`${p.provider}-${i}`}
                                  className="admin-pill admin-pill-admin"
                                  title={p.provider_email || p.provider}
                                >
                                  {p.provider === "google" ? "Google" : p.provider}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>{formatDate(user.last_login_at)}</td>
                          <td>{formatDate(user.created_at)}</td>
                          <td>
                            <div className="admin-kebab-wrap">
                              <button
                                type="button"
                                className="admin-kebab-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (menuUser?.id === user.id) {
                                    setMenuUser(null);
                                    setMenuPos(null);
                                    return;
                                  }
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setMenuUser(user);
                                  setMenuPos({
                                    top: rect.bottom + 4,
                                    right: window.innerWidth - rect.right,
                                  });
                                }}
                                aria-label="Actions"
                              >
                                <MoreVertical size={16} />
                              </button>
                              {null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
        )}
      </div>

      <SecurityPasscodeConfirmDialog
        open={Boolean(deleteTarget)}
        count={1}
        itemLabel="user account"
        itemLabelPlural="user accounts"
        title="Delete user account?"
        bodyText="This will permanently remove the user account and its associated sessions. This action cannot be undone."
        names={deleteTarget ? [`${deleteTarget.email} (${deleteTarget.role || "user"})`] : []}
        namesLabel="Account"
        confirmLabel="Delete User"
        busyLabel="Deleting…"
        busy={busy}
        danger
        onConfirm={handleDelete}
        onCancel={() => !busy && setDeleteTarget(null)}
      />

      <SecurityPasscodeConfirmDialog
        open={Boolean(statusTarget)}
        count={0}
        hideCount
        hideWarning
        title={
          statusTarget?.approve
            ? "Approve account?"
            : statusTarget?.nextStatus === "inactive" ? "Deactivate account?" : "Activate account?"
        }
        bodyText={
          statusTarget?.approve
            ? "This account verified its email and is waiting for approval. Approving it allows the user to sign in."
            : statusTarget?.nextStatus === "inactive"
              ? "This will prevent the user from signing in and revoke their active sessions."
              : "This will allow the user to sign in again."
        }
        names={statusTarget ? [`${statusTarget.user.email} (${statusTarget.user.role || "user"})`] : []}
        namesLabel="Account"
        confirmLabel={
          statusTarget?.approve
            ? "Approve"
            : statusTarget?.nextStatus === "inactive" ? "Deactivate" : "Activate"
        }
        busyLabel="Working…"
        busy={busy}
        danger={statusTarget?.nextStatus === "inactive"}
        onConfirm={handleStatusChange}
        onCancel={() => !busy && setStatusTarget(null)}
      />

      {menuUser && menuPos
        ? createPortal(
            <div
              className="admin-kebab-menu"
              style={{ position: "fixed", top: menuPos.top, right: menuPos.right, zIndex: 2000 }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {String(menuUser.status || "active").toLowerCase() === "pending_approval" ? (
                <button
                  type="button"
                  className="admin-kebab-activate"
                  disabled={busyId === menuUser.id || loading}
                  onClick={() => {
                    setMenuUser(null);
                    setMenuPos(null);
                    setStatusTarget({ user: menuUser, nextStatus: "active", approve: true });
                  }}
                >
                  <span className="admin-kebab-icon"><UserCheck size={14} /></span>
                  <span>Approve</span>
                </button>
              ) : (
              <button
                type="button"
                className={
                  String(menuUser.status || "active").toLowerCase() === "active"
                    ? "admin-kebab-deactivate"
                    : "admin-kebab-activate"
                }
                disabled={Number(menuUser.id) === Number(me?.id) || busyId === menuUser.id || loading}
                onClick={() => {
                  const isActive = String(menuUser.status || "active").toLowerCase() === "active";
                  setMenuUser(null);
                  setMenuPos(null);
                  setStatusTarget({
                    user: menuUser,
                    nextStatus: isActive ? "inactive" : "active",
                  });
                }}
              >
                <span className="admin-kebab-icon">
                  {String(menuUser.status || "active").toLowerCase() === "active" ? (
                    <UserX size={14} />
                  ) : (
                    <UserCheck size={14} />
                  )}
                </span>
                <span>
                  {String(menuUser.status || "active").toLowerCase() === "active"
                    ? "Deactivate"
                    : "Activate"}
                </span>
              </button>
              )}
              <button
                type="button"
                disabled={Number(menuUser.id) === Number(me?.id) || busyId === menuUser.id || loading}
                className="admin-kebab-danger"
                onClick={() => {
                  setMenuUser(null);
                  setMenuPos(null);
                  setDeleteTarget(menuUser);
                }}
              >
                <span className="admin-kebab-icon"><Trash2 size={14} /></span>
                <span>Delete</span>
              </button>
            </div>,
            document.body,
          )
        : null}

    </>
  );
}