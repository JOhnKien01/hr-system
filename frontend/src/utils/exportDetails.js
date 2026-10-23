export function getChangedDetails(fields = [], values = {}, draft = {}) {
  return fields.reduce((changes, field) => {
    const before = values[field.key] ?? "";
    const after = draft[field.key] ?? "";

    if (before !== after) {
      changes.push({
        key: field.key,
        label: field.label,
        before,
        after,
      });
    }

    return changes;
  }, []);
}
