// The Export menu's model: four categories, the formats each one supports.
//
// The page attaches the handlers; this module owns the labels, the
// descriptions and the availability rules.

/**
 * The four export categories of the Employees page.
 *
 * `scopeNote` describes what will be exported ("48 active employees",
 * "12 of 48 active employees", "3 selected employees"). The Service Record and
 * Leave Record categories write one form per employee in scope, so they are
 * available whenever the scope is not empty.
 *
 * The categories are what the menu offers; the formats are what the preview
 * card offers once a category is picked.
 */
export function buildExportCategories({
  scopeNote,
  serviceRecordAvailable,
  leaveRecordAvailable,
}) {
  return [
    {
      id: "core",
      label: "Summary of Plantilla Employee",
      description: `Compact roster of the ${scopeNote}`,
      items: [
        {
          key: "pdf",
          label: "PDF",
          hint: "Roster table, landscape",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "Official fixed-width template, filters & freeze",
        },
      ],
    },
    {
      id: "full",
      label: "Full Plantilla Employee Data",
      description: `Every available field of the ${scopeNote}`,
      items: [
        {
          key: "pdf",
          label: "PDF",
          hint: "Full data summary, one row per employee",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "Full data summary, one row per employee",
        },
      ],
    },
    {
      id: "service",
      label: "Service Records",
      description: serviceRecordAvailable
        ? "Official Service Record form for each employee in scope"
        : "No employees in scope to export",
      disabled: !serviceRecordAvailable,
      items: [
        {
          key: "pdf",
          label: "PDF",
          hint: "Service record history",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "Official Service Record template",
        },
      ],
    },
    {
      id: "leave",
      label: "Leave Records",
      description: leaveRecordAvailable
        ? "Official Leave Record form for each employee in scope"
        : "No employees in scope to export",
      disabled: !leaveRecordAvailable,
      items: [
        {
          key: "pdf",
          label: "PDF",
          hint: "Leave ledger with certification",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "Official Leave Record template",
        },
      ],
    },
  ];
}
