// Whether a call the Chairman missed is held against him.
//
// Calls are not reliable yet: many "missed" calls were the call system failing, not the
// Chairman ignoring someone. Until calls are fixed, a missed call does not lower anyone's
// standing (lib/chairman-standing.mjs) or raise their frustration (lib/character-drives.mjs).
// Calls he declines on purpose, and calls he takes, still count.
//
// NON-STANDARD, temporary by design: switch this to true once calls are dependable.
export const MISSED_CALLS_COUNT = false;
