import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as tagApi from "../api/tagApi";
import { usePermissions } from "../hooks/usePermission";
import { permissionAllows } from "../utils/permissions.js";
import { showCreate, showDelete, showSuccess, showUpdate } from "../utils/toast";
import { TagContext } from "./tags";

function sortTags(list) {
  return [...list].sort(
    (a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), undefined, {
        sensitivity: "base",
      }) || Number(a.tag_id) - Number(b.tag_id)
  );
}

// One shared tag list for the whole signed-in layout. Tag mutations update the
// list in place and raise the single success toast for the action; callers
// receive the promise result (or the thrown API error) and handle failures.
export function TagProvider({ children }) {
  const permissions = usePermissions();
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Bumps whenever a tag is deleted (links disappear from every record) or
  // renamed/recolored (rows must show the new name/color).
  const [listVersion, setListVersion] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const canView = permissionAllows(permissions, "tags", "view");
  const canCreate = permissionAllows(permissions, "tags", "create");
  const canAssign = permissionAllows(permissions, "tags", "assign");
  const canEdit = permissionAllows(permissions, "tags", "edit");
  const canDelete = permissionAllows(permissions, "tags", "delete");

  const reload = useCallback(() => {
    // Without tags.view the server never returns tag data; keep state as is
    // and let the exposed `loading` flag treat the list as empty.
    if (!canView) return Promise.resolve([]);
    const run = async () => {
      try {
        const data = await tagApi.getTags();
        if (!mountedRef.current) return data;
        setTags(sortTags(data));
        setError("");
        return data;
      } catch (err) {
        if (mountedRef.current) setError(err.message || "Couldn't load tags.");
        return null;
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    };
    // Run the state updates in a promise job, never synchronously in the
    // caller (the mount effect), like AccountContext.reload.
    return Promise.resolve().then(run);
  }, [canView]);

  useEffect(() => {
    reload();
  }, [reload]);

  const createTag = useCallback(async ({ name, color }) => {
    const tag = await tagApi.createTag({ name, color });
    if (tag) {
      setTags((prev) =>
        sortTags(prev.some((t) => t.tag_id === tag.tag_id) ? prev.map((t) => (t.tag_id === tag.tag_id ? tag : t)) : [...prev, tag])
      );
      showCreate(`Tag "${tag.name}" created.`);
    }
    return tag;
  }, []);

  const updateTag = useCallback(async (tagId, { name, color }) => {
    const tag = await tagApi.updateTag(tagId, { name, color });
    if (tag) {
      setTags((prev) => sortTags(prev.map((t) => (t.tag_id === tag.tag_id ? tag : t))));
      setListVersion((v) => v + 1);
      showUpdate(`Tag "${tag.name}" updated.`);
    }
    return tag;
  }, []);

  const deleteTag = useCallback(async (tagId) => {
    const target = tags.find((t) => t.tag_id === Number(tagId));
    await tagApi.deleteTag(tagId);
    setTags((prev) => prev.filter((t) => t.tag_id !== Number(tagId)));
    setListVersion((v) => v + 1);
    showDelete(`Tag "${target?.name || "Tag"}" deleted.`);
    return { tag_id: Number(tagId) };
  }, [tags]);

  // Deletes every tag one by one through the existing per-tag endpoint.
  // Whatever was deleted before a failure is removed from the shared list.
  const deleteAllTags = useCallback(async () => {
    const targets = tags.slice();
    const deletedIds = [];
    try {
      for (const tag of targets) {
        await tagApi.deleteTag(tag.tag_id);
        deletedIds.push(Number(tag.tag_id));
      }
    } finally {
      if (deletedIds.length) {
        setTags((prev) => prev.filter((t) => !deletedIds.includes(Number(t.tag_id))));
        setListVersion((v) => v + 1);
      }
    }
    if (targets.length === 1) showDelete("1 tag deleted.");
    else if (deletedIds.length) showDelete(`${deletedIds.length} tags deleted.`);
    return { deleted: deletedIds.length };
  }, [tags]);

  const assignTag = useCallback(async (tagId, personnelIds) => {
    const result = await tagApi.assignTag(tagId, personnelIds);
    const count = Number(result?.assigned || 0);
    if (count > 0) {
      showSuccess(
        count === 1 ? "Tag applied to 1 record." : `Tag applied to ${count} records.`
      );
    }
    return result;
  }, []);

  const unassignTag = useCallback(async (tagId, personnelIds) => {
    const result = await tagApi.unassignTag(tagId, personnelIds);
    showSuccess("Tag removed.");
    return result;
  }, []);

  const value = useMemo(
    () => ({
      tags: canView ? tags : [],
      loading: canView ? loading : false,
      error: canView ? error : "",
      listVersion,
      canView,
      canCreate,
      canAssign,
      canEdit,
      canDelete,
      reload,
      createTag,
      updateTag,
      deleteTag,
      deleteAllTags,
      assignTag,
      unassignTag,
    }),
    [
      tags,
      loading,
      error,
      listVersion,
      canView,
      canCreate,
      canAssign,
      canEdit,
      canDelete,
      reload,
      createTag,
      updateTag,
      deleteTag,
      deleteAllTags,
      assignTag,
      unassignTag,
    ]
  );

  return <TagContext.Provider value={value}>{children}</TagContext.Provider>;
}
