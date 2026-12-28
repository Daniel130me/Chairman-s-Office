// The rhythm of a living company, decided by plain rules (no AI). See
// docs/game-style-decision-layer.md. Pure, so it is unit-tested directly.
import {localTime, isQuiet} from './schedule.mjs';

/** Night when the Chairman has not set quiet hours: a working company's off hours. */
export const DEFAULT_NIGHT = Object.freeze({start: '22:00', end: '07:00'});
/** Shortest gap between two character-to-character messages by day (was 20 minutes). */
export const INTERNAL_CHATTER_GAP_MS = 90 * 60 * 1000;
/** A character's planning review is due this often... */
export const AGENDA_REVIEW_HOURS = 6;
/** ...but with nothing new it is skipped, up to this long between full reviews. */
export const AGENDA_MAX_IDLE_HOURS = 48;

/**
 * True during the world's night: the Chairman's quiet hours when he uses them,
 * otherwise 22:00 to 07:00 in the world's time zone. Proactive planning and
 * internal chatter pause; the economy, incidents and his own requests do not.
 */
export function isWorldNight({timezone, settings, now = new Date()}) {
  const {minute} = localTime(timezone, now);
  const useQuiet = settings?.quiet_enabled && settings.quiet_start && settings.quiet_end;
  const start = useQuiet ? settings.quiet_start : DEFAULT_NIGHT.start;
  const end = useQuiet ? settings.quiet_end : DEFAULT_NIGHT.end;
  return isQuiet(minute, start, end);
}

/**
 * Whether a character's due planning review needs the AI.
 *   newsSinceReview: something happened to them since their last completed review
 *   lastReviewedAt: when that review completed (null if never)
 */
export function agendaReviewNeeded({newsSinceReview, lastReviewedAt, now = Date.now()}) {
  if (!lastReviewedAt) return true;
  if (newsSinceReview) return true;
  return now - new Date(lastReviewedAt).getTime() >= AGENDA_MAX_IDLE_HOURS * 3600 * 1000;
}
