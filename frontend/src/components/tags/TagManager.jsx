import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import ConfirmDialog from "../ui/ConfirmDialog";
import ServiceRecordAuthDialog from "../service-records/ServiceRecordAuthDialog";
import useServiceRecordAuth from "../../hooks/useServiceRecordAuth";
import TagColorPicker from "./TagColorPicker";
import TagDot from "./TagDot";
import { useTags } from "../../context/tags";
import { DEFAULT_TAG_COLOR, normalizeHexColor } from "../../utils/tagColor";

// Modal for the shared tag list: rename, recolor, or delete a tag. Delete
// asks first and removes the tag from every record (server cascade). Rows are
// read-only when the signed-in user lacks tags.edit / tags.delete.
export default function TagManager({ open, onClose }) {
  const {
    tags,
    loading,
    error,
    canCreate,
    canEdit,
    canDelete,
    createTag,
    updateTag,
    deleteTag,
    deleteAllTags,
  } = useTags();
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("#3B82F6");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_TAG_COLOR);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const filteredTags = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tags || [];
    return (tags || []).filter((tag) =>
      String(tag.name || "").toLowerCase().includes(query)
    );
  }, [tags, search]);

  const closeManager = useCallback(() => {
    setEditingId(null);
    setFormError("");
    setSearch("");
    setShowCreate(false);
    setNewName("");
    setNewColor(DEFAULT_TAG_COLOR);
    setCreateError("");
    setConfirmDelete(null);
    setConfirmDeleteAll(false);
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (saving || deleting || creating || authPrompt || confirmDelete || confirmDeleteAll) return;
      closeManager();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, saving, deleting, creating, authPrompt, confirmDelete, confirmDeleteAll, closeManager]);

  if (!open) return null;

  const startEdit = (tag) => {
    setEditingId(tag.tag_id);
    setEditName(tag.name);
    setEditColor(normalizeHexColor(tag.color) || "#3B82F6");
    setFormError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setFormError("");
  };

  const saveEdit = async (tagId) => {
    const name = editName.trim();
    if (!name || name.length > 30) {
      setFormError("Tag name is required (1 to 30 characters).");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await updateTag(tagId, { name, color: editColor });
      setEditingId(null);
    } catch (err) {
      setFormError(err?.fields?.name || err?.message || "Could not save the tag.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteTag = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteTag(confirmDelete.tag_id);
      if (editingId === confirmDelete.tag_id) setEditingId(null);
      setConfirmDelete(null);
    } catch (err) {
      setFormError(err?.message || "Could not delete the tag.");
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const submitCreate = async (event) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name || name.length > 30) {
      setCreateError("Tag name is required (1 to 30 characters).");
      return;
    }
    setCreating(true);
    setCreateError("");
    try {
      await createTag({ name, color: newColor });
      setShowCreate(false);
      setNewName("");
      setNewColor(DEFAULT_TAG_COLOR);
    } catch (err) {
      setCreateError(err?.fields?.name || err?.message || "Could not create the tag.");
    } finally {
      setCreating(false);
    }
  };

  // Deleting every tag requires the user's Application Lock credentials
  // first, then the destructive confirmation.
  const requestDeleteAll = async () => {
    if (saving || deleting || creating) return;
    const passcode = await requireAuth("delete all tags");
    if (!passcode) return;
    setFormError("");
    setConfirmDeleteAll(true);
  };

  const confirmDeleteAllTags = async () => {
    setDeleting(true);
    setFormError("");
    try {
      await deleteAllTags();
      setEditingId(null);
      setConfirmDeleteAll(false);
      setSearch("");
    } catch (err) {
      setFormError(err?.message || "Could not delete all tags.");
      setConfirmDeleteAll(false);
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <>
      <div
        className="tag-manager-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving && !deleting) {
            // Do not let the click that closes the overlay reach the page.
            const handler = (clickEvent) => {
              clickEvent.stopPropagation();
              clickEvent.preventDefault();
              window.removeEventListener("click", handler, true);
            };
            window.addEventListener("click", handler, true);
            window.setTimeout(() => window.removeEventListener("click", handler, true), 400);
            closeManager();
          }
        }}
      >
        <div className="tag-manager" role="dialog" aria-modal="true" aria-label="Manage tags">
          <div className="tag-manager-head">
            <div>
              <h2 className="tag-manager-title">Manage tags</h2>
              <p className="tag-manager-subtitle">
                Shared by Plantilla Employee and COS/JO records.
              </p>
            </div>
            <button
              type="button"
              className="tag-icon-btn"
              onClick={closeManager}
              disabled={saving || deleting}
              aria-label="Close manage tags"
            >
              <X size={16} />
            </button>
          </div>

          <div className="tag-manager-body">
            {!loading && !error && tags.length > 0 && (
              <div className="tag-picker-search tag-manager-search">
                <Search size={14} className="tag-picker-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="tag-picker-search-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search tags"
                  aria-label="Search tags"
                  disabled={saving || deleting}
                />
                {search && (
                  <button
                    type="button"
                    className="tag-picker-search-clear"
                    onClick={() => setSearch("")}
                    aria-label="Clear tag search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
            {loading && <p className="tag-panel-state">Loading tags…</p>}
            {!loading && error && (
              <p className="tag-panel-state tag-panel-state--error" role="alert">{error}</p>
            )}
            {!loading && !error && tags.length === 0 && (
              <p className="tag-panel-state">
                No tags yet.{canCreate ? " Create the first tag below." : ""}
              </p>
            )}
            {!loading && !error && tags.length > 0 && filteredTags.length === 0 && (
              <p className="tag-panel-state">No tags match "{search.trim()}".</p>
            )}
            {!loading && !error && tags.length > 0 && filteredTags.length > 0 && (
              <ul className="tag-manager-list">
                {filteredTags.map((tag) => {
                  const editing = editingId === tag.tag_id;
                  return (
                    <li key={tag.tag_id} className="tag-manager-row">
                      {editing ? (
                        <div className="tag-manager-edit">
                          <div className="tag-manager-edit-fields">
                            <label className="tag-field">
                              <span className="tag-field-label">Name</span>
                              <input
                                type="text"
                                className="tag-text-input"
                                value={editName}
                                onChange={(event) => setEditName(event.target.value)}
                                maxLength={30}
                                disabled={saving}
                                autoFocus
                              />
                              <span className="tag-field-count">{editName.trim().length}/30</span>
                            </label>
                            <TagColorPicker
                              value={editColor}
                              onChange={setEditColor}
                              disabled={saving}
                              idPrefix={`tag-edit-color-${tag.tag_id}`}
                            />
                          </div>
                          {formError && (
                            <p className="tag-field-hint tag-field-hint--error" role="alert">{formError}</p>
                          )}
                          <div className="tag-manager-edit-actions">
                            <button
                              type="button"
                              className="tag-btn tag-btn--primary"
                              onClick={() => saveEdit(tag.tag_id)}
                              disabled={saving}
                            >
                              {saving ? "Saving…" : "Save"}
                            </button>
                            <button
                              type="button"
                              className="tag-btn"
                              onClick={cancelEdit}
                              disabled={saving}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className="tag-manager-name">
                            <TagDot color={tag.color} size={10} />
                            <span>{tag.name}</span>
                          </span>
                          <span className="tag-manager-actions">
                            {canEdit && (
                              <button
                                type="button"
                                className="tag-icon-btn"
                                onClick={() => startEdit(tag)}
                                disabled={saving || deleting}
                                aria-label={`Edit tag ${tag.name}`}
                                title="Edit name and color"
                              >
                                <Pencil size={14} />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="tag-icon-btn tag-icon-btn--danger"
                                onClick={() => setConfirmDelete(tag)}
                                disabled={saving || deleting}
                                aria-label={`Delete tag ${tag.name}`}
                                title="Delete tag"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                            {!canEdit && !canDelete && (
                              <span className="tag-manager-readonly">View only</span>
                            )}
                          </span>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {!loading && !error && canCreate && !showCreate && (
              <button
                type="button"
                className="tag-btn tag-btn--ghost tag-picker-new-btn tag-manager-new-btn"
                onClick={() => {
                  setShowCreate(true);
                  setCreateError("");
                }}
                disabled={saving || deleting || creating}
              >
                <Plus size={14} /> New tag
              </button>
            )}

            {canCreate && showCreate && (
              <form className="tag-create-form" onSubmit={submitCreate}>
                <label className="tag-field">
                  <span className="tag-field-label">New tag name</span>
                  <input
                    type="text"
                    className="tag-text-input"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    maxLength={30}
                    placeholder="For promotion"
                    disabled={creating}
                    autoFocus
                  />
                  <span className="tag-field-count">{newName.trim().length}/30</span>
                </label>
                <TagColorPicker
                  value={newColor}
                  onChange={setNewColor}
                  disabled={creating}
                  idPrefix="tag-manager-new-color"
                />
                {createError && (
                  <p className="tag-field-hint tag-field-hint--error" role="alert">{createError}</p>
                )}
                <div className="tag-create-actions">
                  <button
                    type="submit"
                    className="tag-btn tag-btn--primary"
                    disabled={creating || !newName.trim()}
                  >
                    {creating ? "Creating…" : "Create tag"}
                  </button>
                  <button
                    type="button"
                    className="tag-btn"
                    onClick={() => {
                      setShowCreate(false);
                      setNewName("");
                      setNewColor(DEFAULT_TAG_COLOR);
                      setCreateError("");
                    }}
                    disabled={creating}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {canDelete && !loading && !error && tags.length > 0 && (
            <div className="tag-manager-foot">
              <button
                type="button"
                className="tag-btn tag-btn--danger"
                onClick={requestDeleteAll}
                disabled={saving || deleting || creating || Boolean(confirmDelete) || Boolean(confirmDeleteAll)}
              >
                <Trash2 size={14} /> Delete all tags
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete tag?"
        message={
          confirmDelete
            ? `"${confirmDelete.name}" will be removed from every Plantilla Employee and COS/JO record. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete tag"
        danger
        busy={deleting}
        onConfirm={confirmDeleteTag}
        onCancel={() => {
          if (!deleting) setConfirmDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAll}
        title="Delete all tags?"
        message={
          tags.length === 1
            ? "The 1 tag will be removed from every Plantilla Employee and COS/JO record. This cannot be undone."
            : `All ${tags.length} tags will be removed from every Plantilla Employee and COS/JO record. This cannot be undone.`
        }
        confirmLabel="Delete all tags"
        danger
        busy={deleting}
        onConfirm={confirmDeleteAllTags}
        onCancel={() => {
          if (!deleting) setConfirmDeleteAll(false);
        }}
      />

      <ServiceRecordAuthDialog
        open={Boolean(authPrompt)}
        action={authPrompt?.action}
        onVerified={(passcode) => finishAuth(passcode)}
        onCancel={() => finishAuth(null)}
      />
    </>,
    document.body
  );
}
