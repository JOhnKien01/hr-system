import { Fragment, useState } from "react";
import DatePicker from "./DatePicker";
import SexRadio from "./SexRadio";
import AutoGrowTextarea from "./AutoGrowTextarea";
import { ComboField } from "./FormFields";
import { dateInputValue } from "../utils/dateInput";
import {
  CIVIL_STATUS_OPTIONS,
  CITIZENSHIP_OPTIONS,
} from "../utils/profileOptions";
import { formatTinInput, TIN_MAX_DIGITS } from "../utils/tin";
import { formatMobileSubscriber, mobileDigits } from "../utils/validation";
import { upperOptions, upperTextValue } from "../utils/nameFormat";
import {
  hasMaidenNameValue,
  hasSuffixValue,
  maidenToggleStyle,
  showMaidenName,
  SUFFIX_MAX,
} from "../utils/personnelName";
import "../styles/components/PersonalInfoForm.css";

/*
 * Shared Personal Information edit form — one layout for the Employee
 * Profile and the Contract of Service / Job Order Profile.
 *
 * The page owns the data: `values` is its draft object, `onChange(field,
 * value)` updates it, and `errors[field]` (optional) renders the message
 * under the control. Columns are driven by `fields`, so each page keeps
 * exactly the keys its own API expects (tin vs tin_id, civil_status vs
 * civil_status_code, ...) without a second form implementation.
 */

const FIELD_META = {
  first_name: { label: "First Name", control: "text" },
  middle_name: { label: "Middle Name", control: "text" },
  last_name: { label: "Last Name", control: "text" },
  suffix_name: { label: "Suffix", control: "text", maxLength: SUFFIX_MAX },
  sex: { label: "Sex", control: "sex" },
  date_of_birth: { label: "Date of Birth", control: "date" },
  birthplace: { label: "Birthplace", control: "text" },
  civil_status: {
    label: "Civil Status",
    control: "combo",
    options: upperOptions(CIVIL_STATUS_OPTIONS),
  },
  civil_status_code: {
    label: "Civil Status",
    control: "combo",
    options: upperOptions(CIVIL_STATUS_OPTIONS),
  },
  maiden_first_name: { label: "Maiden First Name", control: "text" },
  maiden_middle_name: { label: "Maiden Middle Name", control: "text" },
  maiden_last_name: { label: "Maiden Last Name", control: "text" },
  citizenship: {
    label: "Citizenship",
    control: "combo",
    options: upperOptions(CITIZENSHIP_OPTIONS),
  },
  citizenship_code: {
    label: "Citizenship",
    control: "combo",
    options: upperOptions(CITIZENSHIP_OPTIONS),
  },
  tin: { label: "TIN Number", control: "tin" },
  tin_id: { label: "TIN ID", control: "tin" },
  eligibility: { label: "Eligibility", control: "textarea" },
  email_address: { label: "Email Address", control: "text" },
  mobile_number: { label: "Mobile Number", control: "mobile" },
  residential_address: { label: "Residential Address", control: "textarea" },
  email: { label: "Email", control: "text" },
  contact_number: { label: "Phone Number", control: "mobile" },
};

// Label | control row. Every row shares the same grid tracks, so labels and
// the left/right edges of the controls line up.
function PersonalField({ label, error, children }) {
  return (
    <div className={`personal-info-field${error ? " has-error" : ""}`}>
      <span className="personal-info-label">{label}</span>

      <div className="personal-info-control">
        {children}

        {error && (
          <p className="personal-info-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function FieldControl({ field, meta, value, error, onChange }) {
  if (meta.control === "sex") {
    return (
      <SexRadio
        name={field}
        value={value}
        onSelect={(name, next) => onChange(field, next)}
      />
    );
  }

  if (meta.control === "date") {
    return (
      <DatePicker
        name={field}
        value={dateInputValue(value)}
        onChange={(event) => onChange(field, event.target.value ?? "")}
        allowClear
        showClearIcon
        placeholder={`Select ${meta.label.toLowerCase()}`}
      />
    );
  }

  if (meta.control === "combo") {
    return (
      <ComboField
        label={meta.label}
        name={field}
        value={value}
        onSelect={(name, next) => onChange(field, next)}
        options={meta.options}
        showChevron
        placeholder={`Select ${meta.label.toLowerCase()}`}
      />
    );
  }

  if (meta.control === "tin") {
    return (
      <input
        type="text"
        name={field}
        value={formatTinInput(value)}
        onChange={(event) => onChange(field, formatTinInput(event.target.value))}
        inputMode="numeric"
        maxLength={TIN_MAX_DIGITS + 4}
        placeholder="Enter TIN"
        aria-label={meta.label}
        aria-invalid={Boolean(error)}
      />
    );
  }

  if (meta.control === "mobile") {
    // PH mobile: fixed "+63" prefix, subscriber digits grouped as they are
    // typed. The draft always holds the canonical "+639XXXXXXXXX" value so
    // saving can never store a broken number.
    return (
      <div className="personal-info-phone">
        <span className="personal-info-phone__prefix">+63</span>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          name={field}
          value={formatMobileSubscriber(value)}
          onChange={(event) => {
            const digits = mobileDigits(event.target.value);
            onChange(field, digits ? `+63${digits}` : "");
          }}
          placeholder="917 123 4567"
          aria-label={meta.label}
          aria-invalid={Boolean(error)}
        />
      </div>
    );
  }

  if (meta.control === "textarea") {
    return (
      <AutoGrowTextarea
        name={field}
        value={upperTextValue(field, value)}
        onChange={(event) => onChange(field, upperTextValue(field, event.target.value))}
        placeholder={`Enter ${meta.label.toLowerCase()}`}
        aria-label={meta.label}
        aria-invalid={Boolean(error)}
      />
    );
  }

    // Suffix is treated as a single token: one Backspace clears the whole
  // value instead of deleting it character by character.
  const isSuffix = field === "suffix_name";

  return (
    <input
      type="text"
      name={field}
      value={upperTextValue(field, value)}
      onChange={(event) => onChange(field, upperTextValue(field, event.target.value))}
      onKeyDown={
        isSuffix
          ? (event) => {
              if (event.key === "Backspace" && String(value || "").trim()) {
                event.preventDefault();
                onChange(field, "");
              }
            }
          : undefined
      }
      placeholder={`Enter ${meta.label.toLowerCase()}`}
      aria-label={meta.label}
      aria-invalid={Boolean(error)}
      maxLength={meta.maxLength}
      readOnly={field === "maiden_first_name"}
    />
  );
}

const MAIDEN_FIELDS = new Set([
  "maiden_first_name",
  "maiden_middle_name",
  "maiden_last_name",
]);

const SUFFIX_FIELDS = new Set(["suffix_name"]);
const PRIMARY_NAME_FIELDS = new Set(["last_name", "first_name", "middle_name"]);

export default function PersonalInfoForm({
  values,
  onChange,
  errors = {},
  fields = [],
}) {
  const hasSuffix = fields.some((field) => SUFFIX_FIELDS.has(field));
  const maidenFields = fields.filter((field) => MAIDEN_FIELDS.has(field));
  const hasMaiden = maidenFields.length > 0;
  const maidenAvailable = hasMaiden && showMaidenName(values);

  const [suffixExpanded, setSuffixExpanded] = useState(() => hasSuffixValue(values));
  const [maidenExpanded, setMaidenExpanded] = useState(
    () => showMaidenName(values) && hasMaidenNameValue(values),
  );

  const lastPrimaryNameIndex = fields.reduce(
    (last, field, index) => (PRIMARY_NAME_FIELDS.has(field) ? index : last),
    -1,
  );

  const renderField = (field) => {
    const meta = FIELD_META[field];
    if (!meta) return null;
    const value = values?.[field] ?? "";
    const error = errors[field];
    return (
      <PersonalField key={field} label={meta.label} error={error}>
        <FieldControl
          field={field}
          meta={meta}
          value={value}
          error={error}
          onChange={onChange}
        />
      </PersonalField>
    );
  };

  const optionalControls =
    (hasSuffix || hasMaiden) && lastPrimaryNameIndex >= 0 ? (
      <div key="optional-name-controls" className="personal-info-optional-controls">
        {hasSuffix && (
          <button
            type="button"
            style={maidenToggleStyle}
            aria-expanded={suffixExpanded}
            disabled={hasSuffixValue(values)}
            onClick={() => setSuffixExpanded((previous) => !previous)}
          >
            {suffixExpanded ? "− Hide suffix" : "+ Add suffix (optional)"}
          </button>
        )}
        {maidenAvailable && (
          <button
            type="button"
            style={maidenToggleStyle}
            aria-expanded={maidenExpanded}
            onClick={() => setMaidenExpanded((previous) => !previous)}
          >
            {maidenExpanded ? "− Hide maiden name" : "+ Add maiden name (optional)"}
          </button>
        )}
      </div>
    ) : null;

  return (
    <div className="personal-info-edit">
      {fields.map((field, index) => {
        const meta = FIELD_META[field];
        if (!meta) return null;
        if (SUFFIX_FIELDS.has(field) || MAIDEN_FIELDS.has(field)) return null;

        const rendered = renderField(field);
        if (index !== lastPrimaryNameIndex) return rendered;

        return (
          <Fragment key={`${field}-with-optional`}>
            {rendered}
            {optionalControls}
            {hasSuffix && (suffixExpanded || hasSuffixValue(values)) && renderField("suffix_name")}
            {maidenAvailable && maidenExpanded && maidenFields.map(renderField)}
          </Fragment>
        );
      })}
    </div>
  );
}
