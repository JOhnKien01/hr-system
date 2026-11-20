/*
 * Frontend-only mock data for the redesigned Position Title History detail page.
 *
 * The page currently renders this module instead of calling the backend. When
 * the UI is connected, the same shape can come from the existing
 * `GET /positions/history/:plantillaId` response (position + holders) without
 * redesigning the page — every component reads only these fields.
 */

export const EMPLOYMENT_STATUS_OPTIONS = [
  "Permanent",
  "Temporary",
  "Casual",
  "Contractual",
  "Coterminous",
  "COS",
  "Job Order",
];

export const MOCK_POSITION_HISTORY = {
  position: {
    itemNumber: "OSec-DOTrB-ADMIN-AI-001",
    positionTitle: "ADMINISTRATIVE AIDE I, EO 366",
    occupancy: "Occupied",
    officeAssignment: "Confederation Administrative Region (DOTr - CAR)",
    salaryGrade: 1,
    employmentStatus: "Permanent",
    positionStatus: "Active",
  },
  holders: [
    {
      id: "employee-record-current",
      fullName: "TEST TEST TEST",
      positionTitle: "ADMINISTRATIVE AIDE I, EO 366",
      employmentStatus: "Permanent",
      startDate: "2023-01-01",
      endDate: "",
      remarks: "Current position holder",
      // "current" records are detected from employee data and are never
      // editable or deletable from this page.
      type: "current",
      source: "Employee Record",
    },
    {
      id: "manual-historical-1",
      fullName: "DARIO CASTRO DULAY",
      positionTitle: "ADMINISTRATIVE AIDE I, EO 366",
      employmentStatus: "Permanent",
      startDate: "2021-11-02",
      endDate: "2022-12-31",
      remarks: "Promoted to a higher position",
      type: "previous",
      source: "Manual / Historical Record",
    },
  ],
};
