import { createContext, useContext } from "react";

// Shape: { tags, loading, error, reload, listVersion, canView, canCreate,
//          canAssign, canEdit, canDelete, createTag, updateTag, deleteTag,
//          assignTag, unassignTag } — provided by TagProvider.
export const TagContext = createContext({
  tags: [],
  loading: true,
  error: "",
  listVersion: 0,
  canView: false,
  canCreate: false,
  canAssign: false,
  canEdit: false,
  canDelete: false,
  reload: async () => {},
  createTag: async () => null,
  updateTag: async () => null,
  deleteTag: async () => null,
  assignTag: async () => ({}),
  unassignTag: async () => ({}),
});

export function useTags() {
  return useContext(TagContext);
}
