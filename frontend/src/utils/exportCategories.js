// The Export menu's model: three categories, the formats each one supports.
//
// The page attaches the handlers; this module owns the labels, the
// descriptions and the availability rules.

/**
 * The three export categories of the Employees page.
 *
 * `scopeNote` describes what will be exported ("48 active employees",
 * "12 of 48 active employees", "3 selected employees"). The Service Record
 * form is a single-employee document, so its category is only available when
 * exactly one employee is in scope.
 *
 * The categories are what the menu offers; the formats are what the preview
 * card offers once a category is picked.
 */
export function buildExportCategories({ scopeNote, serviceRecordAvailable }) {
  return [
    {
      id: "core",
      label: "Employee Data Only",
      description: `Compact roster of the ${scopeNote}`,
      items: [
        {
          key: "csv",
          label: "CSV",
          hint: "One row per employee, template header",
        },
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
          key: "csv",
          label: "CSV",
          hint: "All fields, one row per employee",
        },
        {
          key: "pdf",
          label: "PDF",
          hint: "Section-based report per employee",
        },
        {
          key: "xlsx",
          label: "XLSX",
          hint: "All fields grouped by section, filters & freeze",
        },
      ],
    },
    {
      id: "service",
      label: "Service Records",
      description: serviceRecordAvailable
        ? "Official Service Record form for the selected employee only"
        : "Select a single employee to export their Service Record",
      disabled: !serviceRecordAvailable,
      items: [
        {
          key: "csv",
          label: "CSV",
          hint: "Service record rows, template column layout",
        },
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
  ];
}
