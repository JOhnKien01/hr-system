import { useState } from "react";
import { Pencil, Trash2, Plus, Check, X } from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";
import { cleanDisplayLabel } from "../utils/display";

// `fields`: array of { name, label } describing the inputs needed for
// add/edit — one field for simple name-only tables, two for code+name tables.
export default function DropdownCard({
  title,
  items,        // display strings, e.g. "ADA1 — ADMINISTRATIVE AIDE 1"
  rawItems,      // underlying DB rows, same order as items
  fields,
  idKey,
  onAdd,         // (values) => Promise
  onEdit,        // (id, values) => Promise
  onDelete,      // (id) => Promise
}) {
  const [newValues, setNewValues] = useState(
    Object.fromEntries(fields.map((f) => [f.name, ""]))
  );
  const [editingIndex, setEditingIndex] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Deletion confirmation state — replaces window.confirm
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const handleAddClick = async () => {
    if (fields.some((f) => !newValues[f.name]?.toString().trim())) {
      setError("Please fill in all fields.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onAdd(newValues);
      setNewValues(Object.fromEntries(fields.map((f) => [f.name, ""])));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (index) => {
    setEditingIndex(index);
    setEditValues({ ...rawItems[index] });
    setError("");
  };

  const cancelEdit = () => {
    setEditingIndex(null);
    setEditValues({});
  };

  const saveEdit = async (index) => {
    const id = rawItems[index][idKey];
    setBusy(true);
    setError("");
    try {
      await onEdit(id, editValues);
      setEditingIndex(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const requestDelete = (index) => {
    setError("");
    setPendingDeleteIndex(index);
  };

  const cancelDelete = () => {
    if (deleteBusy) return;
    setPendingDeleteIndex(null);
  };

  const confirmDelete = async () => {
    const index = pendingDeleteIndex;
    const id = rawItems[index][idKey];
    setDeleteBusy(true);
    setError("");
    try {
      await onDelete(id);
      setPendingDeleteIndex(null);
    } catch (err) {
      setError(err.message);
      setPendingDeleteIndex(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="dropdown-card">
      <div className="dropdown-card-header">
        <h3>{title}</h3>
      </div>

      <div className="dropdown-card-body">
        {items.map((item, index) => (
          <div className="dropdown-item" key={rawItems[index][idKey]}>
            {editingIndex === index ? (
              <div style={{ display: "flex", gap: 8, flex: 1 }}>
                {fields.map((f) => (
                  <input
                    key={f.name}
                    type="text"
                    value={editValues[f.name] ?? ""}
                    disabled={f.name === idKey} // PK not editable
                    placeholder={f.label}
                    onChange={(e) =>
                      setEditValues((prev) => ({ ...prev, [f.name]: e.target.value }))
                    }
                  />
                ))}
              </div>
            ) : (
              <span>{cleanDisplayLabel(item)}</span>
            )}

            <div className="dropdown-actions">
              {editingIndex === index ? (
                <>
                  <button className="icon-btn" onClick={() => saveEdit(index)} disabled={busy}>
                    <Check size={16} />
                  </button>
                  <button className="icon-btn" onClick={cancelEdit} disabled={busy}>
                    <X size={16} />
                  </button>
                </>
              ) : (
                <>
                  <button className="icon-btn" onClick={() => startEdit(index)} disabled={busy}>
                    <Pencil size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => requestDelete(index)} disabled={busy}>
                    <Trash2 size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div style={{ color: "var(--danger-color)", fontSize: 13, padding: "0 12px 8px" }}>
          {error}
        </div>
      )}

      <div className="dropdown-card-footer">
        {fields.map((f) => (
          <input
            key={f.name}
            type="text"
            placeholder={f.label}
            value={newValues[f.name]}
            onChange={(e) =>
              setNewValues((prev) => ({ ...prev, [f.name]: e.target.value }))
            }
          />
        ))}

        <button className="add-button" onClick={handleAddClick} disabled={busy}>
          <Plus size={15} />
          Add
        </button>
      </div>

      <ConfirmDialog
        open={pendingDeleteIndex !== null}
        title="Delete this entry?"
        message={
          pendingDeleteIndex !== null
            ? `"${items[pendingDeleteIndex]}" will be permanently removed. This can't be undone.`
            : ""
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}