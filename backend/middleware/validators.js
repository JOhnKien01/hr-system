const { body, param, query } = require('express-validator');

// =========================================================================
// Reusable backend validation rules
// =========================================================================
//
// This module is the single source of truth for request validation on the
// backend. It mirrors the business rules already enforced by the reusable
// frontend validation (frontend/src/utils/validation.js), but is fully
// independent of it — every rule here is derived from the MySQL schema and
// the fields each endpoint actually consumes.
//
// Each exported array is a list of express-validator chains that are mounted
// on a route, followed by the shared `handleValidationErrors` middleware
// (middleware/validate.js) which converts the collected errors into a
// consistent { error, fields } response.

// ── Schema-derived constants ────────────────────────────────────────────────

const CIVIL_STATUS_OPTIONS = ['Single', 'Married', 'Widowed', 'Separated', 'Divorced'];
const CITIZENSHIP_OPTIONS = ['Filipino', 'Dual Citizenship', 'Foreign National'];
const SEX_OPTIONS = ['Male', 'Female'];
const EMPLOYMENT_TYPE_OPTIONS = ['Official', 'Contract'];

const NAME_PATTERN = /^[A-Za-z\u00C0-\u024F\u2019'.-]+(?: [A-Za-z\u00C0-\u024F\u2019'.-]+)*$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^\+639\d{9}$/;
const TIN_PATTERN = /^\d{12}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const NAME_MAX = 255;
const SUFFIX_MAX = 50;
const EMAIL_MAX = 254;
const ADDRESS_MAX = 255;
const ELIGIBILITY_MAX = 150;
const TIN_MAX = 12;
const STEP_MAX = 8;

// ── Rule helpers ─────────────────────────────────────────────────────────────

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

// True for real calendar dates like 2024-02-29; false for 2023-02-29 etc.
function isValidDateString(value) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return false;
  return !Number.isNaN(new Date(year, month - 1, day).getTime());
}

// Salary values may arrive with thousand separators (e.g. "30,000").
function isNumericLike(value) {
  const normalized = String(value).replace(/,/g, '').trim();
  return normalized === '' || Number.isFinite(Number(normalized));
}

function isTrimmedNonEmpty(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

// ── Reusable field rules ──────────────────────────────────────────────────────

// Optional string with an upper length bound.
const optionalTextRule = (field, label, max, message) =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max })
    .withMessage(`${label} must be ${max} characters or fewer`);

// Optional positive whole number (converts the value with toInt()).
const optionalIntegerRule = (field, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .toInt()
    .isInt()
    .withMessage(`${label} must be a whole number`);

// Optional positive whole number in the range 1..STEP_MAX.
const stepRule = (field = 'step', label = 'Step') =>
  body(field)
    .optional({ values: 'falsy' })
    .toInt()
    .isInt({ min: 1, max: STEP_MAX })
    .withMessage(`${label} must be between 1 and ${STEP_MAX}`);

// Optional currency-style value that must be numeric when present. The range
// mirrors the service_record.salary DECIMAL(12,2) column so oversized values
// become a clean validation error instead of a MySQL "out of range" 500.
const salaryRule = (field = 'salary') =>
  body(field)
    .optional({ values: 'falsy' })
    .custom(isNumericLike)
    .withMessage('Salary must be a valid numeric value')
    .custom((value) => {
      const number = Number(String(value).replace(/,/g, '').trim());
      return number >= 0 && number <= 99999999.99;
    })
    .withMessage('Salary must be between 0 and 99,999,999.99');

// Optional YYYY-MM-DD date that must be a real calendar date when present.
const isoDateRule = (field, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString)
    .withMessage(`Enter a valid ${label}.`);

// Required person-name: non-empty, sane length, letters/space/hyphen/apostrophe.
// `when` is optional: pass a condition to validate only when the request
// carries the field at all (the contract PUT is a partial update).
const nameRule = (field, label, when) => {
  const chain = body(field);
  if (when) chain.if(when);
  return chain
    .trim()
    .notEmpty().withMessage(`${label} is required`).bail()
    .isLength({ min: 2, max: NAME_MAX }).withMessage(`${label} must be between 2 and ${NAME_MAX} characters`).bail()
    .matches(NAME_PATTERN).withMessage(`${label} can only contain letters, spaces, hyphens, and apostrophes`);
};

// Optional variant of nameRule (middle name).
const optionalNameRule = (field, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: NAME_MAX }).withMessage(`${label} must be ${NAME_MAX} characters or fewer`).bail()
    .matches(NAME_PATTERN).withMessage(`${label} can only contain letters, spaces, hyphens, and apostrophes`);

// Required value that must belong to an allowlist (sex, civil status, ...).
const optionRule = (field, label, options) =>
  body(field)
    .trim()
    .notEmpty().withMessage(`${label} is required`).bail()
    .isIn(options).withMessage(`Please choose a valid ${label.toLowerCase()}.`);

// Optional value that must belong to an allowlist when provided (civil status).
const optionalOptionRule = (field, label, options) =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isIn(options).withMessage(`Please choose a valid ${label.toLowerCase()}.`);

// Real calendar date, at least 1900, not in the future.
function isPlausibleBirthDate(value) {
  if (!isValidDateString(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (year < 1900) return false;
  return parsed <= today;
}

// Required YYYY-MM-DD date of birth.
const dateOfBirthRule = (field, label = 'Date of birth') =>
  body(field)
    .trim()
    .notEmpty().withMessage(`${label} is required`).bail()
    .custom(isValidDateString).withMessage('Enter a valid date of birth.').bail()
    .custom(isPlausibleBirthDate).withMessage('Date of birth looks invalid or is in the future.');

// Optional variant for partial updates: an empty/omitted value is left alone.
const optionalDateOfBirthRule = (field, label = 'Date of birth') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage(`Enter a valid ${label.toLowerCase()}.`).bail()
    .custom(isPlausibleBirthDate).withMessage('Date of birth looks invalid or is in the future.');

// Optional TIN: exactly TIN_MAX digits once separators are removed. Dashes,
// spaces and commas are accepted as display formatting (the forms show the
// TIN that way) — every other character is rejected.
const tinRule = (field, label = 'TIN') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .custom((value) => TIN_PATTERN.test(String(value).replace(/[- ,]/g, '')))
    .withMessage(`Enter a valid TIN (exactly ${TIN_MAX} digits, digits only).`);

const emailRule = (field, label = 'Email address') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: EMAIL_MAX }).withMessage(`${label} must be ${EMAIL_MAX} characters or fewer`).bail()
    .matches(EMAIL_PATTERN).withMessage('Enter a valid email address.');

const mobileRule = (field, label = 'Mobile number') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .custom((value) => !value || MOBILE_PATTERN.test(value))
    .withMessage('Enter a valid PH mobile number (e.g. +639171234567).');

const addressRule = (field, label = 'Residential address') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: ADDRESS_MAX }).withMessage(`${label} must be ${ADDRESS_MAX} characters or fewer`).bail()
    .custom((value) => /[A-Za-z0-9]/.test(value)).withMessage(`${label} appears to be invalid.`);

const eligibilityRule = (field, label = 'Eligibility') =>
  body(field)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: ELIGIBILITY_MAX }).withMessage(`${label} must be ${ELIGIBILITY_MAX} characters or fewer`).bail()
    .custom((value) => /[A-Za-z0-9]/.test(value)).withMessage(`${label} appears to be invalid or empty.`);

// ── Shared param rules ────────────────────────────────────────────────────────

const employeeIdParams = [
  param('id').isInt().withMessage('Invalid employee id'),
];

const serviceRecordParams = [
  param('id').isInt().withMessage('Invalid employee id'),
  param('srId').isInt().withMessage('Invalid service record id'),
];

const contractServiceRecordParams = [
  param('id').isInt().withMessage('Invalid employee id'),
  param('recordId').isInt().withMessage('Invalid contract history record id'),
];

const suspensionParams = [
  param('id').isInt().withMessage('Invalid employee id'),
  param('suspensionId').isInt().withMessage('Invalid suspension id'),
];

// ── Composed validation chains ────────────────────────────────────────────────

// POST /employees
exports.createEmployeeRules = [
  nameRule('firstName', 'First name'),
  optionalNameRule('middleName', 'Middle name'),
  optionalNameRule('maidenLastName', 'Maiden last name'),
  optionalNameRule('maidenFirstName', 'Maiden first name'),
  optionalNameRule('maidenMiddleName', 'Maiden middle name'),
  optionalTextRule('suffixName', 'Suffix', SUFFIX_MAX),
  nameRule('lastName', 'Last name'),
  optionRule('sex', 'Sex', SEX_OPTIONS),
  // Civil status is optional (the personnel column is nullable).
  optionalOptionRule('civilStatus', 'Civil status', CIVIL_STATUS_OPTIONS),
  optionRule('citizenship', 'Citizenship', CITIZENSHIP_OPTIONS),
  dateOfBirthRule('dateOfBirth'),
  optionalTextRule('birthplace', 'Birthplace (Optional)', 255),
  tinRule('tin'),
  tinRule('tinNumber'),
  emailRule('emailAddress'),
  mobileRule('mobileNumber'),
  addressRule('residentialAddress'),
  eligibilityRule('eligibility'),
  body('employmentType')
    .optional({ values: 'falsy' })
    .trim()
    .isIn(EMPLOYMENT_TYPE_OPTIONS)
    .withMessage('Please choose a valid employment type.'),
  // Plantilla item is required for Official hires (the default) and
  // ignored entirely for Contract hires.
  body('plantillaId')
    .if((value, { req }) => (req.body.employmentType || 'Official') === 'Official')
    .custom(isTrimmedNonEmpty).withMessage('Plantilla item is required').bail()
    .toInt()
    .isInt().withMessage('Please choose a valid plantilla item.'),
  stepRule('step'),
  isoDateRule('dateHired', 'date hired'),
  isoDateRule('engagementDate', 'contract start date'),
  isoDateRule('separationDate', 'contract end date'),
  isoDateRule('contract_start', 'contract start date'),
  isoDateRule('contract_end', 'contract end date'),
  // The role a contract holder was hired for (contract records only).
  // Required for Contract hires: it is the record's Position Title on the
  // COS/JO list and the contract profile. Whitespace-only counts as empty.
  body('position')
    .trim()
    .custom((value, { req }) => {
      // Official (plantilla) hires do not carry a contract position at all.
      if ((req.body.employmentType || 'Official') !== 'Contract') {
        if (value && String(value).length > NAME_MAX) {
          throw new Error(`Position Title must be ${NAME_MAX} characters or fewer`);
        }
        return true;
      }
      // Contract hires must name the role they were hired for.
      if (!isTrimmedNonEmpty(value)) throw new Error('Position Title is required');
      if (String(value).length > NAME_MAX) {
        throw new Error(`Position Title must be ${NAME_MAX} characters or fewer`);
      }
      return true;
    }),
  optionalIntegerRule('contractEmploymentTypeId', 'Contract employment type'),
  // Job Order / Contract of Service chosen by name on the contract form.
  body('statusName')
    .optional({ values: 'falsy' })
    .trim()
    .isIn(['Job Order', 'Contract of Service'])
    .withMessage('Please choose a valid employment status.'),
  // ── Classification guard: a payload must belong to ONE employment type. ──
  // Official hires must not carry contract-only fields, and vice versa.
  body('employmentType').custom((value, { req }) => {
    const type = value || 'Official';
    const contractOnly = ['engagementDate', 'separationDate', 'statusName', 'contractEmploymentTypeId', 'dateHired', 'contract_start', 'contract_end'];
    const officialOnly = ['plantillaId'];
    if (type === 'Contract' && officialOnly.some((k) => req.body[k])) {
      throw new Error('Contract personnel cannot have a plantilla assignment — use an Official employee for that.');
    }
    if (type === 'Official' && contractOnly.some((k) => req.body[k])) {
      throw new Error('Official employees cannot have contract dates or type — create them under Contract of Service instead.');
    }
    return true;
  }),
];

// POST /employees/bulk — validates { employees: [...] } by applying the same
// per-field rules as createEmployeeRules to every item via wildcard paths.
// Per-row value rules that depend on siblings (e.g. plantillaId is required
// for Official but not Contract) are enforced in the controller, since the
// wildcard rules here validate each field in isolation.
exports.bulkCreateEmployeesRules = [
  body('employees')
    .isArray({ min: 1 }).withMessage('Provide at least one employee').bail()
    .isArray({ max: 200 }).withMessage('A maximum of 200 employees can be created in one request'),
  nameRule('employees.*.firstName', 'First name'),
  optionalNameRule('employees.*.middleName', 'Middle name'),
  optionalNameRule('employees.*.maidenLastName', 'Maiden last name'),
  optionalNameRule('employees.*.maidenFirstName', 'Maiden first name'),
  optionalNameRule('employees.*.maidenMiddleName', 'Maiden middle name'),
  optionalTextRule('employees.*.suffixName', 'Suffix', SUFFIX_MAX),
  nameRule('employees.*.lastName', 'Last name'),
  optionRule('employees.*.sex', 'Sex', SEX_OPTIONS),
  // Civil status is optional (the personnel column is nullable).
  optionalOptionRule('employees.*.civilStatus', 'Civil status', CIVIL_STATUS_OPTIONS),
  optionRule('employees.*.citizenship', 'Citizenship', CITIZENSHIP_OPTIONS),
  dateOfBirthRule('employees.*.dateOfBirth'),
  optionalTextRule('employees.*.birthplace', 'Birthplace (Optional)', 255),
  tinRule('employees.*.tin'),
  tinRule('employees.*.tinNumber'),
  emailRule('employees.*.emailAddress'),
  mobileRule('employees.*.mobileNumber'),
  addressRule('employees.*.residentialAddress'),
  eligibilityRule('employees.*.eligibility'),
  body('employees.*.employmentType')
    .optional({ values: 'falsy' })
    .trim()
    .isIn(EMPLOYMENT_TYPE_OPTIONS)
    .withMessage('Please choose a valid employment type.'),
  // Required-per-Official is checked in the controller; here we only enforce
  // that a provided value is a valid id.
  body('employees.*.plantillaId')
    .optional({ values: 'falsy' })
    .toInt()
    .isInt().withMessage('Please choose a valid plantilla item.'),
  stepRule('employees.*.step'),
  isoDateRule('employees.*.dateHired', 'date hired'),
  optionalIntegerRule('employees.*.contractEmploymentTypeId', 'Contract employment type'),
];

// PUT /employees/:id
exports.updateEmployeeRules = [
  ...employeeIdParams,
  nameRule('first_name', 'First name'),
  optionalNameRule('middle_name', 'Middle name'),
  optionalNameRule('maiden_first_name', 'Maiden first name'),
  optionalNameRule('maiden_middle_name', 'Maiden middle name'),
  optionalNameRule('maiden_last_name', 'Maiden last name'),
  optionalTextRule('suffix_name', 'Suffix', SUFFIX_MAX),
  nameRule('last_name', 'Last name'),
  optionRule('sex', 'Sex', SEX_OPTIONS),
  // Civil status is optional (the personnel column is nullable).
  optionalOptionRule('civil_status_code', 'Civil status', CIVIL_STATUS_OPTIONS),
  optionRule('citizenship_code', 'Citizenship', CITIZENSHIP_OPTIONS),
  dateOfBirthRule('date_of_birth'),
  optionalTextRule('birthplace', 'Birthplace (Optional)', 255),
  tinRule('tin'),
  tinRule('tin_number'),
  eligibilityRule('eligibility'),
  optionalIntegerRule('plantillaId', 'Plantilla item'),
  stepRule('step'),
];

// True when the partial-update body carries this key at all. An omitted key
// means "leave the stored value untouched"; a present-but-empty key is an
// intentional clear and is still validated.
const bodyHas = (field) =>
  (value, { req }) => Object.prototype.hasOwnProperty.call(req.body || {}, field);

// PUT /employees/contract/:id — the contract profile sends the whole record
// with the edited field overridden (single-field edits send just that field).
// Every writable column is checked here so invalid formats or oversized values
// return a field-level 422/400 instead of a MySQL 500.
exports.updateContractEmployeeRules = [
  ...employeeIdParams,
  // Personnel basics. First/last name are required when carried; an omitted
  // key leaves the stored value untouched (legacy records stay editable).
  nameRule('first_name', 'First name', bodyHas('first_name')),
  optionalNameRule('middle_name', 'Middle name'),
  optionalNameRule('maiden_first_name', 'Maiden first name'),
  optionalNameRule('maiden_middle_name', 'Maiden middle name'),
  optionalNameRule('maiden_last_name', 'Maiden last name'),
  optionalTextRule('suffix_name', 'Suffix', SUFFIX_MAX),
  nameRule('last_name', 'Last name', bodyHas('last_name')),
  optionalOptionRule('sex', 'Sex', SEX_OPTIONS),
  optionalDateOfBirthRule('date_of_birth'),
  optionalTextRule('birthplace', 'Birthplace (Optional)', 255),
  // Civil status is optional (the personnel column is nullable).
  optionalOptionRule('civil_status', 'Civil status', CIVIL_STATUS_OPTIONS),
  optionalOptionRule('citizenship', 'Citizenship', CITIZENSHIP_OPTIONS),
  tinRule('tin_id'),
  // contact_information: email_address varchar(254), mobile_number varchar(20),
  // address varchar(255) exposed as residential_address.
  emailRule('email'),
  mobileRule('contact_number'),
  addressRule('residential_address'),
  // Current contract period (contract_service_record DATE columns). The
  // start/end ordering is checked in the controller, where the stored side of
  // a partial update is available.
  isoDateRule('engagement_date', 'contract start date'),
  isoDateRule('separation_date', 'contract end date'),
  optionalTextRule('separation_cause', 'Separation cause', 255),
  eligibilityRule('eligibility'),
  // Position Title is required whenever this request carries it; a partial
  // update of an unrelated field leaves the stored position untouched.
  body('position')
    .if(bodyHas('position'))
    .trim()
    .notEmpty().withMessage('Position Title is required').bail()
    .isLength({ max: NAME_MAX })
    .withMessage(`Position Title must be ${NAME_MAX} characters or fewer`),
];

// POST /employees/:id/service-record — append (promotion / new entry)
exports.appendServiceRecordRules = [
  ...employeeIdParams,
  body('dateFrom')
    .trim()
    .notEmpty().withMessage('Date from is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid date.'),
  optionalIntegerRule('employmentStatusId', 'Employment status'),
  optionalTextRule('employmentStatusName', 'Employment status name', 128),
  optionalTextRule('designation', 'Designation', NAME_MAX),
  salaryRule('salary'),
  optionalIntegerRule('placeOfAssignmentId', 'Place of assignment'),
  optionalIntegerRule('plantillaId', 'Plantilla item'),
  stepRule('step'),
  optionalTextRule('leaveWithoutPay', 'Leave without pay', 64),
  isoDateRule('separationDate', 'separation date'),
  optionalTextRule('separationCause', 'Separation cause', NAME_MAX),
  // Explicit Original Appointment flag (moves the one-per-employee flag).
  body('isOriginalAppointment')
    .optional({ values: 'falsy' })
    .isBoolean()
    .withMessage('Original appointment flag must be true or false'),
];

// POST /employees/:id/service-record/previous — add historical entries
exports.addPreviousServiceRecordsRules = [
  ...employeeIdParams,
  body('records')
    .optional({ values: 'falsy' })
    .isArray()
    .withMessage('Records must be an array'),
  // From/To are optional: old service records sometimes omit them. When
  // present they must still be real calendar dates.
  body('records.*.dateFrom')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid date.'),
  // Optional: a blank designation is legitimate (it displays as "Not
  // Specified"); the controller stores it as NULL when empty.
  body('records.*.designation')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: NAME_MAX }).withMessage('Designation must be 255 characters or fewer'),
  body('records.*.dateTo')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid date.'),
  salaryRule('records.*.salary'),
  optionalIntegerRule('records.*.employmentStatusId', 'Employment status'),
  optionalTextRule('records.*.employmentStatusName', 'Employment status name', 128),
  optionalIntegerRule('records.*.placeOfAssignmentId', 'Place of assignment'),
  optionalTextRule('records.*.placeOfAssignment', 'Place of assignment', NAME_MAX),
  optionalTextRule('records.*.station', 'Station / Place of Assignment', NAME_MAX),
  optionalTextRule('records.*.leaveWithoutPay', 'Leave without pay', 64),
  isoDateRule('records.*.separationDate', 'separation date'),
  optionalTextRule('records.*.separationCause', 'Separation cause', NAME_MAX),
  // Optional per-record Original Appointment flag (at most one per batch).
  body('records.*.isOriginalAppointment')
    .optional({ values: 'falsy' })
    .isBoolean()
    .withMessage('Original appointment flag must be true or false'),
  // Optional end-of-service details saved alongside the batch in their own
  // table; the date is a DatePicker-emitted YYYY-MM-DD string.
  isoDateRule('separation.date', 'separation date'),
  optionalTextRule('separation.reason', 'Separation reason', 255),
  // At least one previous record OR separation details must be provided, so
  // saved details can be edited on their own without re-adding a record.
  body('records').custom((value, { req }) => {
    const hasRecords = Array.isArray(req.body.records) && req.body.records.length > 0;
    const sep = req.body.separation;
    const hasSeparation = Boolean(
      sep && typeof sep === 'object' &&
      (
        (sep.date && String(sep.date).trim()) ||
        (sep.reason && String(sep.reason).trim())
      )
    );
    if (!hasRecords && !hasSeparation) {
      throw new Error('Provide at least one service record or separation details');
    }
    return true;
  }),
  // Cross-field: dateTo must never precede dateFrom within a record.
  body('records').custom((records) => {
    // A batch is optional when the request only carries separation details.
    if (!Array.isArray(records)) return true;
    for (const record of records) {
      const from = record.dateFrom && String(record.dateFrom).trim();
      const to = record.dateTo && String(record.dateTo).trim();
      if (from && to && to < from) {
        throw new Error('Date to cannot be earlier than date from for every record');
      }
    }
    return true;
  }),
];

// PUT /employees/:id/service-record/:srId
exports.updateServiceRecordRules = [
  ...serviceRecordParams,
  // From is optional on update too (legacy rows may have blank dates).
  body('date_from')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid date.').bail()
    .custom((from, { req }) => {
      const to = req.body.date_to && String(req.body.date_to).trim();
      if (from && to && to < from) {
        throw new Error('Date to cannot be earlier than date from');
      }
      return true;
    }),
  isoDateRule('date_to', 'date to'),
  optionalTextRule('designation', 'Designation', NAME_MAX),
  optionalIntegerRule('employment_status_id', 'Employment status'),
  salaryRule('salary'),
  // The Service Record's Station / Place of Assignment is stored in
  // service_record.station_name — a separate column from the Plantilla
  // Information's place_assignment_id / place_name. Accept 'station' as the
  // canonical key and keep 'place_name' as a backward-compatible fallback.
  optionalTextRule('station', 'Station / Place of Assignment', NAME_MAX),
  optionalTextRule('place_name', 'Place of assignment', NAME_MAX),
  optionalTextRule('leave_without_pay', 'Leave without pay', 64),
  // Corrections are auditable: the reason is stored with the before/after
  // values, the acting account and the timestamp in service_record_audit.
  body('reason')
    .trim()
    .notEmpty().withMessage('A correction reason is required.').bail()
    .isLength({ max: 255 }).withMessage('Correction reason must be 255 characters or fewer').bail()
    .isLength({ min: 5 }).withMessage('Correction reason must be at least 5 characters'),
  isoDateRule('separation_date', 'separation date'),
  optionalTextRule('separation_cause', 'Separation cause', NAME_MAX),
  // Marking this entry as the Original Appointment moves the flag onto it.
  body('is_original_appointment')
    .optional({ values: 'falsy' })
    .isBoolean()
    .withMessage('Original appointment flag must be true or false'),
];

// ── Suspension rules (personnel_suspension) ─────────────────────────────────

// POST /employees/:id/suspensions — start date required, end date optional
// (NULL end = ongoing), remarks optional free text.
exports.createSuspensionRules = [
  ...employeeIdParams,
  body('suspension_start')
    .trim()
    .notEmpty().withMessage('Start date is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid start date.').bail()
    .custom((value) => {
      const [year] = value.split('-').map(Number);
      return year >= 1900;
    }).withMessage('Start date looks too far in the past.'),
  body('suspension_end')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid end date.').bail()
    .custom((value, { req }) => {
      const start = req.body.suspension_start && String(req.body.suspension_start).trim();
      if (start && value < start) {
        throw new Error('End date cannot be earlier than the start date');
      }
      return true;
    }),
  body('remarks')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Remarks must be 255 characters or fewer'),
];

// PUT /employees/:id/suspensions/:suspensionId — same shape as create.
exports.updateSuspensionRules = [
  ...suspensionParams,
  body('suspension_start')
    .trim()
    .notEmpty().withMessage('Start date is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid start date.').bail()
    .custom((value) => {
      const [year] = value.split('-').map(Number);
      return year >= 1900;
    }).withMessage('Start date looks too far in the past.'),
  body('suspension_end')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid end date.').bail()
    .custom((value, { req }) => {
      const start = req.body.suspension_start && String(req.body.suspension_start).trim();
      if (start && value < start) {
        throw new Error('End date cannot be earlier than the start date');
      }
      return true;
    }),
  body('remarks')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Remarks must be 255 characters or fewer'),
];

// POST /employees/:id/suspensions/:suspensionId/remove — soft-remove. The
// removal reason is optional free text recorded in the audit history; the
// optional action is stored on the row so history can show Served vs Lifted.
exports.removeSuspensionRules = [
  ...suspensionParams,
  body('reason')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Removal reason must be 255 characters or fewer'),
  body('action')
    .optional({ values: 'falsy' })
    .trim()
    .customSanitizer((value) => String(value).toUpperCase())
    .isIn(['COMPLETED', 'LIFTED']).withMessage('Removal action must be COMPLETED or LIFTED'),
  body('removalDate')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid removal date.'),
];

// DELETE /employees/:id and GET /employees/:id & /:id/service-record
exports.employeeIdParams = employeeIdParams;
// POST /employees/:id/service-record/:srId/void
exports.voidServiceRecordRules = [
  ...serviceRecordParams,
  body('reason')
    .trim()
    .notEmpty().withMessage('A void reason is required.').bail()
    .isLength({ max: 255 }).withMessage('Void reason must be 255 characters or fewer').bail()
    .isLength({ min: 5 }).withMessage('Void reason must be at least 5 characters'),
];

// GET /positions/history/:plantillaId
exports.plantillaIdParams = [
  param('plantillaId').isInt({ min: 1 }).withMessage('Invalid plantilla item id'),
];

// GET /positions/history — search + filter toolbar. Every field is optional;
// the rules only bound the values so an oversized query string cannot reach
// the in-memory filter step, and occupancy stays a known constant.
exports.positionHistoryQueryRules = [
  query('search').optional({ values: 'falsy' }).trim().isLength({ max: 150 })
    .withMessage('Search is too long'),
  query('title').optional({ values: 'falsy' }).trim().isLength({ max: 150 })
    .withMessage('Position title search is too long'),
  query('item').optional({ values: 'falsy' }).trim().isLength({ max: 60 })
    .withMessage('Plantilla item number search is too long'),
  query('employee').optional({ values: 'falsy' }).trim().isLength({ max: 150 })
    .withMessage('Employee name search is too long'),
  query('operatingUnit').optional({ values: 'falsy' }).trim().isLength({ max: 255 })
    .withMessage('Operating unit filter is too long'),
  query('employmentStatus').optional({ values: 'falsy' }).trim().isLength({ max: 64 })
    .withMessage('Employment status filter is too long'),
  query('occupancy').optional({ values: 'falsy' }).isIn(['occupied', 'vacant'])
    .withMessage('Occupancy must be either occupied or vacant'),
];

// POST/PUT/DELETE /positions/history/:plantillaId/manual-holders — manually
// entered previous holders. Dates are optional but must be real calendar dates;
// the end-before-start rule is enforced in the controller (it spans two fields).
exports.manualHolderIdParams = [
  param('manualId').isInt({ min: 1 }).withMessage('Invalid manual holder id'),
];

exports.positionManualHolderRules = [
  ...exports.plantillaIdParams,
  body('firstName').trim().notEmpty().withMessage('First name is required').bail()
    .isLength({ max: 100 }).withMessage('First name must be 100 characters or fewer'),
  body('middleName').optional({ values: 'falsy' }).trim()
    .isLength({ max: 100 }).withMessage('Middle name must be 100 characters or fewer'),
  body('lastName').trim().notEmpty().withMessage('Last name is required').bail()
    .isLength({ max: 100 }).withMessage('Last name must be 100 characters or fewer'),
  body('suffixName').optional({ values: 'falsy' }).trim()
    .isLength({ max: 50 }).withMessage('Suffix must be 50 characters or fewer'),
  body('holderName').optional({ values: 'falsy' }).trim()
    .isLength({ max: 200 }).withMessage('Holder name must be 200 characters or fewer'),
  body('startDate').trim().notEmpty().withMessage('Service start date is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid start date'),
  body('endDate').optional({ values: 'falsy' }).trim()
    .custom(isValidDateString).withMessage('Enter a valid end date'),
];

// PUT /positions/:plantillaId — partial edit of an existing plantilla row.
// Fields are validated only when present, so a caller cannot overwrite an
// unrelated field by omitting it. Lengths and ranges come from the schema:
// item_number varchar(30), plantilla_year YEAR, salary_grade TINYINT.
exports.positionUpdateRules = [
  ...exports.plantillaIdParams,
  body('itemNumber').if(bodyHas('itemNumber')).trim().notEmpty()
    .withMessage('Plantilla item number is required').bail()
    .isLength({ max: 30 }).withMessage('Plantilla item number must be 30 characters or fewer'),
  body('plantillaYear').if(bodyHas('plantillaYear')).toInt()
    .isInt({ min: 1901, max: 2155 }).withMessage('Plantilla year must be between 1901 and 2155'),
  body('positionId').if(bodyHas('positionId')).toInt()
    .isInt({ min: 1 }).withMessage('Choose a valid position title'),
  body('salaryGrade').if(bodyHas('salaryGrade')).toInt()
    .isInt({ min: 1, max: 127 }).withMessage('Salary grade must be between 1 and 127'),
  optionalIntegerRule('ppaAttributionId', 'P/P/A attribution'),
  optionalIntegerRule('operatingUnitId', 'Operating unit'),
  optionalIntegerRule('areaId', 'Area code'),
  optionalIntegerRule('areaTypeId', 'Area type'),
  optionalIntegerRule('placeAssignmentId', 'Place of assignment'),
  optionalIntegerRule('positionLevelId', 'Position level'),
  optionalIntegerRule('organizationalUnitId', 'Organizational unit'),
];

// Creating a plantilla item: the same schema bounds as the updater, but the
// four core columns are REQUIRED (the table allows NULL item_number/year, the
// office does not want half-identified slots) and no plantilla id is known yet.
exports.positionCreateRules = [
  body('itemNumber').trim().notEmpty()
    .withMessage('Plantilla item number is required').bail()
    .isLength({ max: 30 }).withMessage('Plantilla item number must be 30 characters or fewer'),
  body('plantillaYear').toInt()
    .isInt({ min: 1901, max: 2155 }).withMessage('Plantilla year must be between 1901 and 2155'),
  // Either an existing positionId or a new title + code (checked in the
  // controller) is required.
  body('positionId').optional({ values: 'falsy' }).toInt()
    .isInt({ min: 1 }).withMessage('Choose a valid position title'),
  body('newPositionTitle').optional({ values: 'falsy' }).isString().trim()
    .isLength({ min: 1, max: 150 })
    .withMessage('Position title must be 1 to 150 characters'),
  body('newPositionCode').optional({ values: 'falsy' }).isString().trim()
    .matches(/^[A-Za-z0-9-]{1,20}$/)
    .withMessage('Position code must be 1 to 20 letters, digits or hyphens'),
  body('salaryGrade').toInt()
    .isInt({ min: 1, max: 127 }).withMessage('Salary grade must be between 1 and 127'),
  optionalIntegerRule('ppaAttributionId', 'P/P/A attribution'),
  optionalIntegerRule('operatingUnitId', 'Operating unit'),
  optionalIntegerRule('areaId', 'Area code'),
  optionalIntegerRule('areaTypeId', 'Area type'),
  optionalIntegerRule('placeAssignmentId', 'Place of assignment'),
  optionalIntegerRule('positionLevelId', 'Position level'),
  optionalIntegerRule('organizationalUnitId', 'Organizational unit'),
];

exports.serviceRecordParams = serviceRecordParams;
exports.contractServiceRecordParams = contractServiceRecordParams;
exports.suspensionParams = suspensionParams;

// ── Leave ledger ─────────────────────────────────────────────────────────────

const LEAVE_TYPE_OPTIONS = ['VL', 'SL'];
const LEAVE_TRANSACTION_OPTIONS = ['LEAVE_DEDUCTION', 'ADJUSTMENT'];

// Works for both top-level fields ('earned') and wildcard paths
// ('lines.*.earned').
const leaveAmountRule = (field, label) =>
  body(field)
    .optional({ values: 'null' })
    .custom((value) => value === '' || Number.isFinite(Number(value)))
    .withMessage(`${label} must be a valid number`);

// ABS UND W/O PAY is descriptive text: a number, letters or both are allowed,
// so it is not validated as an amount.
const leaveRemarksRule = (field, label) =>
  body(field)
    .optional({ values: 'null' })
    .custom(
      (value) =>
        (typeof value === 'string' || typeof value === 'number') &&
        String(value).trim().length <= 120
    )
    .withMessage(`${label} must be text of 120 characters or fewer`);

exports.leaveYearQueryRules = [
  query('year')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^(19|20)\d{2}$/)
    .withMessage('Year must be a four-digit value'),
];

// GET /employees/:id/leave-attendance?startDate=&endDate=
exports.leaveAttendanceQueryRules = [
  query('startDate')
    .trim()
    .notEmpty().withMessage('Start date is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid start date'),
  query('endDate')
    .trim()
    .notEmpty().withMessage('End date is required').bail()
    .custom(isValidDateString).withMessage('Enter a valid end date'),
];

exports.leaveEntryParams = [
  param('id').isInt({ min: 1 }).withMessage('Invalid employee id'),
  param('entryId')
    .trim()
    .matches(/^[A-Za-z0-9-]{1,64}$/)
    .withMessage('Invalid leave ledger entry id'),
];

exports.createLeaveEntryRules = [
  ...employeeIdParams,
  // A new entry can be posted as one line (leaveType) or as up to two lines
  // (lines: [{ leaveType, earned, ... }]) that share one entry group - what
  // the inline ledger row sends when both VL and SL are filled in.
  body('leaveType')
    .optional({ values: 'falsy' })
    .isIn(LEAVE_TYPE_OPTIONS).withMessage('Select a valid leave type (VL or SL)'),
  body('transactionType')
    .optional({ values: 'falsy' })
    .isIn(LEAVE_TRANSACTION_OPTIONS)
    .withMessage('Transaction type must be LEAVE_DEDUCTION or ADJUSTMENT'),
  body('lines')
    .optional()
    .isArray({ min: 1, max: 2 })
    .withMessage('A leave entry holds at most one VL line and one SL line'),
  body('lines.*.leaveType')
    .isIn(LEAVE_TYPE_OPTIONS).withMessage('Select a valid leave type (VL or SL)'),
  leaveAmountRule('lines.*.earned', 'Earned credits'),
  leaveAmountRule('lines.*.absenceWithPay', 'Absence with pay'),
  leaveRemarksRule('lines.*.absenceWithoutPay', 'Absence without pay'),
  leaveAmountRule('vlFlDays', 'VL/FL days'),
  leaveAmountRule('slDays', 'SL days'),
  leaveAmountRule('splDays', 'SPL days'),
  leaveAmountRule('wlDays', 'WL days'),
  leaveRemarksRule('othersDays', 'Others'),
  // Covered period behind an automatic Table III credit. The exact lookup and
  // the overlap rule are enforced in the controller (they need the account).
  body('periodStart')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid start date'),
  body('periodEnd')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid end date'),
  body('daysPresent')
    .optional({ values: 'null' })
    .custom(
      (value) =>
        value === '' ||
        (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 30)
    )
    .withMessage('Days present must be a number between 0.00 and 30.00'),
  body('attendanceReference')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 150 })
    .withMessage('Attendance reference must be 150 characters or fewer'),
  body()
    .custom((value) =>
      (Array.isArray(value.lines) && value.lines.length > 0) || Boolean(value.leaveType)
    )
    .withMessage('Select a leave type or add a leave line'),
  // A row may be filed by reporting period alone; the Date & Action date is
  // optional and is never pre-filled by the server.
  body('effectiveDate')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid effective date'),
  body('period')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    .withMessage('Period must be in YYYY-MM format'),
  body()
    .custom((value) => Boolean(value.effectiveDate) || Boolean(value.period))
    .withMessage('Select a reporting period or enter an effective date'),
  leaveAmountRule('earned', 'Adjustment amount'),
  leaveAmountRule('absenceWithPay', 'Absence with pay'),
  leaveRemarksRule('absenceWithoutPay', 'Absence without pay'),
  body('particulars')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Particulars must be 255 characters or fewer'),
  body('reason')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Reason must be 255 characters or fewer'),
  body('referenceNumber')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 100 }).withMessage('Reference number must be 100 characters or fewer'),
];

// PUT /employees/:id/leave-ledger/:entryId — edit a manually entered line in
// place. Only the fields the edit touches are required, so a partial edit of
// just the particulars stays valid.
exports.editLeaveEntryRules = [
  ...employeeIdParams,
  param('entryId')
    .trim()
    .matches(/^[A-Za-z0-9-]{1,64}$/)
    .withMessage('Invalid leave ledger entry id'),
  body('leaveType').optional({ values: 'falsy' }).isIn(LEAVE_TYPE_OPTIONS).withMessage('Select a valid leave type (VL or SL)'),
  body('ledgerId')
    .optional({ values: 'falsy' })
    .isInt({ min: 1 }).withMessage('Invalid leave ledger line id'),
  body('period')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    .withMessage('Period must be in YYYY-MM format'),
  body('effectiveDate')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid date taken'),
  leaveAmountRule('earned', 'Earned credits'),
  leaveAmountRule('absenceWithPay', 'Absence with pay'),
  leaveRemarksRule('absenceWithoutPay', 'Absence without pay'),
  leaveAmountRule('vlFlDays', 'VL/FL days'),
  leaveAmountRule('slDays', 'SL days'),
  leaveAmountRule('splDays', 'SPL days'),
  leaveAmountRule('wlDays', 'WL days'),
  leaveRemarksRule('othersDays', 'Others'),
  body('periodStart')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid start date'),
  body('periodEnd')
    .optional({ values: 'falsy' })
    .trim()
    .custom(isValidDateString).withMessage('Enter a valid end date'),
  body('daysPresent')
    .optional({ values: 'null' })
    .custom(
      (value) =>
        value === '' ||
        (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 30)
    )
    .withMessage('Days present must be a number between 0.00 and 30.00'),
  body('attendanceReference')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 150 })
    .withMessage('Attendance reference must be 150 characters or fewer'),
  body('particulars')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 255 }).withMessage('Particulars must be 255 characters or fewer'),
  body('reason')
    .trim()
    .notEmpty().withMessage('A reason is required to edit a leave ledger entry').bail()
    .isLength({ min: 5, max: 255 }).withMessage('Reason must be between 5 and 255 characters'),
  body('referenceNumber')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 100 }).withMessage('Reference number must be 100 characters or fewer'),
];

exports.leaveAccrualRules = [
  ...employeeIdParams,
  body('period')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    .withMessage('Period must be in YYYY-MM format'),
];

exports.leaveBatchAccrualRules = [
  body('period')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    .withMessage('Period must be in YYYY-MM format'),
];

