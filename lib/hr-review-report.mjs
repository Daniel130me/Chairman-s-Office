// The routine performance review, as the report HR hands the Chairman.
//
// The review used to be saved as raw JSON ({"evidence":…,"review":…}), which the app
// shows as text, so the Chairman got a wall of code. The structured result stays on the
// HR case; the document is now this readable report, built from the same record without
// another AI call. Pure, so tested.

import {exactDollars} from './people-briefing.mjs';

/** Recommendation as the report states it. */
const RECOMMENDATIONS = {retain: 'Retain', develop: 'Develop', 'promotion-review': 'Consider for promotion'};

/** Trend words a person would use. */
const TRENDS = {positive: 'improving', negative: 'slipping', neutral: 'steady'};

/** Plain names for the performance areas ("riskDiscipline" -> "risk discipline"). */
function areaName(key) {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}

/** Machine wording the written part of a review must not use (it is read by the Chairman). */
export const REVIEW_JARGON = /\b(flags?|gates?|the system|system indicates|promotionEligible|rankEligible|evidenceCount|dimensions?|json|rank eligibility|pieces? of evidence|evidence count|data points?)\b|\bconfidence\b[^.\n]{0,40}?\b0?\.\d/i;

/** Subject (mail) or title (document) of a routine review, as hr-world.mjs names it. */
export const REVIEW_TITLE = /^\s*Performance review\b/i;

/**
 * An older review, written before REVIEW_JARGON was enforced, with each sentence or
 * bullet that talks like a system report left out ("No promotion or rank eligibility
 * flags are set, and the system indicates…", "confidence in reliability data is 0.2").
 * Seen live in Grace Okafor's reviews. The figures stay in "What the record shows";
 * a line that would be left empty is dropped. Applied when shown; nothing stored changes.
 */
export function withoutReviewJargon(text) {
  if (typeof text !== 'string' || !REVIEW_JARGON.test(text)) return text;
  return text.split('\n').map(line => {
    if (!REVIEW_JARGON.test(line)) return line;
    // Split after a full stop, question or exclamation mark, or a semicolon inside a bullet.
    const kept = line.split(/(?<=[.!?;])\s+/).filter(sentence => !REVIEW_JARGON.test(sentence))
      // A clause kept from after a dropped "…; " starts a sentence now ("once sufficient data…").
      .map(sentence => sentence.charAt(0).toUpperCase() + sentence.slice(1)).join(' ').trim();
    return kept && kept !== '-' ? kept.replace(/;$/, '.') : null;
  }).filter(line => line !== null).join('\n');
}

/** Whether review text reads as a person writing, not as a system report. */
export function reviewTextProblem(text) {
  return REVIEW_JARGON.test(String(text || '')) ? 'JARGON' : null;
}

/** The instruction for HR's written part of a routine review. */
export const REVIEW_WRITING_RULE =
  'Write reason and development yourself, as the HR Director speaking to the Chairman in plain, warm, professional words: ' +
  'name the person, say what the record shows, what you recommend and why. Never mention systems, flags, gates, field names, ' +
  'JSON or "dimensions", never quote confidence figures or count "pieces of evidence"; ' +
  'say "not yet assessed" for areas with too little to go on.';

/**
 * The review document's text.
 * @param {{evidence: object, review: {recommendation: string, reason: string, development: string}, reviewer?: string}} input
 */
export function reviewReport({evidence = {}, review = {}, reviewer = null}) {
  const perf = evidence.performance || {};
  const areas = Object.entries(perf.dimensions || {});
  const assessed = areas.filter(([, d]) => Number.isFinite(d?.score))
    .map(([k, d]) => `- ${areaName(k)[0].toUpperCase() + areaName(k).slice(1)}: ${d.score}/100, ${TRENDS[d.trend] || 'steady'} (${d.evidenceCount} ${d.evidenceCount === 1 ? 'observation' : 'observations'})`);
  const unassessed = areas.filter(([, d]) => !Number.isFinite(d?.score)).map(([k]) => areaName(k));
  const role = [evidence.job_title, evidence.company_name].filter(Boolean).join(', ');
  const lines = [
    `Performance review: ${evidence.employee_name || 'Staff member'}${role ? ', ' + role : ''}`,
    [reviewer ? 'Reviewed by ' + reviewer : null, perf.periodDays ? 'last ' + perf.periodDays + ' days' : null].filter(Boolean).join(' · '),
    '',
    'Recommendation: ' + (RECOMMENDATIONS[review.recommendation] || 'Retain'),
    review.reason || '',
    '',
    'What the record shows',
    '- Salary: ' + exactDollars(evidence.annual_salary) + ' a year',
    `- Tasks completed: ${evidence.completed_tasks ?? 0}; overdue: ${evidence.aging_tasks ?? 0}`,
    ...assessed,
    ...(unassessed.length ? ['- Not yet assessed (too little to go on): ' + unassessed.join(', ')] : []),
    '',
    'Development plan',
    review.development || '',
    '',
    'Promotion: ' + (evidence.promotionEligible ? 'eligible for consideration.' : 'not yet eligible.'),
  ];
  return lines.filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n').trim();
}
