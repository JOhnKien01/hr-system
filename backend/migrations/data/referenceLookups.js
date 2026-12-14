// Reference lookups that every install must have.
//
// These are the short code lists the application depends on (area types,
// contract employment types, employment statuses, position levels). They are
// NOT office data: offices, positions, plantilla items, places of assignment,
// area codes, PPAs and eligibilities are created in the office and must never
// be shipped or overwritten by a release.
//
// migrate_reference_lookups.js applies this file on every upgrade, so a row
// added here reaches existing installs. rules:
//   - add a row to BOTH this file and installer/mysql/seed.sql (a brand new
//     database is imported from seed.sql; this file then finds the rows and
//     changes nothing);
//   - never remove a row here to delete it from the database - the migration
//     only inserts and updates;
//   - the first column is the primary key and is never updated.
//
// Shape: { table, columns: [...], rows: [[...]] }

const lookups = [
  {
    table: 'area_type_code',
    columns: ['area_type_id', 'area_initial', 'area_type_name'],
    rows: [
      [1, 'R', 'Region'],
      [2, 'P', 'Province'],
      [3, 'D', 'District'],
      [4, 'M', 'Municipality'],
      [5, 'F', 'Foreign Post'],
    ],
  },
  {
    table: 'contract_employment_types',
    columns: ['contract_employment_type_id', 'type_name'],
    rows: [
      [1, 'Job Order'],
      [2, 'Contract of Service'],
    ],
  },
  {
    // The same initial appears twice (C for Contractual and Casual), so the
    // numeric id is the key.
    table: 'employment_statuses',
    columns: ['employment_status_id', 'status_initial', 'status_name'],
    rows: [
      [1, 'P', 'Permanent'],
      [2, 'PA', 'Presidential Appointment'],
      [3, 'T', 'Temporary'],
      [6, 'C', 'Contractual'],
      [7, 'C', 'Casual'],
      [8, 'CO', 'Coterminous'],
    ],
  },
  {
    table: 'position_level',
    columns: ['position_level_id', 'position_level_initial', 'position_level_name'],
    rows: [
      [1, 'K', 'Key'],
      [2, 'T', 'Technical'],
      [3, 'S', 'Support to Technical'],
      [4, 'A', 'Administrative'],
    ],
  },
];

module.exports = { lookups };
