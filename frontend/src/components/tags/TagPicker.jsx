import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Search, X } from "lucide-react";
import ConfirmDialog from "../ui/ConfirmDialog";
import TagColorPicker from "./TagColorPicker";
import TagDot from "./TagDot";
import TagManager from "./TagManager";
import { useTags } from "../../context/tags";
import { DEFAULT_TAG_COLOR } from "../../utils/tagColor";

const PICKER_WIDTH = 304;
const PICKER_EST_HEIGHT = 360;

function clampPickerPosition(anchorRect) {
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const rect = anchorRect || { left: 16, top: 16, bottom: 16, right: 16 };
  const left = Math.max(8, Math.min(rect.left, vw - PICKER_WIDTH - 8));
  const spaceBelow = vh - rect.bottom;
  const placeAbove = spaceBelow < PICKER_EST_HEIGHT && rect.top > spaceBelow;
  const top = placeAbove
    ? Math.max(8, rect.top - PICKER_EST_HEIGHT - 6)
    : Math.min(vh - 8, rect.bottom + 6);
  return { left, top, width: PICKER_WIDTH };
}

// Popover for applying/removing tags on one record or a bulk selection.
// Props:
//  - open, anchorRect, onClose
//  - personnelIds: records being edited (1 for a row/profile, many for bulk)
//  - selectedTagIds: tag ids already applied (for bulk: tag id -> checked when
//    present; parents pass the intersection or the first row's tags)
//  - onChanged(personnelIds, tag, assigned): parent updates its rows
export default function TagPicker({
  open,
  anchorRect,
  onClose,
  personnelIds = [],
  selectedTagIds = [],
  onChanged,
}) {
  const {
    tags,
    loading,
    error: loadError,
    canCreate,
    canAssign,
    canEdit,
    canDelete,
    createTag,
    assignTag,
    unassignTag,
  } = useTags();

  const panelRef = useRef(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_TAG_COLOR);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [managerOpen, setManagerOpen] = useState(false);

  const ids = useMemo(
    () =>
      (Array.isArray(personnelIds) ? personnelIds : [personnelIds])
        .map(Number)
        .filter((n) => Number.isSafeInteger(n) && n > 0),
    [personnelIds]
  );
  const selectedSet = useMemo(
    () => new Set((selectedTagIds || []).map(Number)),
    [selectedTagIds]
  );

  const selectedTags = useMemo(
    () => (tags || []).filter((tag) => selectedSet.has(Number(tag.tag_id))),
    [tags, selectedSet]
  );

  const filteredTags = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tags || [];
    return (tags || []).filter((tag) =>
      String(tag.name || "").toLowerCase().includes(query)
    );
  }, [tags, search]);

  const style = useMemo(() => clampPickerPosition(anchorRect), [anchorRect]);

  const resetTransient = useCallback(() => {
    setBusyId(null);
    setActionError("");
    setShowCreate(false);
    setSearch("");
    setNewName("");
    setNewColor(DEFAULT_TAG_COLOR);
    setCreateError("");
    setConfirmRemove(null);
    setConfirmClearAll(false);
    setClearingAll(false);
  }, []);

  const closePicker = useCallback(() => {
    resetTransient();
    onClose?.();
  }, [resetTransient, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    // When an outside mousedown closes the popup, the matching click must not
    // reach the page behind it (a table row would open its profile, a button
    // would fire). Swallow that one click, then clean up if none arrives.
    const swallowNextClick = () => {
      const handler = (clickEvent) => {
        clickEvent.stopPropagation();
        clickEvent.preventDefault();
        window.removeEventListener("click", handler, true);
      };
      window.addEventListener("click", handler, true);
      window.setTimeout(() => window.removeEventListener("click", handler, true), 400);
    };
    const onMouseDown = (event) => {
      if (managerOpen || confirmRemove || confirmClearAll) return;
      if (panelRef.current && panelRef.current.contains(event.target)) return;
      swallowNextClick();
      closePicker();
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (managerOpen || confirmRemove || confirmClearAll) return;
      closePicker();
    };
    const closeOnViewportChange = (event) => {
      if (managerOpen || confirmRemove || confirmClearAll) return;
      // Scrolling inside the picker (list, create form, color picker) must
      // not close it. That includes the page scrolling while the cursor or
      // keyboard focus is still over the picker. Only a scroll of the page
      // behind it closes the popover.
      if (event?.type === "scroll" && panelRef.current) {
        const targetInside =
          event.target instanceof Node && panelRef.current.contains(event.target);
        const focusInside = panelRef.current.contains(document.activeElement);
        const hovering = panelRef.current.matches(":hover");
        if (targetInside || focusInside || hovering) return;
      }
      closePicker();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("scroll", closeOnViewportChange, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    };
  }, [open, managerOpen, confirmRemove, confirmClearAll, closePicker]);

  if (!open) return null;

  const applyTag = async (tag) => {
    if (!canAssign || busyId || !ids.length) return;
    setBusyId(tag.tag_id);
    setActionError("");
    try {
      await assignTag(tag.tag_id, ids);
      onChanged?.(ids, tag, true);
    } catch (err) {
      setActionError(err?.message || "Could not apply the tag.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleTag = (tag) => {
    if (!canAssign || busyId || clearingAll) return;
    if (selectedSet.has(Number(tag.tag_id))) {
      setConfirmRemove(tag);
      return;
    }
    applyTag(tag);
  };

  const confirmRemoveTag = async () => {
    if (!confirmRemove) return;
    setRemoving(true);
    setActionError("");
    try {
      await unassignTag(confirmRemove.tag_id, ids);
      onChanged?.(ids, confirmRemove, false);
      setConfirmRemove(null);
    } catch (err) {
      setActionError(err?.message || "Could not remove the tag.");
      setConfirmRemove(null);
    } finally {
      setRemoving(false);
    }
  };

  const confirmClearAllTags = async () => {
    if (!canAssign || clearingAll || !ids.length) return;
    setClearingAll(true);
    setActionError("");
    const failed = [];
    for (const tag of selectedTags) {
      try {
        await unassignTag(tag.tag_id, ids);
        onChanged?.(ids, tag, false);
      } catch (err) {
        failed.push(tag.name);
      }
    }
    setClearingAll(false);
    setConfirmClearAll(false);
    if (failed.length) {
      setActionError(`Could not remove: ${failed.join(", ")}.`);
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
      const tag = await createTag({ name, color: newColor });
      // A tag created while applying tags is applied to the records right away.
      if (tag && canAssign && ids.length) {
        try {
          await assignTag(tag.tag_id, ids);
          onChanged?.(ids, tag, true);
        } catch (assignErr) {
          setActionError(assignErr?.message || "Tag created, but it could not be applied.");
        }
      }
      setShowCreate(false);
      setNewName("");
      setNewColor(DEFAULT_TAG_COLOR);
    } catch (err) {
      setCreateError(err?.fields?.name || err?.message || "Could not create the tag.");
    } finally {
      setCreating(false);
    }
  };

  return createPortal(
    <>
      <div
        ref={panelRef}
        className="tag-picker"
        role="dialog"
        aria-label={ids.length > 1 ? `Tags for ${ids.length} records` : "Tags for record"}
        style={style}
      >
        <div className="tag-picker-head">
          <span className="tag-picker-title">
            {ids.length > 1 ? `Tags (${ids.length} records)` : "Tags"}
          </span>
          <button
            type="button"
            className="tag-icon-btn"
            onClick={closePicker}
            aria-label="Close tag picker"
          >
            <X size={14} />
          </button>
        </div>

        <div className="tag-picker-body">
          {loading && <p className="tag-panel-state">Loading tags…</p>}
          {!loading && loadError && (
            <p className="tag-panel-state tag-panel-state--error" role="alert">{loadError}</p>
          )}
          {!loading && !loadError && tags.length === 0 && (
            <p className="tag-panel-state">
              No tags yet.{canCreate ? " Create the first tag below." : ""}
            </p>
          )}
          {!loading && !loadError && tags.length > 0 && (
            <>
              <div className="tag-picker-search">
                <Search size={14} className="tag-picker-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="tag-picker-search-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search tags"
                  aria-label="Search tags"
                  disabled={Boolean(busyId) || clearingAll}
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

              {canAssign && selectedTags.length > 0 && (
                <div className="tag-picker-clear-row">
                  <span className="tag-picker-selected-count">
                    {selectedTags.length} checked
                  </span>
                  <button
                    type="button"
                    className="tag-btn tag-btn--ghost tag-picker-clear-all"
                    onClick={() => setConfirmClearAll(true)}
                    disabled={Boolean(busyId) || clearingAll}
                  >
                    Uncheck all
                  </button>
                </div>
              )}

              {filteredTags.length === 0 ? (
                <p className="tag-panel-state">No tags match "{search.trim()}".</p>
              ) : (
                <ul className="tag-picker-list">
                  {filteredTags.map((tag) => {
                    const checked = selectedSet.has(Number(tag.tag_id));
                    const busy = busyId === tag.tag_id;
                    return (
                      <li key={tag.tag_id}>
                        <label
                          className={`tag-picker-row${checked ? " is-checked" : ""}${canAssign ? "" : " is-readonly"}`}
                        >
                          <input
                            type="checkbox"
                            className="tag-picker-checkbox"
                            checked={checked}
                            onChange={() => toggleTag(tag)}
                            disabled={!canAssign || Boolean(busyId) || clearingAll}
                          />
                          <TagDot color={tag.color} size={10} />
                          <span className="tag-picker-name">{tag.name}</span>
                          {busy && <span className="tag-picker-busy">…</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {actionError && (
            <p className="tag-field-hint tag-field-hint--error" role="alert">{actionError}</p>
          )}

          {canCreate && !showCreate && (
            <button
              type="button"
              className="tag-btn tag-btn--ghost tag-picker-new-btn"
              onClick={() => {
                setShowCreate(true);
                setCreateError("");
              }}
              disabled={Boolean(busyId) || clearingAll}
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
                idPrefix="tag-new-color"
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

        {(canEdit || canDelete) && (
          <div className="tag-picker-foot">
            <button
              type="button"
              className="tag-btn tag-btn--ghost"
              onClick={() => setManagerOpen(true)}
            >
              Manage tags
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove tag?"
        message={
          confirmRemove
            ? ids.length > 1
              ? `Remove "${confirmRemove.name}" from ${ids.length} records?`
              : `Remove "${confirmRemove.name}" from this record?`
            : ""
        }
        confirmLabel="Remove"
        danger
        busy={removing}
        onConfirm={confirmRemoveTag}
        onCancel={() => {
          if (!removing) setConfirmRemove(null);
        }}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="Uncheck all tags?"
        message={
          ids.length > 1
            ? `Remove all ${selectedTags.length} checked tags from ${ids.length} records?`
            : `Remove all ${selectedTags.length} checked tags from this record?`
        }
        confirmLabel="Uncheck all"
        busy={clearingAll}
        onConfirm={confirmClearAllTags}
        onCancel={() => {
          if (!clearingAll) setConfirmClearAll(false);
        }}
      />

      <TagManager open={managerOpen} onClose={() => setManagerOpen(false)} />
    </>,
    document.body
  );
}
