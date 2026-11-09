import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import useDropdown from "../hooks/useDropdown";
import { X, UserRound, ArrowUp, ChevronDown } from "lucide-react";
import { cleanDisplayLabel } from "../utils/display";
import { formatDisplayDate } from "../utils/date";

import "../styles/components/Promote.css";
import { getDropdownOptions } from "../api/employeeApi";
import DatePicker from "../components/DatePicker";
import { ComboField } from "./FormFields";
import ConfirmDialog from "./ConfirmDialog";
import LoadStateMessage from "./LoadStateMessage";

// Read-only value display for fields the form fills in automatically
// (position title, salary grade, etc.). Rendered as a plain value block
// instead of a disabled-looking input so HR can tell editable fields
// apart from auto-populated ones at a glance.
function AutoField({ value, title }) {
  return (
    <div
      className={"promote-readonly-value" + (value ? "" : " is-empty")}
      title={title || "Automatically populated from the selected Plantilla item."}
    >
      {value || "—"}
    </div>
  );
}

// Steps offered for a same-position / step-increment promotion.
const STEP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

// Salary bound mirrors the backend service_record.salary DECIMAL(12,2)
// column as a sensible business cap (and the backend validator).
const MAX_SALARY = 99999999.99;

// Keeps only digits, commas, and a single decimal point, and caps the
// length so absurd values like 9999999999999999999999999999 are impossible.
const sanitizeSalaryInput = (raw) => {
  let cleaned = String(raw ?? "")
    .replace(/[^\d,.]/g, "")
    .replace(/(\..*)\./g, "$1");
  if (cleaned.length > 13) cleaned = cleaned.slice(0, 13);
  return cleaned;
};

const salaryAmount = (value) => {
  const text = String(value ?? "").replace(/,/g, "").trim();
  return Number(text);
};

const salaryLimitMessage = (value) => {
  const amount = salaryAmount(value);
  if (value && Number.isFinite(amount) && amount > MAX_SALARY) {
    return "Salary must be at most 99,999,999.99.";
  }
  return "";
};

// Display-only currency formatting for the step-up before/after preview.
const formatSalaryAmount = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return `₱${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

// Type-to-filter searchable combo field for Plantilla Item Number — mirrors
// the search behavior of PlantillaComboField used in AddForm, restyled to
// match Promote's own field/theme classes instead of AddForm's floating
// label style.
function PlantillaSearchField({
  label,
  value,
  onSelect,
  options,
  placeholder = "Search Plantilla Item Number",
  required = false,
  error = "",
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? cleanDisplayLabel(found.label) : "";
  });
  const [isOpen, setIsOpen] = useDropdown();
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  // Keep displayed text in sync if `value` changes from outside (e.g. when
  // promotion type is switched and the form resets). Only applied while the
  // input is NOT focused: the parent clears its value as the user types,
  // which would otherwise wipe the query text after every keystroke.
  const [isFocused, setIsFocused] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (!isFocused) {
      const found = options.find((o) => String(o.value) === String(value));
      setQuery(found ? cleanDisplayLabel(found.label) : "");
    }
  }

  const filteredOptions = options.filter((o) =>
    cleanDisplayLabel(o.label).toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsOpen]);

  const selectOption = (opt) => {
    setQuery(cleanDisplayLabel(opt.label));
    onSelect(opt.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setQuery("");
    onSelect("");
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (o) => o.label.toLowerCase() === typed.toLowerCase()
    );
    if (match) {
      onSelect(match.value);
    } else if (value) {
      // Typed value no longer matches the currently selected item — clear
      // the underlying selection until a new match/click happens.
      onSelect("");
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        Math.min(prev + 1, filteredOptions.length - 1)
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div className="promote-combo-field" ref={wrapperRef}>
      <label>{label}</label>
      <div className="promote-combo-input-wrap">
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            setIsFocused(true);
            setIsOpen(true);
          }}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          placeholder={placeholder}
          required={required}
        />
        {query && (
          <button
            type="button"
            className="promote-combo-clear-btn"
            onClick={handleClear}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={`Clear ${label}`}
            tabIndex={-1}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && filteredOptions.length > 0 && (
        <ul className="promote-combo-dropdown">
          {filteredOptions.map((opt, index) => (
            <li
              key={opt.value}
              className={
                "promote-combo-option" +
                (index === highlightedIndex ? " highlighted" : "")
              }
              onMouseDown={() => selectOption(opt)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {cleanDisplayLabel(opt.label)}
            </li>
          ))}
        </ul>
      )}

      {isOpen && query && filteredOptions.length === 0 && (
        <ul className="promote-combo-dropdown">
          <li className="promote-combo-option promote-combo-empty">
            No matches found
          </li>
        </ul>
      )}

      {error && (
        <small className="promote-field-error">{error}</small>
      )}
    </div>
  );
}


export default function PromoteForm({
  employee,
  onClose,
  onSubmit,
  minPromotionDate = "",
  // Current salary from the employee's open service record — used for the
  // step-up before/after preview. Optional; preview hides when absent.
  currentSalary,
  // The step-increment entry point opens this form locked to
  // "same-position"; the Promote button opens "new-position".
  // There is no in-form type picker.
  initialPromotionType = "new-position",
}) {
  const [dropdowns, setDropdowns] = useState(null);
  const [dropdownError, setDropdownError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  // Opt-in administrative override — normally a step-up is automatic
  // (current + 1). Expanded only when HR needs to pick a specific step.
  const [showManualAdjustment, setShowManualAdjustment] = useState(false);

  // Unsaved-changes barrier: set the moment HR interacts with any form
  // field, and prompt before discarding on Cancel / close.
  const dirtyRef = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Promotion Type picker removed — the flow is fixed by the entry
  // point: the Promote button opens new-position, Step Increment opens
  // same-position. promotionType still drives wording and validation.
  const [promotionType] = useState(initialPromotionType);

  /* =========================================================
     OFFICE / ENTITY DIVISION
     Free-text field on the promotion — saved to the service
     record's office_entity_division column and shown in the
     Service Record table's OFFICE ENTITY/DIVISION column.
  ========================================================= */

  const [officeEntityDivision, setOfficeEntityDivision] = useState("");

  const handleOfficeEntityDivisionChange = (event) => {
    dirtyRef.current = true;
    setOfficeEntityDivision(event.target.value);

    setError(null);

    // Typing clears the field's submit-time error immediately.
    setFieldErrors((previous) => {
      if (!("officeEntityDivision" in previous)) return previous;
      const next = { ...previous };
      delete next.officeEntityDivision;
      return next;
    });
  };

  // Close (Cancel label or header X): if anything was entered, ask before
  // discarding. During submit the dialog stays closed (buttons disable).
  const handleClose = () => {
    if (dirtyRef.current && !isSubmitting) {
      setConfirmDiscard(true);
      return;
    }

    onClose();
  };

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

  // Numeric current step (0 when unknown) — a step increment always moves
  // up exactly one step, and the backend re-validates on submit.
  const currentStepNumber = Number(getEmployeeStep()) || 0;

  // Highest attainable step. Nothing can be granted at/above it.
  const MAX_STEP = Math.max(...STEP_OPTIONS);
  const maxStepReached = currentStepNumber >= MAX_STEP;

  // The step a normal step-up lands on: always exactly current + 1.
  const nextStepNumber = currentStepNumber + 1;

  // Manual step adjustment: only steps above the employee's current step
  // are offered — it never moves down or sideways, and never past Step 8.
  const availableStepOptions = STEP_OPTIONS.filter(
    (stepOption) => stepOption > currentStepNumber
  );

  // Wording follows the flow: a step increment is not a promotion, so the
  // form says "Step Increment" throughout when it is locked to the
  // same-position flow (opened via the Step Increment button).
  const isStepIncrement = promotionType === "same-position";
  const formTitle = isStepIncrement
    ? "Step Increment Employee"
    : "Promote Employee";
  const submitButtonLabel = isStepIncrement
    ? "Confirm Step Up"
    : "Promote Employee";
  const submittingButtonLabel = isStepIncrement
    ? "Confirming..."
    : "Promoting...";
  const effectiveDateLabel = isStepIncrement
    ? "Date of Step Increment"
    : "Effective Date of Promotion";
  const effectiveDateErrorLabel = isStepIncrement
    ? "Date of Step Increment."
    : "Effective Date of Promotion.";
  const dateTooEarlyError = isStepIncrement
    ? `Step increment date cannot be earlier than the current record's start date (${minPromotionDate}).`
    : `Promotion date cannot be earlier than the current record's start date (${minPromotionDate}).`;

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

  // Default the promotion's employment status to "Permanent" (the usual
  // post-promotion status), keeping the combo field editable. Falls back
  // to the employee's current status when "Permanent" is not offered.
  const getDefaultEmploymentStatus = () => {
    const permanent = (dropdowns?.employmentStatuses || []).find(
      (s) => s.employment_status_name?.trim().toLowerCase() === "permanent"
    );
    return permanent?.employment_status_name || getEmployeeEmploymentStatus();
  };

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

  const getOperatingUnit = (item) =>
    getValue(
      item?.operating_unit_id,
      item?.operating_unit,
      item?.operatingUnit
    );

  // P/P/A Attribution now comes straight from the selected plantilla item —
  // same auto-fill behavior as AddForm — instead of being user-selected.
  const getPlantillaPpaAttribution = (item) =>
    getValue(
      item?.p_pa_attribute,
      item?.ppa_attribution,
      item?.p_p_a_attribution
    );

  /* =========================================================
     FORM DATA
  ========================================================= */

  // Local-timezone ISO date for "today" so the prefill never
  // rolls to the previous/next day the way a UTC slice() would.
  const todayISO = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  // Recommended promotion date: today, but never earlier than the
  // current (open) service record's start date.
  const getSuggestedPromotionDate = () => {
    const today = todayISO();
    if (minPromotionDate && minPromotionDate > today) {
      return minPromotionDate;
    }
    return today;
  };

  const createInitialFormData = () => ({
    plantillaId: "",
    positionId: "",
    itemSequence: "",
    itemYear: "",
    areaCode: "",
    salaryGrade: "",
    areaType: "",
    positionLevel: "",
    step: "",
    salary: "",
    ppaAttribution: getEmployeePpaAttribution(),
    operatingUnit: "",
    placeOfAssignment: "",
    originalAppointmentDate: getEmployeeOriginalAppointmentDate(),
    lastPromotionDate: getSuggestedPromotionDate(),
    employmentStatus: getDefaultEmploymentStatus(),
  });

  // Employment status starts empty at mount — dropdowns haven't loaded yet,
  // so "Permanent" can't be resolved here (the old fallback pre-filled the
  // employee's current status, which then blocked the effect below from
  // ever applying the "Permanent" default). The effect fills it in once
  // the status options arrive.
  const [formData, setFormData] = useState(() => ({
    ...createInitialFormData(),
    employmentStatus: "",
  }));

  // Reset the Office/Entity Division when the form closes/unmounts via
  // the close button — keeps stale text out of the next open.
  useEffect(() => {
    return () => setOfficeEntityDivision("");
  }, []);

  // A step increment defaults to exactly one step above the current step —
  // the normal Step Up flow. Manual adjustment (below) is opt-in. Skipped
  // at the max step (nothing left to grant) and in the new-position flow.
  useEffect(() => {
    if (!isStepIncrement || maxStepReached) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill-in-once default step for the step-up flow
    setFormData((previous) =>
      previous.step
        ? previous
        : { ...previous, step: String(nextStepNumber) }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- employee snapshot is stable for the form's lifetime
  }, []);

  /* =========================================================
     LOAD DROPDOWNS
  ========================================================= */

  const loadDropdowns = useCallback(
    async () => {
      setDropdownError(null);

      try {
        const options = await getDropdownOptions();

        setDropdowns(options);
      } catch (err) {
        setDropdownError(err);
      }
    },
    []
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDropdowns();
  }, [loadDropdowns]);

  // The "Permanent" default can only be resolved once the status
  // dropdowns finish loading, so fill it in here if the field is
  // still blank (mounted form keeps whatever the user already chose).
  useEffect(() => {
    // Wait for the status list to load — running earlier can only resolve
    // the fallback (the employee's current status), which would fill the
    // field and permanently block the "Permanent" default from applying.
    if (!dropdowns) return undefined;

    const defaultStatus = getDefaultEmploymentStatus();
    if (defaultStatus) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing fill-in-once behavior
      setFormData((prev) =>
        prev.employmentStatus
          ? prev
          : { ...prev, employmentStatus: defaultStatus }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- default derives from dropdowns + employee snapshot
  }, [dropdowns]);

  /* =========================================================
     PLANTILLA ITEMS
  ========================================================= */

  const plantillaItems =
    dropdowns?.vacantPlantillaItems || [];

  // Offered plantilla items: same label format as AddForm's Plantilla
  // Item No. (OSEC-DOTrB-AG1-98-2017), limited to items whose salary
  // grade is the same as, or higher than, the employee's current grade —
  // a promotion never moves an employee down a grade. The backend still
  // re-validates on submit.
  const plantillaOptions = useMemo(
    () =>
      plantillaItems
        .filter((item) => {
          const current = Number(getEmployeeSalaryGrade());

          // No known current grade — don't restrict the list.
          if (!Number.isFinite(current) || current <= 0) {
            return true;
          }

          const grade = Number(item?.salary_grade_value);

          // Item without a grade can't be verified — offer it and let
          // the user/backend decide.
          return !Number.isFinite(grade) || grade >= current;
        })
        .map((item) => ({
          value: getPlantillaId(item),
          label:
            [
              item?.office_code,
              item?.position_code,
              item?.item_number,
              item?.plantilla_year,
            ]
              .filter(Boolean)
              .join("-") || getPlantillaItemNumber(item),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- employee snapshot is stable for the form's lifetime
    [plantillaItems]
  );

  const employmentStatusOptions = useMemo(
    () =>
      (dropdowns?.employmentStatuses || []).map((s) => ({
        value: s.employment_status_name,
        label: s.employment_status_name,
      })),
    [dropdowns]
  );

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
     OPERATING UNIT DISPLAY
  ========================================================= */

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
    dirtyRef.current = true;
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError(null);

    setFieldErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  /* =========================================================
     PLANTILLA SELECT
  ========================================================= */

  const handlePlantillaSelect = (
    value
  ) => {
    dirtyRef.current = true;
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

        salary: "",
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

      // Auto-filled from the selected plantilla item, same as AddForm —
      // no longer a user-selected dropdown value.
      ppaAttribution:
        getPlantillaPpaAttribution(
          selectedItem
        ),
    }));

    // Office/Entity Division is normally the plantilla's office code — fill
    // it in when still blank so HR doesn't retype plantilla data. Editable.
    setOfficeEntityDivision((previous) =>
      previous.trim()
        ? previous
        : getValue(selectedItem?.office_code, "")
    );
    setFieldErrors((previous) => {
      if (!("officeEntityDivision" in previous)) return previous;
      const next = { ...previous };
      delete next.officeEntityDivision;
      return next;
    });

    setError(null);
    setFieldErrors((previous) => {
      if (!("plantillaId" in previous)) return previous;
      const next = { ...previous };
      delete next.plantillaId;
      return next;
    });
  };

  /* =========================================================
     PROMOTION TYPE — picker removed; promotionType is fixed by
     the entry point via initialPromotionType and never changes
     while the form is open.
  ========================================================= */

/* =========================================================
     VALIDATION — extracted so the submit button can stay
     disabled until all required fields are valid.
   ========================================================= */

  const validateForm = () => {
    const nextFieldErrors = {};

    // Step rules are step-increment-only. A promotion to a new position
    // always restarts the ladder at Step 1 — being at the top step (or any
    // step) never blocks a promotion, so the max-step check must not run
    // in the new-position flow.
    if (isStepIncrement) {
      if (maxStepReached) {
        nextFieldErrors.step =
          "Maximum step reached.";
      } else if (!formData.step) {
        nextFieldErrors.step =
          "Please choose a Step.";
      } else if (
        currentStepNumber > 0 &&
        Number(formData.step) <= currentStepNumber
      ) {
        nextFieldErrors.step =
          `Step must be higher than the current step (Step ${currentStepNumber}).`;
      }
    }

    const promotionDateRaw =
      formData.lastPromotionDate;
    if (!promotionDateRaw) {
      nextFieldErrors.lastPromotionDate =
        `Please select the ${effectiveDateErrorLabel}`;
    } else if (
      !/^\d{4}-\d{2}-\d{2}$/.test(promotionDateRaw) ||
      Number.isNaN(
        new Date(promotionDateRaw + "T00:00:00").getTime()
      )
    ) {
      nextFieldErrors.lastPromotionDate =
        "Enter a valid date.";
    } else if (
      minPromotionDate &&
      String(promotionDateRaw) < String(minPromotionDate)
    ) {
      nextFieldErrors.lastPromotionDate =
        dateTooEarlyError;
    }

    if (
      promotionType ===
        "new-position" &&
      !formData.plantillaId
    ) {
      nextFieldErrors.plantillaId =
        "Please select a Plantilla Item Number.";
    }

    if (!formData.employmentStatus) {
      nextFieldErrors.employmentStatus =
        "Please choose the Employment Status.";
    }

    // Office/Entity Division is required on a promotion (new position).
    if (
      promotionType === "new-position" &&
      !officeEntityDivision.trim()
    ) {
      nextFieldErrors.officeEntityDivision =
        "Please enter the Office/Entity Division.";
    }

    const salaryRaw = String(
      formData.salary ?? ""
    ).trim();
    const salaryNumber = Number(
      salaryRaw.replace(/,/g, "")
    );
    if (!salaryRaw) {
      nextFieldErrors.salary =
        "Please enter the new salary.";
    } else if (!Number.isFinite(salaryNumber)) {
      nextFieldErrors.salary =
        "Salary must be a valid numeric value.";
    } else if (salaryNumber <= 0) {
      nextFieldErrors.salary =
        "Salary must be greater than 0.";
    } else if (salaryNumber > 99999999.99) {
      nextFieldErrors.salary =
        "Salary must be at most 99,999,999.99.";
    }

    return nextFieldErrors;
  };

  /* =========================================================
     SUBMIT
   ========================================================= */

  // Anchors the scroll-to/focus fallback: submission failure scrolls to the
  // first invalid field instead of leaving the errors at the bottom of the
  // modal. Keys follow the form's visual order.
  const FIRST_INVALID_FIELD_IDS = {
    plantillaId: "promote-field-plantillaId",
    salary: "promote-field-salary",
    officeEntityDivision: "promote-field-office",
    lastPromotionDate: "promote-field-date",
    employmentStatus: "promote-field-status",
    step: "promote-field-step",
  };

  const focusFirstInvalidField = (nextFieldErrors) => {
    for (const field of Object.keys(FIRST_INVALID_FIELD_IDS)) {
      if (!nextFieldErrors[field]) continue;
      const wrapper = document.getElementById(FIRST_INVALID_FIELD_IDS[field]);
      if (!wrapper) continue;
      wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
      const focusable = wrapper.querySelector("input, button");
      if (focusable) focusable.focus({ preventScroll: true });
      return;
    }
  };

  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();

    setError(null);

    const nextFieldErrors = validateForm();

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      focusFirstInvalidField(nextFieldErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await onSubmit({
        employeeId:
          getEmployeeId(),

        // Free-text Office/Entity Division saved onto the new service
        // record row (see appendServiceRecord).
        officeEntityDivision,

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

        salary:
          formData.salary,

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

  // The step the preview/confirm shows: the auto-filled next step by
  // default, or the specific step chosen via Manual Step Adjustment.
  const effectiveStep = Number(formData.step) || nextStepNumber;

  // Current salary drives the before/after preview — available when the
  // employee's open service record has an amount.
  const hasCurrentSalary =
    currentSalary !== undefined &&
    currentSalary !== null &&
    currentSalary !== "" &&
    Number.isFinite(Number(currentSalary));

  /* =========================================================
     LOADING
   ========================================================= */

  if (!dropdowns) {
    return (
      // Fixed Light Mode: the Add form never follows a dark app theme.
      <div className="promote-overlay force-light-theme">
        <div className="promote-modal">
          {dropdownError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load promotion options"
              detail={dropdownError}
            />
          ) : (
            <LoadStateMessage
              variant="loading"
              title="Loading promotion form..."
            />
          )}

          <button
            type="button"
            className="promote-cancel"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    // Fixed Light Mode: the Add form never follows a dark app theme.
    <div className="promote-overlay force-light-theme">
      {/* Step increment only asks for step + salary + date, so its modal
          renders in a compact size with tighter spacing. */}
      <div
        className={
          "promote-modal" +
          (isStepIncrement ? " promote-modal--compact" : "")
        }
      >

        {/* HEADER */}

        <div className="promote-header">

          <div className="promote-header-content">

            <h2>
              {formTitle}
            </h2>


          </div>

          <button
            type="button"
            className="promote-close-button"
            onClick={handleClose}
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
                {getEmployeeName() || ""}
              </strong>

            </div>

          </div>

          {/* CURRENT INFORMATION */}

          <div className="promote-section">

            <div className="promote-section-header">
              <span className="promote-section-number" aria-hidden="true">1</span>
              <h3>
                Current Employee Information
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

              <div>
                <span>
                  Salary
                </span>

                <strong>
                  {hasCurrentSalary
                    ? formatSalaryAmount(currentSalary)
                    : "—"}
                </strong>
              </div>

            </div>

          </div>



          {/* FORM */}

          <form
            className="promote-form"
            onSubmit={handleSubmit}
            autoComplete="off"
          >

            {/* =================================================
                PROMOTION TYPE — removed. The flow is fixed by the
                entry point: the Promote button opens new-position,
                the Step Increment button opens same-position.
            ================================================= */}

            {/* =================================================
                NEW POSITION
            ================================================= */}

            {promotionType ===
              "new-position" && (
              <>

                {/* PLANTILLA */}

                <div className="promote-section">

                  <div className="promote-section-header">

                    <span className="promote-section-number" aria-hidden="true">2</span>

                    <div>
                      <h3>
                        New Position
                      </h3>

                      <p className="promote-section-description">
                        Select the new Plantilla Item Number. The position's
                        details (title, Salary Grade, Type, Level) are filled
                        in automatically from the plantilla.
                      </p>
                    </div>

                  </div>

                  <div className="promote-field promote-full-width" id="promote-field-plantillaId">

                    <PlantillaSearchField
                      label="Plantilla Item Number"
                      value={formData.plantillaId}
                      onSelect={handlePlantillaSelect}
                      options={plantillaOptions}
                      required
                      error={fieldErrors.plantillaId}
                    />

                  </div>

                  <div className="promote-grid">

<div className="promote-field">

                    <label>
                      Position Title{" "}
                      <span className="promote-auto-badge">Auto-filled</span>
                    </label>

                    <AutoField
                      value={
                        selectedPlantilla
                          ? getPositionTitle(
                              selectedPlantilla
                            ) || ""
                          : ""
                      }
                    />

                  </div>

                  <div className="promote-field">

                    <label>
                      Salary Grade{" "}
                      <span className="promote-auto-badge">Auto-filled</span>
                    </label>

                    <AutoField
                      value={
                        selectedPlantilla
                          ? getSalaryGrade(
                              selectedPlantilla
                            ) || ""
                          : ""
                      }
                    />

                  </div>

                  {/* STEP IS AUTOMATICALLY 1 — a new appointment starts a
                      fresh step cycle; the previous step is not carried. */}

                  <div className="promote-field">

                    <label>
                      Step
                    </label>

                    <AutoField
                      value="1"
                      title="New appointments always start at Step 1."
                    />

                    <small className="promote-field-hint">
                      New appointments always start at Step 1.
                    </small>

                  </div>

                  <div className="promote-field" id="promote-field-salary">

                    <label>
                      New Salary{" "}
                      <span className="promote-required-mark">*</span>
                    </label>

                    <input
                      type="text"
                      className={
                        (selectedPlantilla &&
                          !String(formData.salary ?? "").trim()) ||
                        fieldErrors.salary
                          ? "promote-input-missing"
                          : undefined
                      }
                      value={formData.salary}
                      onChange={(e) =>
                        handleChange(
                          "salary",
                          sanitizeSalaryInput(
                            e.target.value
                          )
                        )
                      }
                      placeholder="Enter new salary"
                    />

                    {!salaryLimitMessage(
                      formData.salary
                    ) &&
                      !fieldErrors.salary && (
                        <small className="promote-field-hint">
                          No salary schedule is configured — enter the new salary
                          for the Salary Grade and Step manually.
                        </small>
                      )}

                    {salaryLimitMessage(
                      formData.salary
                    ) && (
                      <small className="promote-field-error">
                        {salaryLimitMessage(
                          formData.salary
                        )}
                      </small>
                    )}

                    {fieldErrors.salary && (
                      <small className="promote-field-error">
                        {fieldErrors.salary}
                      </small>
                    )}

                  </div>

                  <div className="promote-field">

                    <label>
                        Type{" "}
                        <span className="promote-auto-badge">Auto-filled</span>
                      </label>

                      <AutoField
                        value={
                          selectedPlantilla
                            ? getType(
                                selectedPlantilla
                              ) || ""
                            : ""
                        }
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Level{" "}
                        <span className="promote-auto-badge">Auto-filled</span>
                      </label>

                      <AutoField
                        value={
                          selectedPlantilla
                            ? getLevel(
                                selectedPlantilla
                              ) || ""
                            : ""
                        }
                      />

                    </div>

                  </div>

                </div>

                {/* ASSIGNMENT — filled from the selected plantilla's associated
                    assignment data (office, unit, P/P/A attribution, place).
                    Only Office/Entity Division is editable. */}

                <div className="promote-section">

<div className="promote-section-header">

                    <span className="promote-section-number" aria-hidden="true">3</span>

<div>
                      <h3>
                        Assignment
                      </h3>

                      <p className="promote-section-description">
                        Populated automatically from the selected plantilla.
                      </p>
                    </div>

                  </div>

                  <div className="promote-grid">

                    <div className="promote-field" id="promote-field-office">

                      <label>
                        Office/Entity Division{" "}
                        <span className="promote-required-mark">*</span>
                      </label>

                      <input
                        type="text"
                        className={
                          (selectedPlantilla &&
                            !officeEntityDivision.trim()) ||
                          fieldErrors.officeEntityDivision
                            ? "promote-input-missing"
                            : undefined
                        }
                        value={officeEntityDivision}
                        onChange={handleOfficeEntityDivisionChange}
                        placeholder="Enter Office/Entity Division"
                        maxLength={255}
                      />

                      {fieldErrors.officeEntityDivision && (
                        <small className="promote-field-error">
                          {fieldErrors.officeEntityDivision}
                        </small>
                      )}

                    </div>

                    <div className="promote-field">

                      <label>
                        Operating Unit{" "}
                        <span className="promote-auto-badge">Auto-filled</span>
                      </label>

                      <AutoField
                        value={
                          selectedPlantilla
                            ? getOperatingUnitName(
                                getOperatingUnit(
                                  selectedPlantilla
                                )
                              ) || ""
                            : ""
                        }
                      />

                    </div>

                    {/* P/P/A ATTRIBUTION — auto-filled, read-only,
                        same as AddForm (no more dropdown) */}

                    <div className="promote-field">

                      <label>
                        P/P/A Attribution{" "}
                        <span className="promote-auto-badge">Auto-filled</span>
                      </label>

                      <AutoField
                        value={
                          selectedPlantilla
                            ? getPlantillaPpaAttribution(
                                selectedPlantilla
                              ) || ""
                            : formData.ppaAttribution || ""
                        }
                      />

                    </div>

                    <div className="promote-field">

                      <label>
                        Place of Assignment{" "}
                        <span className="promote-auto-badge">Auto-filled</span>
                      </label>

                      <AutoField
                        value={
                          selectedPlantilla
                            ? getValue(
                                selectedPlantilla?.plantilla_place_name,
                                ""
                              )
                            : ""
                        }
                      />

                    </div>

                  </div>

                </div>

              </>
            )}

            {/* =================================================
                SAME POSITION — STEP INCREMENT
            ================================================= */}

            {promotionType ===
              "same-position" && (
              <div className="promote-section">

                <div className="promote-section-header">

                  <span className="promote-section-number" aria-hidden="true">2</span>

                  <div>
                    <h3>
                      Step Up
                    </h3>

                    <p className="promote-section-description">
                      The employee keeps the same position, plantilla item and Salary
                      Grade — only the Step moves up. A normal step up advances one
                      Step (Step {currentStepNumber || "—"} to Step {nextStepNumber}).
                    </p>
                  </div>

                </div>

                {maxStepReached ? (

                  <div className="promote-max-step">
                    <strong>
                      Maximum step reached.
                    </strong>

                    <small>
                      This employee is already at the highest step (Step {MAX_STEP})
                      and can no longer receive a step increment.
                    </small>
                  </div>

                ) : (

                <>

                {/* STEP FLOW: CURRENT → NEW */}

                <div className="promote-step-flow">

                  <div className="promote-step-card">

                    <small>
                      Current Step
                    </small>

                    <strong>
                      Step {currentStepNumber || "—"}
                    </strong>

                  </div>

                  <div
                    className="promote-step-arrow"
                    aria-hidden="true"
                  >
                    <ArrowUp size={16} />
                  </div>

                  <div className="promote-step-card promote-step-card--new">

                    <small>
                      New Step
                    </small>

                    <strong>
                      Step {effectiveStep}
                    </strong>

                  </div>

                </div>

                {/* SALARY BEFORE / AFTER PREVIEW — shown when the current
                    salary is known so HR sees the resulting pay at a glance. */}

                {hasCurrentSalary && (
                  <div className="promote-salary-preview">

                    <div className="promote-salary-card">

                      <span className="promote-salary-card-title">
                        Current
                      </span>

                      <div className="promote-salary-card-row">
                        <span>Salary Grade</span>
                        <strong>{currentSalaryGrade || "—"}</strong>
                      </div>

                      <div className="promote-salary-card-row">
                        <span>Step</span>
                        <strong>Step {currentStepNumber || "—"}</strong>
                      </div>

                      <div className="promote-salary-card-row">
                        <span>Salary</span>
                        <strong>
                          {formatSalaryAmount(currentSalary)}
                        </strong>
                      </div>

                    </div>

                    <div
                      className="promote-salary-arrow"
                      aria-hidden="true"
                    >
                      →
                    </div>

                    <div className="promote-salary-card promote-salary-card--new">

                      <span className="promote-salary-card-title">
                        New
                      </span>

                      <div className="promote-salary-card-row">
                        <span>Salary Grade</span>
                        <strong>
                          {currentSalaryGrade || "—"}{" "}
                          <em className="promote-salary-unchanged">
                            (unchanged)
                          </em>
                        </strong>
                      </div>

                      <div className="promote-salary-card-row">
                        <span>Step</span>
                        <strong>Step {effectiveStep}</strong>
                      </div>

                      <div className="promote-salary-card-row">
                        <span>Salary</span>
                        <strong>
                          {formatSalaryAmount(formData.salary) || "—"}
                        </strong>
                      </div>

                    </div>

                  </div>
                )}

                {/* NEW SALARY — entered by HR; feeds the "New" preview above. */}

                <div className="promote-field" id="promote-field-salary">

                  <label>
                    New Salary{" "}
                    <span className="promote-required-mark">*</span>
                  </label>

                  <input
                    type="text"
                    className={
                      !String(formData.salary ?? "").trim() ||
                      fieldErrors.salary
                        ? "promote-input-missing"
                        : undefined
                    }
                    value={formData.salary}
                    onChange={(e) =>
                      handleChange(
                        "salary",
                        sanitizeSalaryInput(
                          e.target.value
                        )
                      )
                    }
                    placeholder="Enter new salary"
                  />

                  {!salaryLimitMessage(
                    formData.salary
                  ) &&
                    !fieldErrors.salary && (
                      <small className="promote-field-hint">
                        Maximum: 99,999,999.99
                      </small>
                    )}

                  {salaryLimitMessage(
                    formData.salary
                  ) && (
                    <small className="promote-field-error">
                      {salaryLimitMessage(
                        formData.salary
                      )}
                    </small>
                  )}

                  {fieldErrors.salary && (
                    <small className="promote-field-error">
                      {fieldErrors.salary}
                    </small>
                  )}

                </div>

                {fieldErrors.step && (
                  <small className="promote-field-error">
                    {fieldErrors.step}
                  </small>
                )}

                {/* MANUAL STEP ADJUSTMENT — opt-in override for exceptions.
                    Normal step ups auto-advance; expand this only when a
                    specific step must be chosen instead. */}

                <div className="promote-manual-adjust" id="promote-field-step">

                  <button
                    type="button"
                    className="promote-manual-toggle"
                    onClick={() =>
                      setShowManualAdjustment(
                        (visible) => !visible
                      )
                    }
                    aria-expanded={showManualAdjustment}
                  >
                    Manual Step Adjustment
                    <ChevronDown
                      size={14}
                      className={
                        "promote-manual-toggle-icon" +
                        (showManualAdjustment ? " open" : "")
                      }
                    />
                  </button>

                  {showManualAdjustment && (
                    <div className="promote-manual-adjust-body">

                      <small className="promote-field-hint">
                        Normally a step moves up one at a time (Step {currentStepNumber || "—"} to
                        Step {nextStepNumber}). Choose only the exact step for an
                        exceptional adjustment.
                      </small>

                      <ComboField
                        name="step"
                        label="Step"
                        value={formData.step}
                        onSelect={handleChange}
                        options={availableStepOptions.map(
                          (stepOption) => ({
                            value: String(stepOption),
                            label: `Step ${stepOption}`,
                          })
                        )}
                        error={fieldErrors.step}
                        scrollIntoViewOnOpen
                      />

                    </div>
                  )}

                </div>

                </>
                )}

              </div>
            )}

            {/* =================================================
                APPOINTMENT — shared by both promotion types
            ================================================= */}

            <div className="promote-section">

<div className="promote-section-header">

                  <span className="promote-section-number" aria-hidden="true">{isStepIncrement ? 3 : 4}</span>

                  <div>
                    <h3>
                      Appointment Information
                    </h3>
                  </div>

                </div>

              <div className="promote-grid">

                {/* Labels sit ABOVE the inputs (like the Assignment
                    section) while the custom DatePicker and combo keep
                    their input-box style and behavior. */}

                <div
                  className={
                    "promote-field" +
                    ((!String(formData.lastPromotionDate ?? "").trim() &&
                      (selectedPlantilla || isStepIncrement)) ||
                    fieldErrors.lastPromotionDate
                      ? " promote-input-missing-wrap"
                      : "")
                  }
                  id="promote-field-date"
                >

                  <label>
                    {effectiveDateLabel}{" "}
                    <span className="promote-required-mark">*</span>
                  </label>

                  <div className="promote-date-field">

                    <DatePicker
                      name="lastPromotionDate"
                      value={
                        formData.lastPromotionDate
                      }
                      error={fieldErrors.lastPromotionDate}
                      onChange={(e) =>
                        handleChange(
                          "lastPromotionDate",
                          e.target.value
                        )
                      }
                    />

                  </div>

                  {fieldErrors.lastPromotionDate && (
                    <small className="promote-field-error">
                      {fieldErrors.lastPromotionDate}
                    </small>
                  )}

                  {(getEmployeeLastPromotionDate() || minPromotionDate) && (
                    <div className="promote-date-hints">
                      {getEmployeeLastPromotionDate() && (
                        <small className="promote-field-hint">
                          Latest promotion:{" "}
                          {formatDisplayDate(
                            getEmployeeLastPromotionDate()
                          )}
                        </small>
                      )}
                      {minPromotionDate && (
                        <small className="promote-field-hint">
                          Earliest allowed:{" "}
                          {formatDisplayDate(minPromotionDate)}{" "}
                          (current record start)
                        </small>
                      )}
                    </div>
                  )}

                </div>

                <div
                  className={
                    "promote-field" +
                    ((!String(formData.employmentStatus ?? "").trim() &&
                      (selectedPlantilla || isStepIncrement)) ||
                    fieldErrors.employmentStatus
                      ? " promote-input-missing-wrap"
                      : "")
                  }
                  id="promote-field-status"
                >

                  <label>
                    Employment Status{" "}
                    <span className="promote-required-mark">*</span>
                  </label>

                  <ComboField
                    name="employmentStatus"
                    label="Employment Status"
                    value={formData.employmentStatus}
                    onSelect={handleChange}
                    options={employmentStatusOptions}
                    error={fieldErrors.employmentStatus}
                    scrollIntoViewOnOpen
                  />

                  {fieldErrors.employmentStatus && (
                    <small className="promote-field-error">
                      {fieldErrors.employmentStatus}
                    </small>
                  )}

                </div>

              </div>

            </div>

            {/* PROMOTION SUMMARY — new-position only, shows when a plantilla
                is selected so HR can verify the before/after before saving. */}

            {promotionType === "new-position" && selectedPlantilla && (
              <div className="promote-section">

<div className="promote-section-header">

                  <span className="promote-section-number" aria-hidden="true">5</span>

                  <div>
                    <h3>
                      Promotion Summary
                    </h3>

                    <p className="promote-section-description">
                      Verify the changes before confirming the promotion.
                    </p>
</div>

                </div>

                <div className="promote-salary-preview">

                  <div className="promote-salary-card">

                    <span className="promote-salary-card-title">
                      CURRENT
                    </span>

                    <div className="promote-salary-card-row">
                      <span>Position</span>
                      <strong>{currentPosition || "—"}</strong>
                    </div>

                    <div className="promote-salary-card-row">
                      <span>Salary Grade</span>
                      <strong>{currentSalaryGrade || "—"}</strong>
                    </div>

                    <div className="promote-salary-card-row">
                      <span>Step</span>
                      <strong>Step {currentStepNumber || "—"}</strong>
                    </div>

                    <div className="promote-salary-card-row">
                      <span>Salary</span>
                      <strong>
                        {hasCurrentSalary
                          ? formatSalaryAmount(currentSalary)
                          : "—"}
                      </strong>
                    </div>

                  </div>

                  <div
                    className="promote-salary-arrow"
                    aria-hidden="true"
                  >
                    ↓
                  </div>

                  <div className="promote-salary-card promote-salary-card--new">

                    <span className="promote-salary-card-title">
                      NEW
                    </span>

                    <div
                      className={
                        "promote-salary-card-row" +
                        (getPositionTitle(selectedPlantilla) !== currentPosition
                          ? " promote-changed"
                          : "")
                      }
                      data-field="position"
                    >
                      <span>Position</span>
                      <strong>
                        {getPositionTitle(selectedPlantilla) || "—"}
                      </strong>
                    </div>

                    <div
                      className={
                        "promote-salary-card-row" +
                        (getSalaryGrade(selectedPlantilla) !== currentSalaryGrade
                          ? " promote-changed"
                          : "")
                      }
                      data-field="salaryGrade"
                    >
                      <span>Salary Grade</span>
                      <strong>
                        {getSalaryGrade(selectedPlantilla) || "—"}
                      </strong>
                    </div>

                    <div
                      className={
                        "promote-salary-card-row" +
                        (String(currentStepNumber || "—") !== "1"
                          ? " promote-changed"
                          : "")
                      }
                      data-field="step"
                    >
                      <span>Step</span>
                      <strong>Step 1</strong>
                    </div>

                    <div
                      className={
                        "promote-salary-card-row" +
                        (Number(formData.salary) !== Number(currentSalary)
                          ? " promote-changed"
                          : "")
                      }
                      data-field="salary"
                    >
                      <span>Salary</span>
                      <strong>
                        {formData.salary
                          ? formatSalaryAmount(formData.salary)
                          : "—"}
                      </strong>
                    </div>

                  </div>

                </div>

              </div>
            )}

            {/* ERROR + VALIDATION SUMMARY — submit errors from the backend,
                and the per-field reasons why the submit did not proceed.
                The submit button is deliberately not disabled by validity:
                clicking it always surfaces every blocking problem here. */}

            {error && (
              <div className="promote-error">
                {error}
              </div>
            )}

            {Object.keys(fieldErrors).length > 0 && (
              <div
                className="promote-error"
                role="alert"
                aria-live="assertive"
              >
                <strong>
                  {isStepIncrement
                    ? "Cannot confirm the step increment yet. Please resolve the following:"
                    : "Cannot promote the employee yet. Please resolve the following:"}
                </strong>

                <ul className="promote-error-list">
                  {Object.values(fieldErrors).map((message) => (
                    <li key={message}>
                      {message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* ACTIONS */}

            <div className="promote-actions">

              <button
                type="button"
                className="promote-cancel"
                onClick={handleClose}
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
                  ? submittingButtonLabel
                  : submitButtonLabel}
              </button>

            </div>

          </form>

        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard promotion changes?"
        message="You have entered changes that are not yet saved. Closing now will discard them."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        danger={false}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />

    </div>
  );
}