import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, Info, Save, Search, ShieldCheck, User, X } from "lucide-react";
import SelectDropdown from "./ui/SelectDropdown";

import {
  getAdminUserPermissions,
  resetAdminUserPermissions,
  updateAdminUserPermissions,
  updateUserRole,
} from "../api/adminApi";
import ConfirmDialog from "./ui/ConfirmDialog";
import SecurityPasscodeConfirmDialog from "./auth/SecurityPasscodeConfirmDialog";
import { showError, showSuccess } from "../utils/toast";
import "../styles/pages/AdminUsers.css";

const ACTION_LABELS = {
  view: "View",
  create: "Create",
  historyView: "View History",
  historyPurge: "Purge History",
  retirementView: "View Retirement Settings",
  retirementEdit: "Edit Retirement Settings",
  leaveEntitlementsView: "View Leave Entitlements",
  leaveEntitlementsEdit: "Edit Leave Entitlements",
  leaveAccrualsGenerate: "Generate Leave Accruals",
  edit: "Edit",
  delete: "Delete",
  export: "Export",
  archive: "Archive",
  restore: "Restore",
  promote: "Promote",
  stepIncrement: "Apply Step Increment",
  createSuspension: "Apply Suspension",
  updateSuspension: "Edit Suspension",
  removeSuspension: "Remove / Lift Suspension",
  deleteSuspension: "Delete Suspension",
  serviceRecordsView: "View Service Records",
  serviceRecordsAdd: "Add Service Records",
  serviceRecordsEdit: "Edit Service Records",
  serviceRecordsVoid: "Void Service Records",
  serviceRecordsSeparation: "Remove Separation",
  leaveLedgerView: "View Leave Ledger",
  leaveLedgerAdd: "Add Leave Ledger Entry",
  leaveLedgerEdit: "Edit Leave Ledger Entry",
  leaveLedgerDelete: "Delete Leave Ledger Entry",
  suspensionsView: "View Suspension History",
  certificatesView: "View Certificates",
  certificatesCreate: "Generate Certificates",
  certificatesDelete: "Delete Certificates",
  contractDecision: "Renew / Contract Decision",
  contractHistoryView: "View Contract History",
  contractServiceRecordsView: "View Contract Service Records",
  contractServiceRecordsEdit: "Edit Contract Service Records",
  contractServiceRecordsDelete: "Delete Contract Service Records",
  positionHistoryView: "View Position History",
  manualHolderCreate: "Add Manual Holder",
  manualHolderEdit: "Edit Manual Holder",
  manualHolderDelete: "Delete Manual Holder",
};

const DEFAULT_ROLES = {
  user: { label: "User" },
  admin: { label: "Administrator" },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export default function UserPermissionsDrawer({ open, user, onClose, onSaved, pageMode = false }) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [role, setRole] = useState("user");
  const [roles, setRoles] = useState(DEFAULT_ROLES);
  const [modules, setModules] = useState({});
  const [defaults, setDefaults] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [draft, setDraft] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [moduleSearch, setModuleSearch] = useState("");
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [activeTab, setActiveTab] = useState("permissions");
  const [pendingRole, setPendingRole] = useState(null);
  const [confirmRole, setConfirmRole] = useState(false);

  const initials = (user?.name || user?.email || "?")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const data = await getAdminUserPermissions(user.id);
      setRole(data.role || "user");
      setModules(data.modules || {});
      setRoles(data.roles || DEFAULT_ROLES);
      setDefaults(data.defaults || null);
      const perms = data.permissions || {};
      setBaseline(clone(perms));
      setDraft(clone(perms));
      const allExpanded = {};
      Object.keys(data.modules || {}).forEach((key) => {
        allExpanded[key] = false;
      });
      setExpanded(allExpanded);
    } catch (err) {
      setError(err.message || "Failed to load permissions.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (open) load();
    else {
      setDraft(null);
      setBaseline(null);
      setError("");
      setModuleSearch("");
    }
  }, [open, load]);

  const isDirty = useMemo(() => {
    if (!draft || !baseline) return false;
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [draft, baseline]);

  const moduleActions = (module) =>
    Array.isArray(modules[module]?.actions)
      ? modules[module].actions
      : Object.keys(modules[module]?.actions || {});

  const isModuleCustomized = (module) => {
    if (!draft || !defaults) return false;
    return JSON.stringify(draft[module]) !== JSON.stringify(defaults[module]);
  };

  const moduleSummary = (module) => {
    const values = draft?.[module] || {};
    const enabled = Object.entries(values)
      .filter(([, v]) => Boolean(v))
      .map(([k]) => ACTION_LABELS[k] || k);
    if (enabled.length === 0) return "No permissions enabled";
    return `${enabled.join(", ")} enabled`;
  };

  const setAction = (module, action, value) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = clone(prev);
      if (!next[module]) next[module] = {};
      const actions = moduleActions(module);
      const hasViewGate = actions.includes("view");
      next[module][action] = Boolean(value);
      if (hasViewGate && action === "view" && !value) {
        for (const a of actions) {
          if (a !== "view") next[module][a] = false;
        }
      }
      if (hasViewGate && action !== "view" && value) {
        next[module].view = true;
      }
      return next;
    });
  };

  const setModulePreset = (module, mode) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = clone(prev);
      const actions = moduleActions(module);
      if (mode === "viewOnly") {
        next[module] = Object.fromEntries(
          actions.map((a) => [a, a === "view" || /View$/.test(a)])
        );
      } else if (mode === "all") {
        next[module] = Object.fromEntries(actions.map((a) => [a, true]));
      } else if (mode === "none") {
        next[module] = Object.fromEntries(actions.map((a) => [a, false]));
      }
      return next;
    });
  };

  const setAllPreset = (mode) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = clone(prev);
      for (const module of Object.keys(modules)) {
        const actions = moduleActions(module);
        if (mode === "viewOnly") {
          next[module] = Object.fromEntries(
            actions.map((a) => [a, a === "view" || /View$/.test(a)])
          );
        } else if (mode === "all") {
          next[module] = Object.fromEntries(actions.map((a) => [a, true]));
        } else if (mode === "none") {
          next[module] = Object.fromEntries(actions.map((a) => [a, false]));
        }
      }
      return next;
    });
  };

  const handleReset = async (passcode) => {
    if (!user?.id) return;
    setSaving(true);
    try {
      const data = await resetAdminUserPermissions(user.id, passcode);
      const perms = data.permissions || {};
      setBaseline(clone(perms));
      setDraft(clone(perms));
      showSuccess("Permissions reset to role defaults.", { key: "admin-permissions" });
      setConfirmReset(false);
    } catch (err) {
      showError(err.message || "Failed to reset permissions.", { key: "admin-permissions" });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (passcode) => {
    if (!user?.id || !draft) return;
    setSaving(true);
    try {
      const data = await updateAdminUserPermissions(user.id, draft, passcode);
      const perms = data.permissions || draft;
      setBaseline(clone(perms));
      setDraft(clone(perms));
      showSuccess("Permissions saved.", { key: "admin-permissions" });
      setConfirmSave(false);
      onSaved?.();
    } catch (err) {
      showError(err.message || "Failed to save permissions.", { key: "admin-permissions" });
    } finally {
      setSaving(false);
    }
  };

  const handleRoleSelect = (newRole) => {
    if (newRole === role) return;
    setPendingRole(newRole);
    setConfirmRole(true);
  };

  const confirmRoleChangeAction = async (passcode) => {
    if (!pendingRole) return;
    setSaving(true);
    try {
      await updateUserRole(user.id, pendingRole, passcode);
      showSuccess("Role updated. Permissions reloaded.", { key: "admin-permissions" });
      await load();
    } catch (err) {
      showError(err.message || "Failed to update role.", { key: "admin-permissions" });
    } finally {
      setSaving(false);
      setConfirmRole(false);
      setPendingRole(null);
    }
  };

  const filteredModules = useMemo(() => {
    const term = moduleSearch.trim().toLowerCase();
    return Object.keys(modules).filter((key) => {
      if (!term) return true;
      const def = modules[key];
      const haystack = [
        key,
        def?.label,
        def?.description,
        ...(Array.isArray(def?.pages) ? def.pages.flatMap((p) => [p?.label, ...(p?.actions || [])]) : []),
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());
      return haystack.some((v) => v.includes(term));
    });
  }, [modules, moduleSearch]);

  const expandAll = () => {
    const next = {};
    Object.keys(modules).forEach((key) => {
      next[key] = true;
    });
    setExpanded(next);
  };

  const collapseAll = () => {
    const next = {};
    Object.keys(modules).forEach((key) => {
      next[key] = false;
    });
    setExpanded(next);
  };

  if (!open) return null;

  const roleOptions = Object.entries(roles).map(([value, info]) => ({
    value,
    label: info?.label || value,
  }));

  return (
    <>
      {!pageMode ? <div className="admin-drawer-backdrop" onClick={() => !saving && onClose()} /> : null}
      <aside className={pageMode ? "admin-drawer admin-drawer-page" : "admin-drawer"} aria-label="User permissions">
        {!pageMode ? (
          <div className="admin-drawer-head">
            <div>
              <h3 className="admin-modal-title">Roles &amp; Permissions</h3>
            </div>
            <button type="button" className="admin-modal-close" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="admin-modal-body">Loading permissions...</div>
        ) : error ? (
          <div className="admin-modal-body">
            <div className="admin-error" role="alert">{error}</div>
          </div>
        ) : (
          <>
            <div className="admin-user-banner">
              <div className="admin-avatar admin-avatar-lg">{initials}</div>
              <div>
                <div className="admin-name">{user?.name || user?.email}</div>
                <div className="admin-email">{user?.email}</div>
              </div>
              <div className="admin-role-control">
                <SelectDropdown
                  id="admin-user-role"
                  value={role}
                  options={roleOptions}
                  onChange={handleRoleSelect}
                  disabled={saving}
                  fixedPanel
                />
              </div>
            </div>

            <div className="admin-drawer-tabs">
              <button
                type="button"
                className={`admin-drawer-tab ${activeTab === "permissions" ? "active" : ""}`}
                onClick={() => setActiveTab("permissions")}
              >
                <ShieldCheck size={14} /> Permissions
              </button>
              <button
                type="button"
                className={`admin-drawer-tab ${activeTab === "activity" ? "active" : ""}`}
                onClick={() => setActiveTab("activity")}
              >
                <Clock size={14} /> Activity
              </button>
            </div>

            {activeTab === "activity" ? (
              <div className="admin-modal-body admin-permissions-body">
                <div className="admin-empty">Activity log integration coming soon.</div>
              </div>
            ) : (
              <div className="admin-modal-body admin-permissions-body">
                <div className="admin-info-box">
                  <Info size={16} />
                  <span>
                    Toggle individual permissions for each module. View is required for module access.
                  </span>
                </div>

                {role === "admin" ? (
                  <div className="admin-info-box" role="status">
                    <Info size={16} />
                    <span>
                      Administrators default to full access. You can restrict individual permissions here; changes are saved per account.
                    </span>
                  </div>
                ) : null}

                {isDirty ? <div className="admin-unsaved" role="status">Unsaved changes</div> : null}

                <div className="admin-permission-toolbar">
                  <div className="admin-search-wrap">
                    <Search size={14} />
                    <input
                      type="text"
                      className="admin-search"
                      placeholder="Search modules"
                      value={moduleSearch}
                      onChange={(e) => setModuleSearch(e.target.value)}
                    />
                  </div>
                  <button type="button" className="admin-refresh-btn" onClick={expandAll} disabled={saving}>
                    Expand all
                  </button>
                  <button type="button" className="admin-refresh-btn" onClick={collapseAll} disabled={saving}>
                    Collapse all
                  </button>
                  <button type="button" className="admin-refresh-btn" onClick={() => setAllPreset("viewOnly")} disabled={saving}>
                    View only (all)
                  </button>
                  <button type="button" className="admin-refresh-btn" onClick={() => setAllPreset("all")} disabled={saving}>
                    Full access (all)
                  </button>
                  <button type="button" className="admin-refresh-btn" onClick={() => setAllPreset("none")} disabled={saving}>
                    None (all)
                  </button>
                </div>

                {filteredModules.map((moduleKey) => {
                  const moduleDef = modules[moduleKey];
                  const actions = moduleActions(moduleKey);
                  const values = draft?.[moduleKey] || {};
                  // Only modules that define a `view` action use it as a gate.
                  // Modules like Settings and System Records have no `view` action.
                  const hasViewGate = actions.includes("view");
                  const isOpen = expanded[moduleKey] !== false;
                  const customized = isModuleCustomized(moduleKey);
                  return (
                    <section key={moduleKey} className="admin-permission-section">
                      <div className="admin-permission-section-head" onClick={() => setExpanded((prev) => ({ ...prev, [moduleKey]: !isOpen }))} style={{ cursor: "pointer" }}>
                        <div>
                          <h4 className="admin-permission-module">{moduleDef.label || moduleKey} {isOpen ? "▾" : "▸"}</h4>
                        </div>
                        <div className="admin-module-meta">
                          {customized ? (
                            <span className="admin-pill admin-pill-admin">Customized</span>
                          ) : (
                            <span className="admin-pill admin-pill-user">Inherited</span>
                          )}
                        </div>
                      </div>

                        {!isOpen ? (
                          <div className="admin-permission-collapsed-summary">
                            {(Array.isArray(moduleDef?.pages) && moduleDef.pages.length > 0
                              ? moduleDef.pages
                              : [{ label: moduleDef?.label || moduleKey, actions }]
                            ).map((page) => {
                              const enabled = (page.actions || []).filter((action) => Boolean(values[action]));
                              return (
                                <div key={page.label} className="admin-permission-collapsed-page">
                                  <span className="admin-permission-page-label">{page.label}</span>
                                  <span className="admin-permission-collapsed-actions">
                                    {enabled.length ? (
                                      enabled.map((action) => (
                                        <span key={action} className="admin-permission-badge">{ACTION_LABELS[action] || action}</span>
                                      ))
                                    ) : (
                                      <span className="admin-permission-badge admin-permission-badge--none">None</span>
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {isOpen ? (
                          <>
                          <div className="admin-module-quick-actions">
                            <button
                              type="button"
                              className="admin-refresh-btn"
                              onClick={() => setModulePreset(moduleKey, "viewOnly")}
                              disabled={saving}
                            >
                              View only
                            </button>
                            <button
                              type="button"
                              className="admin-refresh-btn"
                              onClick={() => setModulePreset(moduleKey, "all")}
                              disabled={saving}
                            >
                              All permissions
                            </button>
                            <button
                              type="button"
                              className="admin-refresh-btn"
                              onClick={() => setModulePreset(moduleKey, "none")}
                              disabled={saving}
                            >
                              Clear
                            </button>
                          </div>

                          {Array.isArray(moduleDef?.pages) && moduleDef.pages.length > 0 ? (
                            moduleDef.pages.map((page) => (
                              <div key={page.label} className="admin-permission-page">
                                <div className="admin-permission-page-head">
                                  <span className="admin-permission-page-label">{page.label}</span>
                                </div>
                                <div className="admin-permission-rows">
                                  {page.actions.map((action) => {
                                    const disabled = hasViewGate && action !== "view" && !values.view;
                                    return (
                                      <label key={action} className="admin-permission-row">
                                        <span className="admin-permission-label">
                                          {ACTION_LABELS[action] || action}
                                        </span>
                                        <span className="admin-toggle-wrap">
                                          <button
                                            type="button"
                                            className="admin-toggle-btn"
                                            role="switch"
                                            aria-checked={Boolean(values[action])}
                                            disabled={disabled || saving}
                                            onClick={() => setAction(moduleKey, action, !values[action])}
                                          >
                                            <span className="admin-toggle-slider" aria-hidden="true" />
                                          </button>
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="admin-permission-rows">
                              {actions.map((action) => {
                                const disabled = hasViewGate && action !== "view" && !values.view;
                                return (
                                  <label key={action} className="admin-permission-row">
                                    <span className="admin-permission-label">
                                      {ACTION_LABELS[action] || action}
                                    </span>
                                    <span className="admin-toggle-wrap">
                                      <button
                                        type="button"
                                        className="admin-toggle-btn"
                                        role="switch"
                                        aria-checked={Boolean(values[action])}
                                        disabled={disabled || saving}
                                        onClick={() => setAction(moduleKey, action, !values[action])}
                                      >
                                        <span className="admin-toggle-slider" aria-hidden="true" />
                                      </button>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </>
                        ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className="admin-modal-foot">
          <button type="button" className="admin-refresh-btn" onClick={() => setConfirmReset(true)} disabled={saving}>
            Reset to defaults
          </button>
          <div className="admin-modal-foot-right">
            <button type="button" className="admin-refresh-btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              className="add-employee-btn"
              onClick={() => setConfirmSave(true)}
              disabled={saving || !isDirty}
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </div>
      </aside>

      <SecurityPasscodeConfirmDialog
        open={confirmSave}
        count={0}
        hideCount
        hideWarning
        title="Save permission changes?"
        bodyText="These changes will update the user's access across the application."
        names={user?.email ? [user.email] : []}
        namesLabel="Account"
        confirmLabel="Save"
        icon={Save}
        busyLabel="Saving…"
        busy={saving}
        danger={false}
        onConfirm={handleSave}
        onCancel={() => !saving && setConfirmSave(false)}
      />

      <SecurityPasscodeConfirmDialog
        open={confirmRole}
        count={0}
        hideCount
        hideWarning
        title="Change user role?"
        bodyText="Existing permission overrides will be kept and applied on top of the new role's defaults."
        names={pendingRole ? [String(pendingRole)] : []}
        namesLabel="New role"
        confirmLabel="Change role"
        busyLabel="Working…"
        busy={saving}
        danger={false}
        onConfirm={confirmRoleChangeAction}
        onCancel={() => {
          if (!saving) {
            setConfirmRole(false);
            setPendingRole(null);
          }
        }}
      />

      <SecurityPasscodeConfirmDialog
        open={confirmReset}
        count={0}
        hideCount
        title="Reset permissions to defaults?"
        bodyText="This will remove all permission overrides for this user."
        names={user?.email ? [user.email] : []}
        namesLabel="Account"
        confirmLabel="Reset"
        busyLabel="Resetting…"
        busy={saving}
        danger
        onConfirm={handleReset}
        onCancel={() => !saving && setConfirmReset(false)}
      />
    </>
  );
}
