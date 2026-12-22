import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import ConfirmDialog from "../ui/ConfirmDialog";
import TagDot from "./TagDot";
import TagPicker from "./TagPicker";
import { useTags } from "../../context/tags";

// Full tag chips for the profile header: one chip per tag (dot + name, wraps),
// click a chip to remove that tag (asks first), "+ Add tag" opens the picker.
// `tags` is the profile's current tag array; `onChange(nextTags)` replaces it.
export default function TagChips({ tags = [], personnelId, onChange, readOnly = false }) {
  const { canAssign: canAssignPerm, unassignTag } = useTags();
  // Historical (archived/trashed) profiles show their tags but stay read-only.
  const canAssign = canAssignPerm && !readOnly;
  const [pickerAnchor, setPickerAnchor] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const addRef = useRef(null);

  const list = Array.isArray(tags) ? tags : [];
  const ids = [Number(personnelId)];

  const openPicker = () => {
    if (!canAssign || !addRef.current) return;
    setError("");
    setPickerAnchor(addRef.current.getBoundingClientRect());
  };

  const applyChanged = (_ids, tag, assigned) => {
    if (assigned) {
      if (list.some((t) => Number(t.tag_id) === Number(tag.tag_id))) return;
      const next = [...list, tag].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" })
      );
      onChange?.(next);
    } else {
      onChange?.(list.filter((t) => Number(t.tag_id) !== Number(tag.tag_id)));
    }
  };

  const confirmRemoveChip = async () => {
    if (!confirmRemove) return;
    setRemoving(true);
    setError("");
    try {
      await unassignTag(confirmRemove.tag_id, ids);
      onChange?.(list.filter((t) => Number(t.tag_id) !== Number(confirmRemove.tag_id)));
      setConfirmRemove(null);
    } catch (err) {
      setError(err?.message || "Could not remove the tag.");
      setConfirmRemove(null);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="tag-chips">
      {list.map((tag) => (
        <button
          key={tag.tag_id}
          type="button"
          className="tag-chip"
          onClick={() => canAssign && setConfirmRemove(tag)}
          disabled={!canAssign}
          aria-label={`Tag ${tag.name}${canAssign ? ". Remove this tag." : ""}`}
          title={canAssign ? `Remove "${tag.name}"` : tag.name}
        >
          <TagDot color={tag.color} size={8} />
          <span>{tag.name}</span>
        </button>
      ))}

      {canAssign && (
        <button
          type="button"
          ref={addRef}
          className="tag-chip tag-chip--add"
          onClick={openPicker}
          aria-haspopup="dialog"
        >
          <Plus size={12} /> Add tag
        </button>
      )}

      {error && (
        <span className="tag-field-hint tag-field-hint--error" role="alert">{error}</span>
      )}

      <TagPicker
        open={Boolean(pickerAnchor)}
        anchorRect={pickerAnchor}
        onClose={() => setPickerAnchor(null)}
        personnelIds={ids}
        selectedTagIds={list.map((t) => t.tag_id)}
        onChanged={applyChanged}
      />

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove tag?"
        message={confirmRemove ? `Remove "${confirmRemove.name}" from this record?` : ""}
        confirmLabel="Remove"
        danger
        busy={removing}
        onConfirm={confirmRemoveChip}
        onCancel={() => {
          if (!removing) setConfirmRemove(null);
        }}
      />
    </div>
  );
}
