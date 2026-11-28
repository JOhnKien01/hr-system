/*
 * Adapters between the Position History API and the display components.
 *
 * The backend is authoritative: it returns `employeeName`, `inclusiveFrom`,
 * `inclusiveTo` and `source`, while the table/form components use the older
 * `fullName`, `startDate`, `endDate` and `type` names.
 */

const text = (value) => (value === null || value === undefined ? "" : String(value));

export function mapPositionForDisplay(position = {}) {
  return {
    ...position,
    occupancy: position.positionStatus || "Vacant",
    officeAssignment: [position.operatingUnit, position.placeName]
      .filter(Boolean)
      .join(" · "),
    employmentStatus:
      position.currentEmployee?.employmentStatus || position.assignmentStatus || "Not recorded",
    positionStatus: position.positionStatus || "Vacant",
  };
}

export function mapHoldersForDisplay(holders = [], position = {}) {
  return holders.map((holder, index) => {
    const manual = holder.source === "manual";
    const current = Boolean(holder.isCurrent);

    return {
      id:
        holder.manualHolderId != null
          ? `manual-${holder.manualHolderId}`
          : holder.personnelId != null
            ? `employee-${holder.personnelId}-${index}`
            : `holder-${index}`,
      manualHolderId: holder.manualHolderId ?? null,
      holderName: text(holder.employeeName),
      fullName: text(holder.employeeName),
      positionTitle: text(holder.positionTitle || holder.designation || position.positionTitle),
      employmentStatus: text(holder.employmentStatus || holder.appointmentPeriod || "Not recorded"),
      appointmentPeriod: text(holder.appointmentPeriod),
      plantillaItemNumber: text(holder.plantillaItemNumber || position.itemNumber),
      positionId: text(holder.positionId),
      officeAssignment: text(holder.officeAssignment),
      startDate: text(holder.inclusiveFrom),
      endDate: text(holder.inclusiveTo),
      remarks: text(holder.remarks),
      type: current ? "current" : "previous",
      source: manual ? "Manual / Historical Record" : current ? "Employee Record" : "Service Record",
      canEdit: holder.canEdit === true,
      confidence: text(holder.confidence),
      matchBasis: text(holder.matchBasis),
    };
  });
}
