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
      firstName: text(holder.firstName),
      middleName: text(holder.middleName),
      lastName: text(holder.lastName),
      suffixName: text(holder.suffixName),
      positionTitle: text(holder.positionTitle || holder.designation || position.positionTitle),
      employmentStatus: text(holder.employmentStatus || "Not recorded"),
      plantillaItemNumber: text(holder.plantillaItemNumber || position.itemNumber),
      positionId: text(holder.positionId),
      officeAssignment: text(holder.officeAssignment || [position.operatingUnit, position.placeName].filter(Boolean).join(" · ")),
      startDate: text(holder.inclusiveFrom),
      endDate: text(holder.inclusiveTo),
      type: current ? "current" : "previous",
      source: manual ? "Manually Recorded" : current ? "Employee Record" : "Service Record",
      archived: holder.archived === true,
      canEdit: holder.canEdit === true,
      confidence: text(holder.confidence),
      matchBasis: text(holder.matchBasis),
    };
  });
}
