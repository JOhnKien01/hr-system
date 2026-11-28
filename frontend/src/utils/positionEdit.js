// Front-end mirror of backend/middleware/validators.js positionUpdateRules.
// Both sides validate the same existing plantilla_information fields; the
// backend remains the trust boundary.

const validYear = (value) => {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1901 && year <= 2155;
};

const OPTIONAL_IDS = [
  ["ppaAttributionId", "P/P/A attribution"],
  ["operatingUnitId", "operating unit"],
  ["areaId", "area code"],
  ["areaTypeId", "area type"],
  ["placeAssignmentId", "place of assignment"],
  ["positionLevelId", "position level"],
  ["organizationalUnitId", "organizational unit"],
];

const isEmpty = (value) => value === "" || value === null || value === undefined;
const nullableId = (value) => (isEmpty(value) ? null : Number(value));
const validId = (value) =>
  !isEmpty(value) && Number.isInteger(Number(value)) && Number(value) > 0;

export function validatePositionEdit(values = {}) {
  const errors = {};
  const itemNumber = String(values.itemNumber ?? "").trim();

  if (!itemNumber) errors.itemNumber = "Plantilla item number is required.";
  else if (itemNumber.length > 30)
    errors.itemNumber = "Plantilla item number must be 30 characters or fewer.";

  if (!validYear(values.plantillaYear))
    errors.plantillaYear = "Plantilla year must be between 1901 and 2155.";

  if (!validId(values.positionId)) errors.positionId = "Choose a position title.";

  const grade = Number(values.salaryGrade);
  if (!Number.isInteger(grade) || grade < 1 || grade > 127)
    errors.salaryGrade = "Salary grade must be between 1 and 127.";

  for (const [key, label] of OPTIONAL_IDS) {
    if (!isEmpty(values[key]) && !validId(values[key]))
      errors[key] = `Choose a valid ${label}.`;
  }

  return errors;
}

export function buildPositionEditPayload(values = {}) {
  const payload = {
    itemNumber: String(values.itemNumber ?? "").trim(),
    plantillaYear: String(values.plantillaYear ?? "").trim(),
    positionId: Number(values.positionId),
    salaryGrade: Number(values.salaryGrade),
  };
  for (const [key] of OPTIONAL_IDS) {
    payload[key] = nullableId(values[key]);
  }
  return payload;
}
