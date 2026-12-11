// The Export menu's model: four categories, the formats each one supports.
//
// The page attaches the handlers; this module owns the labels, the
// descriptions and the availability rules.

/**
 * The four export categories of the Employees page.
 *
 * `scopeNote` describes what will be exported ("48 active employees",
 * "12 of 48 active employees", "3 selected employees"). The Service Record and
 * Leave Record forms are single-employee documents, so those categories are
 * only available when exactly one employee is in scope.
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
      label: "Employee Data Only",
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
      label: "Full Employee Data",
      description: `Every available field of the ${scopeNote}`,
      items: [
        {
          key: "pdf",
          label: "PDF",
          hint: "Section-based report per employee",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "Profile documents, one sheet per employee",
        },
      ],
    },
    {
      id: "service",
      label: "Service Records",
      description: serviceRecordAvailable
        ? "Official Service Record form for the selected employee only"
        : "Tick one employee's checkbox to export their Service Record",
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
        ? "Official Leave Record form for the selected employee only"
        : "Tick one employee's checkbox to export their Leave Record",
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
