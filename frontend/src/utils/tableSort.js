export function nextSortConfig(previous, columnKey) {
  if (previous.key !== columnKey) {
    return { key: columnKey, direction: "asc" };
  }

  if (previous.direction === "asc") {
    return { key: columnKey, direction: "desc" };
  }

  return { key: null, direction: "asc" };
}

export function sortDirectionConfig(previous, defaultKey) {
  if (!previous.key) {
    return { key: defaultKey, direction: "asc" };
  }

  return {
    key: previous.key,
    direction: previous.direction === "asc" ? "desc" : "asc",
  };
}

export function sortRecords(records, sortConfig, getValue = (record, key) => record[key]) {
  if (!sortConfig.key) {
    return records;
  }

  const factor = sortConfig.direction === "asc" ? 1 : -1;

  return [...records].sort((a, b) => {
    const aValue = sortConfig.key === "full_name"
      ? employeeNameSortKey(a)
      : String(getValue(a, sortConfig.key) ?? "").trim().toLowerCase();
    const bValue = sortConfig.key === "full_name"
      ? employeeNameSortKey(b)
      : String(getValue(b, sortConfig.key) ?? "").trim().toLowerCase();

    return (
      aValue.localeCompare(bValue, undefined, {
        numeric: true,
        sensitivity: "base",
      }) * factor
    );
  });
}
import { employeeNameSortKey } from "./display";
