import { useEffect, useMemo, useState } from "react";
import {
  X,
  UserRound,
  ArrowUp,
} from "lucide-react";

import "../styles/components/Promote.css";
import { getDropdownOptions } from "../api/employeeApi";

export default function PromoteForm({
  employee,
  onClose,
  onSubmit,
}) {
  const [dropdowns, setDropdowns] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const [promotionType, setPromotionType] =
    useState("same-position");

  /* =========================================================
     HELPERS
  ========================================================= */

  const getValue = (...values) => {
    return (
      values.find(
        (value) =>
          value !== undefined &&
          value !== null &&
          value !== ""
      ) ?? ""
    );
  };

  /* =========================================================
     EMPLOYEE VALUES
  ========================================================= */

  const getEmployeeId = () =>
    getValue(
      employee?.employee_id,
      employee?.id
    );

  const getEmployeeName = () =>
    getValue(
      employee?.full_name,
      employee?.fullName,
      [
        employee?.first_name,
        employee?.middle_name,
        employee?.last_name,
      ]
        .filter(Boolean)
        .join(" ")
    );

  const getEmployeePlantillaId = () =>
    getValue(
      employee?.plantilla_id,
      employee?.plantillaId
    );

  const getEmployeePlantillaItemNumber = () =>
    getValue(
      employee?.plantilla_item_no,
      employee?.plantillaNo,
      employee?.plantilla_item_number,
      employee?.item_number,
      employee?.itemSequence
    );

  const getEmployeePositionTitle = () =>
    getValue(
      employee?.position_title,
      employee?.position_title_name,
      employee?.position_name,
      employee?.positionTitle,
      employee?.position
    );

  const getEmployeeSalaryGrade = () =>
    getValue(
      employee?.salary_grade,
      employee?.salary_grade_value,
      employee?.salaryGrade
    );

  const getEmployeeStep = () =>
    getValue(
      employee?.step
    );

  const getEmployeeOriginalAppointmentDate = () =>
    getValue(
      employee?.origin_appointment,
      employee?.date_of_original_appointment,
      employee?.original_appointment_date,
      employee?.originalAppointmentDate
    );

  const getEmployeeLastPromotionDate = () =>
    getValue(
      employee?.last_promotion,
      employee?.date_of_last_promotion,
      employee?.lastPromotionDate
    );

  const getEmployeeEmploymentStatus = () =>
    getValue(
      employee?.employment_status_name,
      employee?.employment_status,
      employee?.appointment_status,
      employee?.appointmentStatus,
      employee?.status
    );

  const getEmployeePlaceName = () =>
    getValue(
      employee?.place_name,
      employee?.place_of_assignment_name,
      employee?.place_of_assignment,
      employee?.placeOfAssignment
    );

  const getEmployeeOperatingUnitName = () =>
    getValue(
      employee?.operating_unit_name,
      employee?.operating_unit,
      employee?.operatingUnit
    );

  const getEmployeePpaAttribution = () =>
    getValue(
      employee?.p_pa_attribute,
      employee?.ppa_attribution,
      employee?.ppaAttribution,
      employee?.p_p_a_attribution
    );

  /* =========================================================
     PLANTILLA HELPERS
  ========================================================= */

  const getPlantillaId = (item) =>
    getValue(
      item?.plantilla_id,
      item?.plantillaId
    );

  const getPlantillaItemNumber = (item) =>
    getValue(
      item?.plantilla_item_no,
      item?.item_number,
      item?.plantilla_item_number,
      item?.plantillaNo,
      item?.itemSequence
    );

  const getPositionTitle = (item) =>
    getValue(
      item?.position_title,
      item?.position_title_name,
      item?.position_name,
      item?.positionTitle,
      item?.position
    );

  const getPositionId = (item) =>
    getValue(
      item?.position_id,
      item?.positionId
    );

  const getSalaryGrade = (item) =>
    getValue(
      item?.salary_grade,
      item?.salary_grade_value,
      item?.salaryGrade
    );

  const getType = (item) =>
    getValue(
      item?.area_type_name,
      item?.area_type,
      item?.area_type_code,
      item?.type,
      item?.position_type,
      item?.areaType
    );

  const getLevel = (item) =>
    getValue(
      item?.position_level_name,
      item?.position_level,
      item?.position_level_code,
      item?.level,
      item?.positionLevel
    );

  const getPlaceOfAssignment = (item) =>
    getValue(
      item?.place_id,
      item?.place_of_assignment_id,
      item?.place_name,
      item?.place_of_assignment,
      item?.placeOfAssignment
    );

  const getOperatingUnit = (item) =>
    getValue(
      item?.operating_unit_id,
      item?.operating_unit,
      item?.operatingUnit
    );

  /* =========================================================
     FORM DATA
  ========================================================= */

  const createInitialFormData = () => ({
    plantillaId: getEmployeePlantillaId(),

    positionId: getValue(
      employee?.position_id,
      employee?.positionId
    ),

    itemSequence:
      getEmployeePlantillaItemNumber(),

    itemYear: getValue(
      employee?.item_year,
      employee?.plantilla_year
    ),

    areaCode: getValue(
      employee?.area_code
    ),

    salaryGrade:
      getEmployeeSalaryGrade(),

    areaType: getValue(
      employee?.area_type_name,
      employee?.area_type,
      employee?.area_type_code,
      employee?.areaType
    ),

    positionLevel: getValue(
      employee?.position_level_name,
      employee?.position_level,
      employee?.position_level_code,
      employee?.positionLevel
    ),

    step:
      getEmployeeStep(),

    ppaAttribution:
      getEmployeePpaAttribution(),

    operatingUnit:
      getValue(
        employee?.operating_unit_id,
        employee?.operatingUnit
      ),

    placeOfAssignment:
      getValue(
        employee?.place_id,
        employee?.place_of_assignment_id,
        employee?.placeOfAssignment
      ),

    originalAppointmentDate:
      getEmployeeOriginalAppointmentDate(),

    lastPromotionDate:
      getEmployeeLastPromotionDate(),

    employmentStatus:
      getEmployeeEmploymentStatus(),
  });

  const [formData, setFormData] =
    useState(createInitialFormData);

  /* =========================================================
     LOAD DROPDOWNS
  ========================================================= */

  useEffect(() => {
    let cancelled = false;

    async function loadDropdowns() {
      try {
        const options =
          await getDropdownOptions();

        if (!cancelled) {
          setDropdowns(options);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            "Failed to load promotion options: " +
              err.message
          );
        }
      }
    }

    loadDropdowns();

    return () => {
      cancelled = true;
    };
  }, []);

  /* =========================================================
     PLANTILLA ITEMS
  ========================================================= */

  const plantillaItems =
    dropdowns?.vacantPlantillaItems || [];

  /* =========================================================
     SELECTED PLANTILLA
  ========================================================= */

  const selectedPlantilla = useMemo(() => {
    if (!formData.plantillaId) {
      return null;
    }

    return (
      plantillaItems.find(
        (item) =>
          String(
            getPlantillaId(item)
          ) ===
          String(formData.plantillaId)
      ) || null
    );
  }, [
    formData.plantillaId,
    plantillaItems,
  ]);

  /* =========================================================
     PLACE / OPERATING UNIT DISPLAY
  ========================================================= */

  const getPlaceName = (placeValue) => {
    if (!placeValue) {
      return "";
    }

    const place =
      dropdowns?.placesOfAssignment?.find(
        (item) =>
          String(item.place_id) ===
          String(placeValue)
      );

    return getValue(
      place?.place_name,
      place?.name,
      place?.place_id,
      placeValue
    );
  };

  const getOperatingUnitName = (unitValue) => {
    if (!unitValue) {
      return "";
    }

    const unit =
      dropdowns?.operatingUnits?.find(
        (item) =>
          String(
            item.operating_unit_id
          ) ===
          String(unitValue)
      );

    return getValue(
      unit?.operating_unit_name,
      unit?.name,
      unit?.operating_unit_id,
      unitValue
    );
  };

  /* =========================================================
     FIELD CHANGE
  ========================================================= */

  const handleChange = (
    field,
    value
  ) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError(null);
  };

  /* =========================================================
     PLANTILLA SELECT
  ========================================================= */

  const handlePlantillaSelect = (
    value
  ) => {
    if (!value) {
      setFormData((previous) => ({
        ...previous,

        plantillaId: "",
        positionId: "",
        itemSequence: "",
        itemYear: "",
        areaCode: "",
        salaryGrade: "",
        areaType: "",
        positionLevel: "",

        placeOfAssignment: "",
        operatingUnit: "",

        ppaAttribution:
          getEmployeePpaAttribution(),

        // New position always starts at Step 1
        step: "1",
      }));

      setError(null);
      return;
    }

    const selectedItem =
      plantillaItems.find(
        (item) =>
          String(
            getPlantillaId(item)
          ) ===
          String(value)
      );

    if (!selectedItem) {
      setError(
        "The selected Plantilla Item could not be found."
      );
      return;
    }

    setFormData((previous) => ({
      ...previous,

      plantillaId:
        getPlantillaId(
          selectedItem
        ) || value,

      positionId:
        getPositionId(
          selectedItem
        ),

      itemSequence:
        getPlantillaItemNumber(
          selectedItem
        ),

      itemYear:
        getValue(
          selectedItem?.plantilla_year,
          selectedItem?.item_year
        ),

      areaCode:
        getValue(
          selectedItem?.area_code
        ),

      salaryGrade:
        getSalaryGrade(
          selectedItem
        ),

      areaType:
        getType(
          selectedItem
        ),

      positionLevel:
        getLevel(
          selectedItem
        ),

      // Automatically start new position at Step 1
      step: "1",

      placeOfAssignment:
        getValue(
          selectedItem?.place_id,
          selectedItem?.place_of_assignment_id
        ),

      operatingUnit:
        getValue(
          selectedItem?.operating_unit_id
        ),

      ppaAttribution:
        getEmployeePpaAttribution(),
    }));

    setError(null);
  };

  /* =========================================================
     PROMOTION TYPE
  ========================================================= */

  const handlePromotionTypeChange = (
    type
  ) => {
    setPromotionType(type);
    setError(null);

    if (
      type === "same-position"
    ) {
      setFormData(
        createInitialFormData()
      );

      return;
    }

    setFormData({
      plantillaId: "",

      positionId: "",
      itemSequence: "",
      itemYear: "",
      areaCode: "",

      salaryGrade: "",
      areaType: "",
      positionLevel: "",

      // New position automatically starts at Step 1
      step: "1",

      ppaAttribution:
        getEmployeePpaAttribution(),

      operatingUnit: "",
      placeOfAssignment: "",

      originalAppointmentDate:
        getEmployeeOriginalAppointmentDate(),

      lastPromotionDate: "",

      employmentStatus:
        getEmployeeEmploymentStatus(),
    });
  };

  /* =========================================================
     SUBMIT
  ========================================================= */

  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();

    setError(null);

    if (!formData.step) {
      setError(
        "Please select a Step."
      );
      return;
    }

    if (!formData.lastPromotionDate) {
      setError(
        "Please select the Date of Last Promotion."
      );
      return;
    }

    if (
      promotionType ===
        "new-position" &&
      !formData.plantillaId
    ) {
      setError(
        "Please select a Plantilla Item Number."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      await onSubmit({
        employeeId:
          getEmployeeId(),

        employeeName:
          getEmployeeName(),

        promotionType,

        isSamePosition:
          promotionType ===
          "same-position",

        isNewPosition:
          promotionType ===
          "new-position",

        currentPlantillaItemNo:
          getEmployeePlantillaItemNumber(),

        currentPlantillaId:
          getEmployeePlantillaId(),

        currentPositionTitle:
          getEmployeePositionTitle(),

        currentSalaryGrade:
          getEmployeeSalaryGrade(),

        currentStep:
          getEmployeeStep(),

        plantillaId:
          formData.plantillaId,

        positionId:
          formData.positionId,

        itemSequence:
          formData.itemSequence,

        itemYear:
          formData.itemYear,

        areaCode:
          formData.areaCode,

        salaryGrade:
          formData.salaryGrade,

        areaType:
          formData.areaType,

        positionLevel:
          formData.positionLevel,

        step:
          formData.step,

        ppaAttribution:
          formData.ppaAttribution,

        operatingUnit:
          formData.operatingUnit,

        placeOfAssignment:
          formData.placeOfAssignment,

        originalAppointmentDate:
          formData.originalAppointmentDate,

        lastPromotionDate:
          formData.lastPromotionDate,

        employmentStatus:
          formData.employmentStatus,

        promotionDate:
          formData.lastPromotionDate,

        appointmentStatus:
          formData.employmentStatus,
      });

      onClose();
    } catch (err) {
      setError(
        err.message ||
          "Failed to promote employee."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  /* =========================================================
     CURRENT INFORMATION
  ========================================================= */

  const currentPlantillaItem =
    getEmployeePlantillaItemNumber() ||
    "—";

  const currentPosition =
    getEmployeePositionTitle() ||
    "—";

  const currentSalaryGrade =
    getEmployeeSalaryGrade() ||
    "—";

  const currentStep =
    getEmployeeStep() ||
    "—";

  /* =========================================================
     LOADING
  ========================================================= */

  if (!dropdowns) {
    return (
      <div className="promote-overlay">
        <div className="promote-modal">
          <div className="promote-loading">
            Loading promotion form...
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className="promote-overlay">
      <div className="promote-modal">

        {/* HEADER */}

        <div className="promote-header">

          <div className="promote-header-content">

            <h2>
              Promote Employee
            </h2>

            <p>
              Update the employee's position,
              plantilla, assignment, and
              appointment information.
            </p>

          </div>

          <button
            type="button"
            className="promote-close-button"
            onClick={onClose}
            disabled={isSubmitting}
          >
            <X size={20} />
          </button>

        </div>

        {/* BODY */}

        <div className="promote-modal-body">

          {/* EMPLOYEE */}

          <div className="promote-employee">

            <div className="promote-employee-icon">
              <UserRound size={22} />
            </div>

            <div className="promote-employee-info">

              <span>
                Employee
              </span>

              <strong>
                {getEmployeeName() || "—"}
              </strong>

            </div>

          </div>

          {/* CURRENT INFORMATION */}

          <div className="promote-section">

            <div className="promote-section-header">
              <h3>
                Current Information
              </h3>
            </div>

            <div className="promote-current">

              <div>
                <span>
                  Plantilla Item Number
                </span>

                <strong>
                  {currentPlantillaItem}
                </strong>
              </div>

              <div>
                <span>
                  Position Title
                </span>

                <strong>
                  {currentPosition}
                </strong>
              </div>

              <div>
                <span>
                  Salary Grade
                </span>

                <strong>
                  {currentSalaryGrade}
                </strong>
              </div>

              <div>
                <span>
                  Step
                </span>

                <strong>
                  {currentStep}
                </strong>
              </div>

            </div>

          </div>

          {/* PROMOTION TYPE */}

          <div className="promote-section">

            <div className="promote-section-header">

              <div>
                <h3>
                  Promotion Type
                </h3>

                <p className="promote-section-description">
                  Choose whether the employee
                  will remain in the same
                  position or move to another
                  plantilla position.
                </p>
              </div>

            </div>

            <div className="promote-type-buttons">

              <button
                type="button"
                className={`promote-type-button ${
                  promotionType ===
                  "same-position"
                    ? "active"
                    : ""
                }`}
                onClick={() =>
                  handlePromotionTypeChange(
                    "same-position"
                  )
                }
                disabled={isSubmitting}
              >
                Promote in Same Position
              </button>

              <button
                type="button"
                className={`promote-type-button ${
                  promotionType ===
                  "new-position"
                    ? "active"
                    : ""
                }`}
                onClick={() =>
                  handlePromotionTypeChange(
                    "new-position"
                  )
                }
                disabled={isSubmitting}
              >
                Promote to New Position
              </button>

            </div>

          </div>

          {/* FORM */}

          <form
            className="promote-form"
            onSubmit={handleSubmit}
          >

            {/* =================================================
                SAME POSITION
            ================================================= */}

            {promotionType ===
              "same-position" && (
              <>

                <div className="promote-section">

                  <div className="promote-section-header">

                    <div>
                      <h3>
                        Promotion Information
                      </h3>

                      <p className="promote-section-description">
                        The employee will remain
                        under the same Plantilla
                        Item Number. Only the
                        Step and Date of Last
                        Promotion will change.
                      </p>
                    </div>

                  </div>

                  <div className="promote-grid">

                    <div className="promote-field">

                      <label>
                        Plantilla Item Number
                      </label>

                      <input
                        type="text"
                        value={
                          currentPlantillaItem
                        }
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Position Title
                      </label>

                      <input
                        type="text"
                        value={
                          currentPosition
                        }
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        New Step
                      </label>

                      <input
                        type="number"
                        min="1"
                        max="8"
                        value={
                          formData.step
                        }
                        onChange={(e) =>
                          handleChange(
                            "step",
                            e.target.value
                          )
                        }
                        required
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Date of Original Appointment
                      </label>

                      <input
                        type="date"
                        value={
                          formData.originalAppointmentDate ||
                          ""
                        }
                        onChange={(e) =>
                          handleChange(
                            "originalAppointmentDate",
                            e.target.value
                          )
                        }
                        required
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Date of Last Promotion
                      </label>

                      <input
                        type="date"
                        value={
                          formData.lastPromotionDate
                        }
                        onChange={(e) =>
                          handleChange(
                            "lastPromotionDate",
                            e.target.value
                          )
                        }
                        required
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Employment Status
                      </label>

                      <select
                        value={
                          formData.employmentStatus ||
                          ""
                        }
                        onChange={(e) =>
                          handleChange(
                            "employmentStatus",
                            e.target.value
                          )
                        }
                        required
                      >
                        <option value="">
                          Select Employment Status
                        </option>
                        {(dropdowns?.employmentStatuses || []).map(
                          (status) => (
                            <option
                              key={
                                status.employment_status_code
                              }
                              value={
                                status.employment_status_name
                              }
                            >
                              {
                                status.employment_status_name
                              }
                            </option>
                          )
                        )}
                      </select>

                    </div>

                  </div>

                </div>

              </>
            )}

            {/* =================================================
                NEW POSITION
            ================================================= */}

            {promotionType ===
              "new-position" && (
              <>

                {/* PLANTILLA */}

                <div className="promote-section">

                  <div className="promote-section-header">

                    <div>
                      <h3>
                        Plantilla Information
                      </h3>

                      <p className="promote-section-description">
                        Select the Plantilla Item
                        Number. The connected
                        position information will
                        automatically be filled.
                      </p>
                    </div>

                  </div>

                  <div className="promote-field promote-full-width">

                    <label>
                      Plantilla Item Number
                    </label>

                    <select
                      value={
                        formData.plantillaId
                      }
                      onChange={(e) =>
                        handlePlantillaSelect(
                          e.target.value
                        )
                      }
                      required
                    >

                      <option value="">
                        Select Plantilla Item Number
                      </option>

                      {plantillaItems.map(
                        (item) => (
                          <option
                            key={
                              getPlantillaId(item)
                            }
                            value={
                              getPlantillaId(item)
                            }
                          >
                            {[
                              item?.office_code,
                              item?.position_code,
                              item?.item_number,
                              item?.plantilla_year,
                            ]
                              .filter(Boolean)
                              .join("-") ||
                              getPlantillaItemNumber(
                                item
                              )}
                          </option>
                        )
                      )}

                    </select>

                    <small>
                      Selecting a Plantilla Item
                      automatically determines
                      its position and assignment.
                    </small>

                  </div>

                  <div className="promote-grid">

                    <div className="promote-field">

                      <label>
                        Position Title
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getPositionTitle(
                                selectedPlantilla
                              ) || "—"
                            : "—"
                        }
                        placeholder="Select a Plantilla Item Number"
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Salary Grade
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getSalaryGrade(
                                selectedPlantilla
                              ) || "—"
                            : "—"
                        }
                        readOnly
                      />

                    </div>

                    {/* STEP IS AUTOMATICALLY 1 */}

                    <div className="promote-field">

                      <label>
                        Step
                      </label>

                      <input
                        type="number"
                        value="1"
                        readOnly
                      />

                      <small>
                        New positions automatically
                        start at Step 1.
                      </small>

                    </div>

                    <div className="promote-field">

                      <label>
                        Type
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getType(
                                selectedPlantilla
                              ) || "—"
                            : "—"
                        }
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Level
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getLevel(
                                selectedPlantilla
                              ) || "—"
                            : "—"
                        }
                        readOnly
                      />

                    </div>

                  </div>

                </div>

                {/* ASSIGNMENT */}

                <div className="promote-section">

                  <div className="promote-section-header">

                    <div>
                      <h3>
                        Assignment
                      </h3>

                      <p className="promote-section-description">
                        Assignment information is
                        connected to the selected
                        Plantilla Item Number.
                      </p>
                    </div>

                  </div>

                  <div className="promote-grid">

                    <div className="promote-field">

                      <label>
                        Place of Assignment
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getPlaceName(
                                getPlaceOfAssignment(
                                  selectedPlantilla
                                )
                              ) || "—"
                            : "—"
                        }
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Operating Unit
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getOperatingUnitName(
                                getOperatingUnit(
                                  selectedPlantilla
                                )
                              ) || "—"
                            : "—"
                        }
                        readOnly
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        P/P/A Attribution
                      </label>

                      <select
                        value={
                          formData.ppaAttribution ||
                          ""
                        }
                        onChange={(e) =>
                          handleChange(
                            "ppaAttribution",
                            e.target.value
                          )
                        }
                        required
                      >
                        <option value="">
                          Select P/P/A Attribution
                        </option>
                        {[
                          {
                            value:
                              "100000100001000",
                            label:
                              "100000100001000",
                          },
                          {
                            value:
                              "330100100001000",
                            label:
                              "330100100001000",
                          },
                        ].map((option) => (
                          <option
                            key={option.value}
                            value={option.value}
                          >
                            {option.label}
                          </option>
                        ))}
                      </select>

                    </div>

                  </div>

                </div>

                {/* APPOINTMENT */}

                <div className="promote-section">

                  <div className="promote-section-header">

                    <div>
                      <h3>
                        Appointment Information
                      </h3>
                    </div>

                  </div>

                  <div className="promote-grid">

                    <div className="promote-field">

                      <label>
                        Date of Original Appointment
                      </label>

                      <input
                        type="date"
                        value={
                          formData.originalAppointmentDate ||
                          ""
                        }
                        onChange={(e) =>
                          handleChange(
                            "originalAppointmentDate",
                            e.target.value
                          )
                        }
                        required
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Date of Last Promotion
                      </label>

                      <input
                        type="date"
                        value={
                          formData.lastPromotionDate
                        }
                        onChange={(e) =>
                          handleChange(
                            "lastPromotionDate",
                            e.target.value
                          )
                        }
                        required
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Employment Status
                      </label>

                      <select
                        value={
                          formData.employmentStatus ||
                          ""
                        }
                        onChange={(e) =>
                          handleChange(
                            "employmentStatus",
                            e.target.value
                          )
                        }
                        required
                      >
                        <option value="">
                          Select Employment Status
                        </option>
                        {(dropdowns?.employmentStatuses || []).map(
                          (status) => (
                            <option
                              key={
                                status.employment_status_code
                              }
                              value={
                                status.employment_status_name
                              }
                            >
                              {
                                status.employment_status_name
                              }
                            </option>
                          )
                        )}
                      </select>

                    </div>

                  </div>

                </div>

              </>
            )}

            {/* ERROR */}

            {error && (
              <div className="promote-error">
                {error}
              </div>
            )}

            {/* ACTIONS */}

            <div className="promote-actions">

              <button
                type="button"
                className="promote-cancel"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="promote-submit"
                disabled={isSubmitting}
              >
                <ArrowUp size={18} />

                {isSubmitting
                  ? "Promoting..."
                  : "Promote Employee"}
              </button>

            </div>

          </form>

        </div>
      </div>
    </div>
  );
}