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
  maiden_name: { label: "Maiden Name", control: "text" },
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

  return (
    <input
      type="text"
      name={field}
      value={upperTextValue(field, value)}
      onChange={(event) => onChange(field, upperTextValue(field, event.target.value))}
      placeholder={`Enter ${meta.label.toLowerCase()}`}
      aria-label={meta.label}
      aria-invalid={Boolean(error)}
    />
  );
}

export default function PersonalInfoForm({
  values,
  onChange,
  errors = {},
  fields = [],
}) {
  return (
    <div className="personal-info-edit">
      {fields.map((field) => {
        const meta = FIELD_META[field];
        if (!meta) return null;

        // Maiden Name renders only for married employees. Pages name their
        // civil-status key differently (civil_status_code vs civil_status), so
        // accept either. Hiding the row never deletes the stored value — the
        // page keeps it in its draft/state and the backend preserves it.
        if (field === "maiden_name" || field === "maiden_first_name" ||
            field === "maiden_middle_name" || field === "maiden_last_name") {
          const civilStatus =
            values?.civil_status_code ?? values?.civil_status ?? "";
          const sex = values?.sex ?? "";
          if (civilStatus !== "Married" || sex !== "Female") return null;
        }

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
      })}
    </div>
  );
}
