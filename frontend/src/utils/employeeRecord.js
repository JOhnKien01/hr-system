// Helpers that read values off an employee record.
//
// The export modules (CSV / PDF / XLSX) each render the record differently
// but must read it the same way, so the record's odd shapes live here.

/**
 * The employee record carries the employee's latest suspension as a list (the
 * API normalizes the single row into an array). The flat export fields read
 * the first entry; a record without a suspension returns null.
 */
export function latestSuspension(employee) {
  const value = employee?.suspension;
  const first = Array.isArray(value) ? value[0] : value;
  return first && typeof first === "object" ? first : null;
}

/**
 * The plantilla/assignment draft built from one employee detail row.
 *
 * Every field the Plantilla Information card and the promotion baseline read
 * comes from the SAME freshly fetched employee row, so a promotion can never
 * leave part of the draft (item number, position, grade, step, area, unit,
 * place, P/P/A) pointing at the previous assignment. Missing values become
 * empty strings — the card renders its shared placeholder for those.
 */
export function plantillaFromEmployee(employee) {
  return {
    plantillaId: employee?.plantilla_id || "",
    step: employee?.step || "",
    positionTitle: employee?.position_title || "",
    salaryGrade: employee?.salary_grade || "",
    area: employee?.area_name || "",
    areaType: employee?.area_type_name || "",
    positionLevel: employee?.position_level_name || "",
    ppaAttribution: employee?.p_pa_attribute || "",
    operatingUnit: employee?.operating_unit_name || "",
    placeOfAssignment: employee?.place_name || "",
  };
}
