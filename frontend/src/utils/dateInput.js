// Convert any stored/API date value into the YYYY-MM-DD form the DatePicker
// (and a native date input) expects, without letting a timezone offset move
// the calendar date to the previous or next day.
export function dateInputValue(value) {
  if (!value) return "";

  const text = String(value).trim();
  if (!text) return "";

  // Date-only or ISO timestamp: the leading YYYY-MM-DD already IS the stored
  // calendar date, so never re-parse it through UTC.
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return "";

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${date.getFullYear()}-${month}-${day}`;
}
