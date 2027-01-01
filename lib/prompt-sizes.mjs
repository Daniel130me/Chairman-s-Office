// Sizes of the parts of a background prompt, for measuring where tokens go.
// Logs sizes only, never content. Pure helper plus one log line.

/** The largest parts of an object prompt as "key=chars", biggest first. */
export function largestParts(input, count = 6) {
  return Object.entries(input || {})
    .map(([key, value]) => [key, value == null ? 0 : (typeof value === 'string' ? value : JSON.stringify(value)).length])
    .sort((a, b) => b[1] - a[1]).slice(0, count)
    .map(([key, size]) => key + '=' + size).join(' ');
}

/** Logs a prompt's size breakdown: system instructions and the largest input parts. */
export function logPromptParts(stage, system, input) {
  console.info('[Prompt parts]', stage, 'system=' + String(system || '').length, largestParts(input));
}
