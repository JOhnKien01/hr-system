// Plantilla-only search/sort helpers. The listing API still returns the full
// history payload; this page deliberately reads just the plantilla fields.

const normalizeItem = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Display keys for the joined lookup values, so a filter option and its row
// always compare the same text (e.g. "1 — Region I" or "21 — 2021").
export const areaTypeKey = (row) =>
  row.areaTypeCode || row.areaTypeName ? `${row.areaTypeCode ?? ""} — ${row.areaTypeName ?? ""}` : "";

export const areaCodeKey = (row) =>
  (row.areaCode !== null && row.areaCode !== undefined) || row.areaName
    ? `${row.areaCode ?? ""} — ${row.areaName ?? ""}`
    : "";

export function filterPlantillaPositions(
  rows,
  {
    search = "",
    operatingUnit = "",
    salaryGrade = "",
    positionLevel = "",
    plantillaYear = "",
    areaType = "",
    areaCode = "",
    placeAssignment = "",
  } = {},
) {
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
    if (plantillaYear && String(row.plantillaYear ?? "") !== String(plantillaYear)) return false;
    if (areaType && areaTypeKey(row) !== areaType) return false;
    if (areaCode && areaCodeKey(row) !== areaCode) return false;
    if (placeAssignment && (row.placeName ?? "") !== placeAssignment) return false;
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
