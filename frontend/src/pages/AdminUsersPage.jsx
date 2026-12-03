import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { LogOut, Shield, Trash2 } from "lucide-react";

import { getMe, logout } from "../api/authApi";
import { deleteAdminUser, getAdminUsers } from "../api/adminApi";
import ConfirmDialog from "../components/ConfirmDialog";
import { showError, showSuccess } from "../utils/toast";
import "../styles/pages/AdminUsers.css";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [target, setTarget] = useState(null);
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

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const handleDelete = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await deleteAdminUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      showSuccess(`Deleted ${target.email}.`, { key: "admin-delete-user" });
      setTarget(null);
    } catch (err) {
      showError(err.message || "Failed to delete user.", { key: "admin-delete-user" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Administrator | HRIS</title>
      </Helmet>

      <div className="admin-page">
        <header className="admin-header">
          <div className="admin-header-left">
            <div className="admin-badge"><Shield size={18} /></div>
            <div>
              <h1 className="admin-title">Administrator</h1>
              <p className="admin-subtitle">User account management</p>
            </div>
          </div>
          <div className="admin-header-right">
            {me?.email && <span className="admin-actor">{me.email}</span>}
            <button type="button" className="admin-logout-btn" onClick={handleLogout}>
              <LogOut size={16} /> Logout
            </button>
          </div>
        </header>

        <main className="admin-main">
          <section className="admin-card">
            <div className="admin-card-head">
              <div>
                <h2 className="admin-card-title">Users</h2>
                <p className="admin-card-desc">Accounts registered in the system.</p>
              </div>
              <button type="button" className="admin-refresh-btn" onClick={load} disabled={loading}>
                {loading ? "Loading..." : "Refresh"}
              </button>
            </div>

            {error ? <div className="admin-error" role="alert">{error}</div> : null}

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Linked</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && users.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="admin-empty">No users found.</td>
                    </tr>
                  ) : (
                    users.map((user) => {
                      const isSelf = Number(user.id) === Number(me?.id);
                      const displayName = user.name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
                      const providers = Array.isArray(user.linked_providers)
                        ? user.linked_providers
                        : typeof user.linked_providers === "string"
                          ? (() => { try { return JSON.parse(user.linked_providers); } catch { return []; } })()
                          : [];
                      return (
                        <tr key={user.id}>
                          <td>
                            <div className="admin-name">{displayName}</div>
                            {isSelf ? <div className="admin-self">Current account</div> : null}
                          </td>
                          <td>{user.email}</td>
                          <td><span className={`admin-pill admin-pill-${user.role === "admin" ? "admin" : "user"}`}>{user.role || "user"}</span></td>
                          <td><span className={`admin-pill admin-pill-status-${user.status || "active"}`}>{user.status || "active"}</span></td>
                          <td>
                            <div className="admin-linked">
                              {user.has_password ? (
                                <span className="admin-pill admin-pill-user">Password</span>
                              ) : (
                                <span className="admin-pill admin-pill-nopw">No password</span>
                              )}
                              {providers.map((p, i) => (
                                <span key={`${p.provider}-${i}`} className="admin-pill admin-pill-admin" title={p.provider_email || p.provider}>
                                  {p.provider === "google" ? "Google" : p.provider}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>{formatDate(user.created_at)}</td>
                          <td>
                            <button
                              type="button"
                              className="admin-delete-btn"
                              disabled={isSelf}
                              onClick={() => setTarget(user)}
                              title={isSelf ? "You cannot delete your own account" : "Delete user"}
                            >
                              <Trash2 size={15} /> Delete
                            </button>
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
      </div>

      <ConfirmDialog
        open={Boolean(target)}
        title="Delete user account?"
        message="This will permanently remove the user account and its associated sessions. This action cannot be undone."
        subject={target ? `${target.email} (${target.role || "user"})` : ""}
        confirmLabel="Delete User"
        cancelLabel="Cancel"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => !busy && setTarget(null)}
      />
    </>
  );
}