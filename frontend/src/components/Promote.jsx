import { useEffect, useMemo, useRef, useState } from "react";
import { X, UserRound, ArrowUp } from "lucide-react";
import { cleanDisplayLabel } from "../utils/display";
import { formatDisplayDate } from "../utils/date";

import "../styles/components/Promote.css";
import { getDropdownOptions } from "../api/employeeApi";
import DatePicker from "../components/DatePicker";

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
  const [isOpen, setIsOpen] = useState(false);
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
  }, []);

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

// Searchable combo field with a floating label, matching AddForm's field
// styling while allowing the employment status to be typed or selected.
function EmploymentStatusField({
  label,
  value,
  onSelect,
  options,
  required = false,
  error = "",
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? found.label : "";
  });
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);
  const dropdownRef = useRef(null);

  // Same outside-sync guard as PlantillaSearchField: never rewrite the
  // query while the input is focused, or typing gets wiped.
  const [isFocused, setIsFocused] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (!isFocused) {
      const found = options.find((o) => String(o.value) === String(value));
      setQuery(found ? found.label : "");
    }
  }

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      dropdownRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [isOpen]);

  const selectOption = (opt) => {
    setQuery(cleanDisplayLabel(opt.label));
    onSelect(opt.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setQuery("");
    onSelect("");
    setIsOpen(false);
    setHighlightedIndex(-1);
    wrapperRef.current?.querySelector("input")?.blur();
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.min(prev + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && options[highlightedIndex]) {
        selectOption(options[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (option) => cleanDisplayLabel(option.label).toLowerCase() === typed.toLowerCase()
    );
    onSelect(match ? match.value : "");
  };

  const filteredOptions = options.filter((option) =>
    cleanDisplayLabel(option.label).toLowerCase().includes(query.toLowerCase())
  );

  return (
    <label
      className="promote-af-field promote-af-combo-field"
      ref={wrapperRef}
    >
      <div className="promote-af-input-shell">
        <input
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            setIsFocused(true);
            setIsOpen(true);
          }}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          placeholder=" "
          autoComplete="off"
          required={required}
        />
        <span
          className={`promote-af-field-label ${
            query
              ? "promote-af-field-label-filled"
              : "promote-af-field-label-empty"
          }`}
        >
          {label}
        </span>

        {query && (
          <button
            type="button"
            className="promote-af-clear-btn"
            onClick={handleClear}
            onMouseDown={(event) => event.preventDefault()}
            aria-label={`Clear ${label}`}
            tabIndex={-1}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && filteredOptions.length > 0 && (
        <ul ref={dropdownRef} className="promote-af-combo-dropdown">
          {filteredOptions.map((opt, index) => (
            <li
              key={opt.value}
              className={
                "promote-af-combo-option" +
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

      {error && (
        <small className="promote-field-error">{error}</small>
      )}
    </label>
  );
}

export default function PromoteForm({
  employee,
  onClose,
  onSubmit,
  minPromotionDate = "",
}) {
  const [dropdowns, setDropdowns] = useState(null);
  const [dropdownError, setDropdownError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const [promotionType, setPromotionType] =
    useState("new-position");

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

  // Default the promotion's employment status to "Permanent" (the usual
  // post-promotion status), keeping the combo field editable. Falls back
  // to the employee's current status when "Permanent" is not offered.
  const getDefaultEmploymentStatus = () => {
    const permanent = (dropdowns?.employmentStatuses || []).find(
      (s) => s.employment_status_name?.trim().toLowerCase() === "permanent"
    );
    return permanent?.employment_status_name || getEmployeeEmploymentStatus();
  };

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
          setDropdownError(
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

  // The "Permanent" default can only be resolved once the status
  // dropdowns finish loading, so fill it in here if the field is
  // still blank (mounted form keeps whatever the user already chose).
  useEffect(() => {
    const defaultStatus = getDefaultEmploymentStatus();
    if (defaultStatus) {
      setFormData((prev) =>
        prev.employmentStatus
          ? prev
          : { ...prev, employmentStatus: defaultStatus }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropdowns]);

  /* =========================================================
     PLANTILLA ITEMS
  ========================================================= */

  const plantillaItems =
    dropdowns?.vacantPlantillaItems || [];

  const plantillaOptions = useMemo(
    () =>
      plantillaItems.map((item) => ({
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

    setError(null);
    setFieldErrors((previous) => {
      if (!("plantillaId" in previous)) return previous;
      const next = { ...previous };
      delete next.plantillaId;
      return next;
    });
  };

  /* =========================================================
     PROMOTION TYPE
  ========================================================= */

  const handlePromotionTypeChange = (
    type
  ) => {
    setPromotionType(type);
    setError(null);
    setFieldErrors({});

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

      salary: "",

      ppaAttribution:
        getEmployeePpaAttribution(),

      operatingUnit: "",
      placeOfAssignment: "",

      originalAppointmentDate:
        getEmployeeOriginalAppointmentDate(),

      lastPromotionDate: "",

      employmentStatus:
        getDefaultEmploymentStatus(),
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

    const nextFieldErrors = {};

    if (!formData.step) {
      nextFieldErrors.step =
        "Please choose a Step Increment.";
    }

    const promotionDateRaw =
      formData.lastPromotionDate;
    if (!promotionDateRaw) {
      nextFieldErrors.lastPromotionDate =
        "Please select the Date of Promotion.";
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
        `Promotion date cannot be earlier than the current record's start date (${minPromotionDate}).`;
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
    } else if (salaryNumber < 0 || salaryNumber > 99999999.99) {
      nextFieldErrors.salary =
        "Salary must be between 0 and 99,999,999.99.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setFieldErrors({});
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

  /* =========================================================
     LOADING
  ========================================================= */

  if (!dropdowns) {
    return (
      <div className="promote-overlay">
        <div className="promote-modal">
          {dropdownError ? (
            <div className="promote-loading">
              {dropdownError}
              <button
                type="button"
                className="promote-cancel"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          ) : (
            <div className="promote-loading">
              Loading promotion form...
            </div>
          )}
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

            </div>

          </div>



          {/* FORM */}

          <form
            className="promote-form"
            onSubmit={handleSubmit}
          >

            {/* =================================================
                PROMOTION TYPE
            ================================================= */}

            <div className="promote-section">

              <div className="promote-section-header">

                <div>
                  <h3>
                    Promotion Type
                  </h3>
                </div>

              </div>

              <div className="promote-type-buttons">

                <button
                  type="button"
                  className={
                    "promote-type-button" +
                    (promotionType === "new-position"
                      ? " active"
                      : "")
                  }
                  onClick={() =>
                    handlePromotionTypeChange(
                      "new-position"
                    )
                  }
                  disabled={isSubmitting}
                >
                  Promotion to a New Position
                </button>

                <button
                  type="button"
                  className={
                    "promote-type-button" +
                    (promotionType === "same-position"
                      ? " active"
                      : "")
                  }
                  onClick={() =>
                    handlePromotionTypeChange(
                      "same-position"
                    )
                  }
                  disabled={isSubmitting}
                >
                  Same Position / Step Increment
                </button>

              </div>

            </div>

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
                        Type to search by Plantilla Item Number, then select from the dropdown. 
                        The connected
                        Plantilla information will
                        automatically be filled.
                      </p>
                    </div>

                  </div>

                  <div className="promote-field promote-full-width">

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

                    </div>

<div className="promote-field">

                    <label>
                      New Monthly Salary
                    </label>

                    <input
                      type="text"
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

                    {/* P/P/A ATTRIBUTION — auto-filled, read-only,
                        same as AddForm (no more dropdown) */}

                    <div className="promote-field">

                      <label>
                        P/P/A Attribution
                      </label>

                      <input
                        type="text"
                        value={
                          selectedPlantilla
                            ? getPlantillaPpaAttribution(
                                selectedPlantilla
                              ) || "—"
                            : formData.ppaAttribution || "—"
                        }
                        readOnly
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

                  <div>
                    <h3>
                      Step Increment
                    </h3>

                    <p className="promote-section-description">
                      The employee keeps the same position and plantilla item,
                      but moves up to the selected step with its salary.
                    </p>
                  </div>

                </div>

                <div className="promote-grid">

                  <div className="promote-field">

                    <label>
                      Step Increment
                    </label>

                    <select
                      value={formData.step}
                      onChange={(e) =>
                        handleChange(
                          "step",
                          e.target.value
                        )
                      }
                      required
                    >
                      <option value="">
                        Select step
                      </option>

                      {STEP_OPTIONS.map(
                        (stepOption) => (
                          <option
                            key={stepOption}
                            value={String(stepOption)}
                          >
                            Step {stepOption}
                          </option>
                        )
                      )}
                    </select>

                    {getEmployeeStep() && (
                      <small>
                        Currently at Step {currentStep}.
                      </small>
                    )}

                    {fieldErrors.step && (
                      <small className="promote-field-error">
                        {fieldErrors.step}
                      </small>
                    )}

                  </div>

<div className="promote-field">

                  <label>
                    New Monthly Salary
                  </label>

                  <input
                    type="text"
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

                  {getEmployeeSalaryGrade() && (
                    <small>
                      New step usually carries this salary grade.
                    </small>
                  )}

                </div>

                </div>

              </div>
            )}

            {/* =================================================
                APPOINTMENT — shared by both promotion types
            ================================================= */}

            <div className="promote-section">

              <div className="promote-section-header">

                <div>
                  <h3>
                    Appointment Information
                  </h3>
                </div>

              </div>

              <div className="promote-grid">

                <div className="promote-combo-field promote-date-field">

                  <DatePicker
                      label="Date of Promotion"
                      type="date"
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
                      required
                  />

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

                {/* EMPLOYMENT STATUS — restyled to match AddForm's
                    Employment Status field (click-to-select combo
                    with floating label) instead of a native select */}

                <div className="promote-field">

                  <EmploymentStatusField
                    label="Employment Status"
                    value={formData.employmentStatus}
                    onSelect={(val) =>
                      handleChange(
                        "employmentStatus",
                        val
                      )
                    }
                    options={employmentStatusOptions}
                    required
                    error={fieldErrors.employmentStatus}
                  />

                </div>

              </div>

            </div>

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