import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import UserPermissionsDrawer from "../components/UserPermissionsDrawer";
import { getAdminUsers } from "../api/adminApi";

export default function UserPermissionsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await getAdminUsers();
        const found = (data.users || []).find((u) => String(u.id) === String(id));
        if (active) {
          if (!found) setError("User not found.");
          else setUser(found);
        }
      } catch (err) {
        if (active) setError(err.message || "Failed to load user.");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <div className="admin-permissions-page">
      <div className="admin-permissions-page-header">
        <button type="button" className="admin-refresh-btn" onClick={() => navigate("/admin")}>
          ← Back to Users
        </button>
        <h1 className="admin-permissions-page-title">Roles &amp; Permissions</h1>
      </div>
      {error ? <div className="admin-error" role="alert">{error}</div> : null}
      <UserPermissionsDrawer
        open={Boolean(user)}
        user={user}
        onClose={() => navigate("/admin")}
        onSaved={() => {}}
        pageMode
      />
    </div>
  );
}
