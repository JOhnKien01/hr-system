// Plantilla-only search/sort helpers. The listing API still returns the full
// history payload; this page deliberately reads just the plantilla fields.

const normalizeItem = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function filterPlantillaPositions(rows, { search = "", operatingUnit = "", salaryGrade = "", positionLevel = "" } = {}) {
  const needle = String(search).trim().toLowerCase();
  const itemNeedle = normalizeItem(needle);

  return rows.filter((row) => {
    if (needle) {
      const titleHit = String(row.positionTitle ?? "").toLowerCase().includes(needle);
      const itemHit = itemNeedle && normalizeItem(row.itemNumber).includes(itemNeedle);
      if (!titleHit && !itemHit) return false;
    }

    if (operatingUnit && row.operatingUnit !== operatingUnit) return false;
    if (salaryGrade && String(row.salaryGrade ?? "") !== String(salaryGrade)) return false;
    if (positionLevel && String(row.levelName ?? "") !== String(positionLevel)) return false;
    return true;
  });
}

export function sortPlantillaPositions(rows, sort) {
  if (!sort?.key) return rows;
  const factor = sort.direction === "desc" ? -1 : 1;

  return [...rows].sort((a, b) => {
    const left = String(a[sort.key] ?? "");
    const right = String(b[sort.key] ?? "");
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}
