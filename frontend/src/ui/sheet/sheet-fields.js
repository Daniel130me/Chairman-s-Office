// Pure helpers for in-app sheets (the replacement for browser prompt boxes).
// A field is {name, label, type, defaultValue, required, options, hint}.
// type: 'text' (default) | 'textarea' | 'money' | 'number' | 'select' | 'datetime'.

const pad = n => String(n).padStart(2, '0');

/** ISO timestamp -> value for <input type="datetime-local"> in the device's time zone. */
export function toLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** datetime-local value -> ISO timestamp with time zone (UTC), or '' when empty/invalid. */
export function fromLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

/** Starting values for the form, as the inputs expect them. */
export function initialValues(fields) {
  return Object.fromEntries(fields.map(field => {
    const value = field.defaultValue ?? '';
    return [field.name, field.type === 'datetime' ? toLocalInput(value) : String(value)];
  }));
}

/** Names of required fields that are still blank. */
export function missingRequired(fields, values) {
  return fields.filter(field => field.required && !String(values[field.name] ?? '').trim()).map(field => field.name);
}

/** The answer handed back to the caller: trimmed text, datetimes as ISO. */
export function collectValues(fields, values) {
  return Object.fromEntries(fields.map(field => {
    const raw = values[field.name] ?? '';
    return [field.name, field.type === 'datetime' ? fromLocalInput(raw) : String(raw).trim()];
  }));
}
