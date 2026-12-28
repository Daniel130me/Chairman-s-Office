// Pure helpers for in-app sheets (the replacement for browser prompt boxes).
// A field is {name, label, type, defaultValue, required, options, hint}.
// type: 'text' (default) | 'textarea' | 'money' | 'number' | 'select' | 'datetime'.
//
// Numbers are checked here so a typo never reaches the server: 'money' accepts a
// non-negative amount and 'number' any decimal. Thousands separators, spaces and a
// leading currency sign are allowed while typing ("$1,250,000") and removed from the
// answer, so callers always receive a plain decimal string ("1250000").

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

const NUMERIC_TYPES = new Set(['money', 'number']);
// "12." and ".5" are accepted so the error does not flash while a decimal is typed.
const MONEY_PATTERN = /^(\d+(\.\d*)?|\.\d+)$/;
const NUMBER_PATTERN = /^-?(\d+(\.\d*)?|\.\d+)$/;

/** Removes the separators people type in amounts: spaces, commas and a leading $. */
export function normalizeNumber(text) {
  return String(text ?? '').trim().replace(/^\$/, '').replace(/[\s,]/g, '');
}

/** Starting values for the form, as the inputs expect them. */
export function initialValues(fields) {
  return Object.fromEntries(fields.map(field => {
    // A select shows its first option when nothing is chosen, so start on that option;
    // otherwise the form would look filled in while the value is still blank.
    const fallback = field.type === 'select' ? field.options?.[0]?.value ?? '' : '';
    const value = field.defaultValue ?? fallback;
    return [field.name, field.type === 'datetime' ? toLocalInput(value) : String(value)];
  }));
}

/**
 * Names of filled-in fields whose text is not a valid number for their type.
 * Blank fields are left to missingRequired, so an optional amount may stay empty.
 */
export function invalidFields(fields, values) {
  return fields.filter(field => {
    if (!NUMERIC_TYPES.has(field.type)) return false;
    const text = normalizeNumber(values[field.name]);
    if (!text) return false;
    return !(field.type === 'money' ? MONEY_PATTERN : NUMBER_PATTERN).test(text);
  }).map(field => field.name);
}

/** The message shown under a field that fails invalidFields. */
export function invalidMessage(field) {
  return field.type === 'money' ? 'Enter an amount in numbers, like 250000.' : 'Enter a number, like 12 or 3.5.';
}

/** Names of required fields that are still blank. */
export function missingRequired(fields, values) {
  // Numbers are judged after separators are removed, so "$" or "," alone counts as blank.
  const filled = field => NUMERIC_TYPES.has(field.type) ? normalizeNumber(values[field.name]) : String(values[field.name] ?? '').trim();
  return fields.filter(field => field.required && !filled(field)).map(field => field.name);
}

/** The answer handed back to the caller: trimmed text, plain decimal numbers, datetimes as ISO. */
export function collectValues(fields, values) {
  return Object.fromEntries(fields.map(field => {
    const raw = values[field.name] ?? '';
    if (field.type === 'datetime') return [field.name, fromLocalInput(raw)];
    if (NUMERIC_TYPES.has(field.type)) return [field.name, normalizeNumber(raw)];
    return [field.name, String(raw).trim()];
  }));
}
