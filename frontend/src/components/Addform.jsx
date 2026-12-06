import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import DatePicker from "../components/DatePicker";
import SexRadio from "../components/SexRadio";
import PlantillaComboField from "../components/PlantillaComboField";
import LoadStateMessage from "../components/LoadStateMessage";
import DraftStatusIndicator from "./DraftStatusIndicator";
import { useDraft } from "../hooks/useDraft";

import Logo from "../assets/Dotr_logo.png";
import { X, AlertCircle } from "lucide-react";
import { createEmployee, getDropdownOptions } from "../api/employeeApi";
import { formatToday, formatDisplayDate } from "../utils/date";
import { Field, ComboField } from "./FormFields";
import {
  validateField,
  validateForm,
  buildPayload,
  mapServerFieldErrors,
  focusFirstError,
  mobileDigits,
  formatMobileSubscriber,
} from "../utils/validation";
import { showSuccess } from "../utils/toast";
import { formatTinInput } from "../utils/tin";
import {
  toUpperName,
  toUpperText,
  upperOptions,
  upperTextFields,
  upperTextValue,
} from "../utils/nameFormat";
import {
  maidenToggleStyle,
  showMaidenName,
  SUFFIX_MAX,
} from "../utils/personnelName";

// PH-specific phone field: shows a fixed "+63" prefix and only accepts the
// 10-digit subscriber number after it (starts with 9, e.g. 9171234567).
// Internally stores/reports the full value as "+639XXXXXXXXX" via
// onChange(name, fullValue) so it drops straight into formData.
function PhoneField({ label, name, value, onChange, error, wrapperStyle }) {
  // The "+63" prefix is fixed; the subscriber digits are grouped for reading.
  const digits = mobileDigits(value);

  const formatDisplay = (raw) => {
  // raw = digits only, e.g. "9123456789"
  return formatMobileSubscriber(raw);
};

  const handleInput = (e) => {
    const typed = mobileDigits(e.target.value);
    onChange(name, typed ? `+63${typed}` : "");
  };

  return (
    <label
      className={`field phone-field${
        error ? " field-invalid" : ""
      }${digits ? " phone-field-filled" : ""}`}
      style={wrapperStyle}
    >
      <div className="phone-input-group">
        <span className="phone-prefix">+63</span>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          value={formatDisplay(digits)}
          onChange={handleInput}
          placeholder="912 345 6789"
        />
      </div>
      <span className="field-label phone-field-label">{label}</span>
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}
    </label>
  );
}

const initialFormData = {
  lastName: "",
  firstName: "",
  middleName: "",
  suffixName: "",
  sex: "",
  civilStatus: "",
  maidenLastName: "",
  maidenFirstName: "",
  maidenMiddleName: "",
  citizenship: "Filipino",
  dateOfBirth: "",
  birthplace: "",
  tin: "",
  eligibility: "",

  // Contact information
  emailAddress: "",
  mobileNumber: "",
  residentialAddress: "",

  // Selecting this drives everything below it
  plantillaId: "",

  // Auto-filled from the selected plantilla item (read-only)
  positionId: "",
  itemSequence: "",
  itemYear: "",
  area_code: "",
  salaryGrade: "",
  areaType: "",
  positionLevel: "",

  // User-entered — the item's pre-loaded step is just a starting default,
  // not necessarily what this hire starts at
  step: "",

  // Auto-filled from the selected plantilla item
  ppaAttribution: "",
  operatingUnit: "",
  placeOfAssignmentId: "",
  employmentStatusId: "",
};

export default function AddForm({ onClose, onEmployeeAdded }) {
  const [formData, setFormData] = useState(initialFormData);
  const [dropdowns, setDropdowns] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [optionsError, setOptionsError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [suffixExpanded, setSuffixExpanded] = useState(false);
  const [maidenExpanded, setMaidenExpanded] = useState(false);
  const [maidenFirstNameTouched, setMaidenFirstNameTouched] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const formDataRef = useRef(initialFormData);

  useEffect(() => {
    formDataRef.current = formData;
  });

  // Auto-expand optional name sections on first load if values already exist
  // (e.g. a restored draft), so saved information is visible for editing.
  useEffect(() => {
    const d = formDataRef.current;
    if (d.suffixName) setSuffixExpanded(true);
    if (d.maidenLastName || d.maidenFirstName || d.maidenMiddleName) {
      setMaidenExpanded(true);
    }
  }, []);

  // The name-view switch only exists for married employees; otherwise the
  // form stays on Current Name and any previously entered maiden values are
  // preserved in state (rendering-only condition).
  // (Reset is handled in handleComboSelect so we don't call setState in an effect.)

  // Draft tracking identity: the signed-in account (set at login, cleared on
  // logout) — one user never sees another user's draft.
  const [draftUserEmail] = useState(() => localStorage.getItem("hris_actor_email") || "");

  // Auto-save: everything typed here lives on in IndexedDB so a crash or an
  // accidental close keeps the entry. Restoring merges over the blank form so
  // fields a schema change removed simply fall back to defaults.
  const draft = useDraft({
    userEmail: draftUserEmail,
    formKey: "employee-add",
    loadDraftData: () => formDataRef.current,
    applyDraftData: (data) => {
      const next = { ...initialFormData, ...upperTextFields(data) };
      formDataRef.current = next;
      setFormData(next);
      if (next.suffixName) setSuffixExpanded(true);
      if (next.maidenLastName || next.maidenFirstName || next.maidenMiddleName) {
        setMaidenExpanded(true);
      }
      // Treat a restored maiden first name that differs from the current one
      // as manually overridden so it is not clobbered by auto-population.
      setMaidenFirstNameTouched(
        !!next.maidenFirstName && next.maidenFirstName !== next.firstName,
      );
    },
    clearData: () => {
      formDataRef.current = initialFormData;
      setFormData(initialFormData);
      setSuffixExpanded(false);
      setMaidenExpanded(false);
      setMaidenFirstNameTouched(false);
    },
    // Fields restored to this shape are not user input, so a cleared form
    // never leaves a draft behind.
    emptyData: initialFormData,
  });

  const loadDropdowns = useCallback(async () => {
    setOptionsError(null);

    try {
      const options = await getDropdownOptions();
      setDropdowns(options);
    } catch (err) {
      setOptionsError(err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDropdowns();
  }, [loadDropdowns]);

  const runLiveValidation = (name, data) => {
    if (!attempted) return;
    const source = data || formDataRef.current;
    const message = validateField(name, source[name], { dropdowns });
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[name] = message;
      else delete next[name];
      return next;
    });
  };

  const handleChange = (e) => {
    const { name } = e.target;
    const value = upperTextValue(name, e.target.value);
    let next = { ...formDataRef.current, [name]: value };
    // Maiden First Name inherits the current First Name unless the user
    // has manually overridden it.
    if (name === "firstName" && !maidenFirstNameTouched) {
      next = { ...next, maidenFirstName: value };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (name === "firstName" && !maidenFirstNameTouched) {
      runLiveValidation("maidenFirstName", next);
    }
    if (name === "maidenFirstName") {
      setMaidenFirstNameTouched(true);
    }
  };

  // TIN is dash-formatted as the user types; the formatted value is what's
  // stored/displayed, while validation and the submitted payload work on digits.
  const handleTinChange = (e) => {
    const next = { ...formDataRef.current, tin: formatTinInput(e.target.value) };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation("tin", next);
  };

  const handleComboSelect = (name, val) => {
    let next = { ...formDataRef.current, [name]: val };
    // Maiden name is only offered for married female personnel. Mirror the
    // current first name when the section becomes applicable and the user has
    // not manually overridden it. Values are preserved in state when hidden.
    const nowFemale = name === "sex" ? val === "Female" : formDataRef.current.sex === "Female";
    const nowMarried = name === "civilStatus" ? val === "Married" : formDataRef.current.civilStatus === "Married";
    if (nowFemale && nowMarried && !maidenFirstNameTouched && !(next.maidenFirstName || "").trim()) {
      next = { ...next, maidenFirstName: toUpperName(next.firstName) };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (nowFemale && nowMarried && (next.maidenFirstName || "").trim()) {
      runLiveValidation("maidenFirstName", next);
    }
  };

  // Selecting a Plantilla Item auto-fills position, item sequence/year,
  // salary grade, area type, position level, and the default
  // operating unit / place of assignment — pulled straight from that
  // item's row in the DB. Step defaults to "1" when a valid item is selected;
  // clearing the selection also resets step.
  const handlePlantillaSelect = (name, value) => {
    const item = dropdowns?.vacantPlantillaItems?.find(
      (v) => String(v.plantilla_id) === String(value),
    );

    const next = {
      ...formDataRef.current,
      plantillaId: value,
      positionId: item?.position_id ?? "",
      itemSequence: item?.item_number ?? "",
      itemYear: item?.plantilla_year ?? "",
      area_code: item?.area_code ?? "",
      salaryGrade: item?.salary_grade_value ?? "",
      areaType: item?.area_type_code ?? "",
      positionLevel: item?.position_level_code ?? "",
      ppaAttribution: item?.p_pa_attribute ?? "",
      operatingUnit: item?.operating_unit_id ?? "",
      placeOfAssignmentId: item?.place_id ?? "",
      step: item ? "1" : "",
    };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation("plantillaId", next);
    runLiveValidation("step", next);
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    const { fields, isValid } = validateForm(formDataRef.current, { dropdowns });
    if (!isValid) {
      setAttempted(true);
      setFieldErrors(fields);
      setError("Please fix the highlighted fields below.");
      focusFirstError(Object.keys(fields));
      return;
    }

    setError(null);
    setFieldErrors({});
    setReviewing(true);
  };

  const confirmRegistration = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const savedEmployee = await createEmployee(
        buildPayload(formDataRef.current, { employmentType: "Official" }),
      );
      // The backend confirmed the registration - reload the list and show a
      // compact toast. The draft's job is done either way.
      await draft.clear();
      showSuccess("Employee added successfully.", { key: "employee-add" });
      if (onEmployeeAdded) onEmployeeAdded(savedEmployee);
      onClose();
    } catch (err) {
      setAttempted(true);
      setReviewing(false);
      if (err.fields) {
        setFieldErrors(mapServerFieldErrors(err.fields));
        setError("Please fix the highlighted fields below.");
      } else {
        setError(err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

const [currentTime, setCurrentTime] = useState(
  new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }),
);

useEffect(() => {
  const timer = setInterval(() => {
    setCurrentTime(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );
  }, 1000);

  return () => clearInterval(timer);
}, []);

const today = formatToday();

  if (!dropdowns) {
    return createPortal(
      // Fixed Light Mode: the Add form never follows a dark app theme.
      <div className="overlay force-light-theme" onClick={onClose}>
        <div className="modal" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div className="form-header">
              <button
                type="button"
                className="close-btn"
                onClick={onClose}
                aria-label="Close"
              >
                <X />
              </button>
              <div className="logo-placeholder">
                <img src={Logo} alt="Department of Transportation Logo" />
              </div>
              <div className="date-time-block">
                <span className="date-today">Date: {today}</span>
                <span className="time-today">Time: {currentTime}</span>
              </div>
            </div>
          </div>
          {optionsError ? (
              <LoadStateMessage
                variant="error"
                title="Couldn't load form options"
                detail={optionsError}
              />
            ) : (
              <LoadStateMessage variant="loading" title="Loading form..." />
            )}
        </div>
      </div>,
      document.body,
    );
  }

  const selectedItem = dropdowns.vacantPlantillaItems?.find(
    (v) => String(v.plantilla_id) === String(formData.plantillaId),
  );

  return createPortal(
    // Fixed Light Mode: the Add form never follows a dark app theme.
    <div className="overlay force-light-theme" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div className="form-header">
            <button
              type="button"
              className="close-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X />
            </button>
            <div className="logo-placeholder">
              <img src={Logo} alt="Department of Transportation Logo" />
            </div>
            <div className="date-time-block">
              <span className="date-today">Date: {today}</span>
              <span className="time-today">Time: {currentTime}</span>
            </div>
          </div>
          <h2 className="form-title">Plantilla Employee Add Form</h2>
          <div style={{ textAlign: "center", marginBottom: "6px" }}>
            <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} />
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="modal-body" autoComplete="off">
          {draft.hasRestore && (
            <div className="draft-restore-bar" role="alert">
              <div className="draft-restore-bar__text">
                <strong>Draft found.</strong> You have an unsaved draft. Would
                you like to continue where you left off?
              </div>
              <div className="draft-restore-bar__actions">
                <button type="button" onClick={draft.chooseDiscard}>
                  Discard
                </button>
                <button
                  type="button"
                  className="draft-restore-bar__continue"
                  onClick={draft.chooseRestore}
                >
                  Continue draft
                </button>
              </div>
            </div>
          )}

          {!reviewing && (
          <>
          <section className="form-section">
            <h3>Personal Information</h3>

            <h4 className="form-subheading">
              Full Name <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <Field
                label="Last Name"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.lastName}
              />
              <Field
                label="First Name"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.firstName}
              />
              <Field
                label="Middle Name"
                name="middleName"
                value={formData.middleName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.middleName}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", marginBottom: "8px" }}>
              <button
                type="button"
                style={{ ...maidenToggleStyle, margin: 0 }}
                aria-expanded={suffixExpanded}
                onClick={() => setSuffixExpanded((v) => !v)}
              >
                {suffixExpanded ? "− Hide suffix" : "+ Add suffix (optional)"}
              </button>

              {showMaidenName(formData) && (
                <button
                  type="button"
                  style={{ ...maidenToggleStyle, margin: 0 }}
                  aria-expanded={maidenExpanded}
                  onClick={() => setMaidenExpanded((v) => !v)}
                >
                  {maidenExpanded ? "− Hide maiden name" : "+ Add maiden name (optional)"}
                </button>
              )}
            </div>

            {suffixExpanded && (
              <div className="form-row">
                <Field
                  label="Suffix"
                  name="suffixName"
                  value={formData.suffixName}
                  onChange={handleChange}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && e.target.value) {
                      e.preventDefault();
                      handleChange({ target: { name: "suffixName", value: "" } });
                    }
                  }}
                  autoComplete="off"
                  maxLength={SUFFIX_MAX}
                  error={fieldErrors.suffixName}
                  wrapperStyle={{ flex: "0 1 260px" }}
                />
              </div>
            )}

            {showMaidenName(formData) && maidenExpanded && (
              <div className="form-row">
                <Field
                  label="Maiden Last Name"
                  name="maidenLastName"
                  value={formData.maidenLastName}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  error={fieldErrors.maidenLastName}
                />
                <Field
                  label="Maiden First Name"
                  name="maidenFirstName"
                  value={formData.maidenFirstName}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  error={fieldErrors.maidenFirstName}
                />
                <Field
                  label="Maiden Middle Name"
                  name="maidenMiddleName"
                  value={formData.maidenMiddleName}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  error={fieldErrors.maidenMiddleName}
                />
              </div>
            )}

            <h4 className="form-subheading">
              Identity <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <SexRadio 
                label="Sex"
                name="sex"
                value={formData.sex}
                onSelect={handleComboSelect}
                error={fieldErrors.sex}
                options={[
                  { value: "Male", label: "Male" },
                  { value: "Female", label: "Female" },
                ]}
              />
              <ComboField
                label="Civil Status"
                name="civilStatus"
                value={formData.civilStatus}
                onSelect={handleComboSelect}
                error={fieldErrors.civilStatus}
                options={upperOptions([
                  { value: "Single", label: "Single" },
                  { value: "Married", label: "Married" },
                  { value: "Widowed", label: "Widowed" },
                  { value: "Separated", label: "Separated" },
                  { value: "Divorced", label: "Divorced" },
                ])}
              />
              <ComboField
                label="Citizenship"
                name="citizenship"
                value={formData.citizenship}
                onSelect={handleComboSelect}
                error={fieldErrors.citizenship}
                options={upperOptions([
                  { value: "Filipino", label: "Filipino" },
                  { value: "Dual Citizenship", label: "Dual Citizenship" },
                  { value: "Foreign National", label: "Foreign National" },
                ])}
              />
            </div>
  
            <div className="form-row">
              <DatePicker
                label="Date of Birth"
                type="date"
                name="dateOfBirth"
                value={formData.dateOfBirth}
                onChange={handleChange}
                error={fieldErrors.dateOfBirth}
                allowClear
                showClearIcon
                defaultDate={new Date("1990, 1, 1")}
              />
              <Field
                label="Birthplace (Optional)"
                name="birthplace"
                value={formData.birthplace}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.birthplace}
              />
              <Field
                label="TIN"
                name="tin"
                value={formData.tin}
                onChange={handleTinChange}
                inputMode="numeric"
                error={fieldErrors.tin}
              />
            </div>

            <h4 className="form-subheading">Contact Information</h4>
            <div className="form-row">
              <Field
                label="Email Address (optional)"
                type="email"
                name="emailAddress"
                value={formData.emailAddress}
                onChange={handleChange}
                autoComplete="off"
                maxLength={254}
                error={fieldErrors.emailAddress}
              />
              <PhoneField
                label="Mobile Number"
                name="mobileNumber"
                value={formData.mobileNumber}
                onChange={handleComboSelect}
                error={fieldErrors.mobileNumber}
              />
            </div>
            <div className="form-row">
              <Field
                label="Residential Address (optional)"
                name="residentialAddress"
                value={formData.residentialAddress}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.residentialAddress}
              />
            </div>

            <h4 className="form-subheading">
              Qualifications & History <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <Field
                label="Eligibility"
                name="eligibility"
                value={formData.eligibility}
                onChange={handleChange}
                maxLength={150}
                error={fieldErrors.eligibility}
              />
            </div>

            <h4 className="form-subheading">
              Status <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <ComboField
                label="Employment Status"
                name="employmentStatusId"
                value={formData.employmentStatusId}
                onSelect={handleComboSelect}
                error={fieldErrors.employmentStatusId}
                wrapperStyle={{ flex: "0 1 260px" }}
                options={upperOptions(dropdowns.employmentStatuses.map((s) => ({
                  value: s.employment_status_id,
                  label: s.employment_status_name,
                })))}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Plantilla Information</h3>

            <h4 className="form-subheading">
              Plantilla Item <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <PlantillaComboField
                label="Plantilla Item No."
                name="plantillaId"
                value={formData.plantillaId}
                onSelect={handlePlantillaSelect}
                error={fieldErrors.plantillaId}
                options={upperOptions((dropdowns.vacantPlantillaItems || []).map((v) => ({
                  value: v.plantilla_id,
                  label: `${v.office_code}-${v.position_code}-${v.item_number}-${v.plantilla_year}`,
                })))}
              />
            </div>

            <div className="form-row">
              <Field
                label="Position Title"
                name="positionTitle"
                value={selectedItem ? ` ${toUpperText(selectedItem.position_title)}` : ""}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Salary Grade"
                name="salaryGrade"
                value={formData.salaryGrade}
                readOnly
                disabled
              />
              <Field
                label="Step"
                name="step"
                value={formData.step}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Code"
                name="areaCode"
                value={selectedItem?.area_code ?? ""}
                readOnly
                disabled
              />
              <Field
                label="Area Type"
                name="areaTypeDisplay"
                value={toUpperText(selectedItem?.area_type_name) ?? ""}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Position Level"
                name="positionLevelDisplay"
                value={selectedItem ? toUpperText(selectedItem.position_level_name) : ""}
                readOnly
                disabled
              />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <Field
                label="P/P/A Attribute"
                name="ppaAttribution"
                value={toUpperText(selectedItem?.p_pa_attribute) ?? ""}
                readOnly
                disabled
                error={fieldErrors.ppaAttribution}
              />
              <Field
                label="Operating Unit"
                name="operatingUnit"
                value={toUpperText(selectedItem?.operating_unit_name) ?? ""}
                readOnly
                disabled
                error={fieldErrors.operatingUnit}
              />
            </div>
            <div className="form-row">
              <Field
                label="Place of Assignment"
                name="placeOfAssignmentId"
                value={toUpperText(selectedItem?.plantilla_place_name) ?? ""}
                readOnly
                disabled
                error={fieldErrors.placeOfAssignment}
              />
            </div>
          </section>

          </>
          )}

          {reviewing && (
            <section className="form-section review-section">
              <h3>Review Registration</h3>
              <h4 className="form-subheading">Personal Information</h4>
              <div className="review-grid">
                <div><span>Name</span><strong>{[[formData.lastName], [formData.firstName, formData.middleName, formData.suffixName].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</strong></div>
                {(formData.maidenLastName || formData.maidenFirstName || formData.maidenMiddleName) && (
                  <div><span>Maiden Name</span><strong>{[formData.maidenLastName, formData.maidenFirstName, formData.maidenMiddleName].filter(Boolean).join(" ") || "—"}</strong></div>
                )}
                <div><span>Sex</span><strong>{formData.sex || "—"}</strong></div>
                <div><span>Civil Status</span><strong>{formData.civilStatus || "—"}</strong></div>
                <div><span>Citizenship</span><strong>{formData.citizenship || "—"}</strong></div>
                <div><span>Date of Birth</span><strong>{formData.dateOfBirth ? formatDisplayDate(formData.dateOfBirth) : "—"}</strong></div>
                {formData.birthplace && (
                  <div><span>Birthplace</span><strong>{formData.birthplace}</strong></div>
                )}
                <div><span>TIN</span><strong>{formData.tin || "—"}</strong></div>
                {formData.eligibility && (
                  <div><span>Eligibility</span><strong>{formData.eligibility}</strong></div>
                )}
                <div><span>Employment Status</span><strong>{dropdowns?.employmentStatuses?.find((s) => String(s.employment_status_id) === String(formData.employmentStatusId))?.employment_status_name || formData.employmentStatusId || "—"}</strong></div>
                {formData.emailAddress && (
                  <div><span>Email Address</span><strong>{formData.emailAddress}</strong></div>
                )}
                {formData.mobileNumber && (
                  <div><span>Mobile Number</span><strong>{formData.mobileNumber}</strong></div>
                )}
                {formData.residentialAddress && (
                  <div><span>Residential Address</span><strong>{formData.residentialAddress}</strong></div>
                )}
              </div>
              <h4 className="form-subheading">Plantilla Assignment</h4>
              <div className="review-grid">
                <div><span>Item</span><strong>{selectedItem?.item_number || "—"}</strong></div>
                <div><span>Position</span><strong>{selectedItem?.position_title || "—"}</strong></div>
                <div><span>Salary Grade</span><strong>{formData.salaryGrade || "—"}</strong></div>
                <div><span>Step</span><strong>{formData.step || "1"}</strong></div>
                <div><span>Place of Assignment</span><strong>{selectedItem?.plantilla_place_name || "—"}</strong></div>
                {selectedItem?.plantilla_year && (
                  <div><span>Item Year</span><strong>{selectedItem.plantilla_year}</strong></div>
                )}
                {selectedItem?.area_code && (
                  <div><span>Code</span><strong>{selectedItem.area_code}</strong></div>
                )}
                {selectedItem?.area_type_name && (
                  <div><span>Area Type</span><strong>{selectedItem.area_type_name}</strong></div>
                )}
                {selectedItem?.position_level_name && (
                  <div><span>Position Level</span><strong>{selectedItem.position_level_name}</strong></div>
                )}
                {selectedItem?.p_pa_attribute && (
                  <div><span>P/P/A Attribute</span><strong>{selectedItem.p_pa_attribute}</strong></div>
                )}
                {selectedItem?.operating_unit_name && (
                  <div><span>Operating Unit</span><strong>{selectedItem.operating_unit_name}</strong></div>
                )}
              </div>
            </section>
          )}

          {optionsError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load form options"
              detail={optionsError}
            />
          ) : error ? (
            <div className="form-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="form-actions">
            {reviewing ? (
              <button
                type="button"
                onClick={() => setReviewing(false)}
                className="cancel-btn"
                disabled={isSubmitting}
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="cancel-btn"
                disabled={isSubmitting}
              >
                Cancel
              </button>
            )}
            {reviewing ? (
              <button
                type="button"
                className="submit-btn"
                onClick={confirmRegistration}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Saving…" : "Confirm & Save"}
              </button>
            ) : (
              <button
                type="submit"
                className="submit-btn"
                disabled={isSubmitting}
              >
                Review
              </button>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
