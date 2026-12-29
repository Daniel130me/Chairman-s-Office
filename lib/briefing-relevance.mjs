// Decides which parts of a character's briefing a text reply needs.
//
// A text reply used to carry everything the character knows (about 7,000 tokens).
// Free-tier providers cannot sustain that, and most of it is irrelevant to a given
// message. The core (identity, mood, the Chairman's standing orders, work in hand,
// booked meetings, the recent conversation and the most relevant memories) always
// goes; figures, reports, news, tasks and relationships go only when the message,
// or the last few lines of the conversation, touches them. Decided before the reply,
// so the first answer already has what it needs. Pure: no I/O.

/** Each optional section and the words that call for it. Lowercase, word-start matches. */
export const SECTION_CUES = Object.freeze({
  figures: ['cash', 'revenue', 'profit', 'money', 'budget', 'cost', 'spend', 'payroll', 'salar', 'bank', 'financ', 'number',
    'figure', 'margin', 'valuation', 'price', 'invest', 'loan', 'debt', 'sales', 'operation', 'performance', 'growth',
    'quarter', 'on track', 'books', 'ledger', 'expense', 'income', 'liquidity', 'balance'],
  reports: ['report', 'review', 'finding', 'analysis', 'memo', 'summary', 'filed', 'document', 'brief', 'walk me through',
    'what did you find', 'conclusion', 'recommend'],
  news: ['market', 'news', 'econom', 'inflation', 'naira', 'dollar', 'interest rate', 'competitor', 'rival', 'industry',
    'trend', 'regulat', 'headline', 'outlook', 'oil', 'exchange rate'],
  tasks: ['task', 'job', 'assign', 'progress', 'status', 'update', 'done', 'finish', 'deadline', 'how far', 'where are we',
    'working on', 'complete', 'pending'],
  relationships: ['team', 'colleague', 'people', 'staff', 'trust', 'get on with', 'relationship', 'opinion of', 'think of']
});

/** How many of the latest conversation lines also count when deciding relevance. */
export const RELEVANCE_HISTORY_LINES = 4;
/** Memories always carried, chosen by relevance to the message. */
export const LEAN_MEMORY_LIMIT = 6;

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cueRegex = Object.fromEntries(Object.entries(SECTION_CUES).map(([k, cues]) =>
  [k, new RegExp('\\b(?:' + cues.map(escape).join('|') + ')', 'i')]));

const STOPWORDS = new Set(['about', 'after', 'again', 'also', 'been', 'before', 'being', 'could', 'from', 'have', 'here',
  'just', 'know', 'like', 'make', 'more', 'need', 'please', 'quick', 'really', 'should', 'some', 'tell', 'than', 'that',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'what', 'when', 'where', 'which', 'while', 'will', 'with',
  'would', 'your', 'yours', 'right', 'today', 'week', 'okay']);

/** Meaningful words of a text, for matching memories and reports. */
export function keywords(text) {
  return new Set(String(text || '').toLowerCase().match(/[a-z][a-z'-]{3,}/g)?.filter(w => !STOPWORDS.has(w)) || []);
}

/**
 * The optional sections this message needs.
 * @param {string} message the Chairman's message
 * @param {{direction:string,body:string}[]} history the conversation so far, oldest first
 * @param {{colleagueNames?:string[], reportTitles?:string[]}} known names and report titles that, when mentioned, pull in their section
 */
export function briefingNeeds(message, history = [], {colleagueNames = [], reportTitles = []} = {}) {
  const recent = history.slice(-RELEVANCE_HISTORY_LINES).map(m => m.body).join(' ');
  const text = String(message || '') + ' ' + recent;
  const needs = Object.fromEntries(Object.keys(cueRegex).map(k => [k, cueRegex[k].test(text)]));
  const lower = text.toLowerCase();
  if (colleagueNames.some(n => n && lower.includes(n.toLowerCase().split(' ')[0]))) needs.relationships = true;
  const words = keywords(message);
  if (reportTitles.some(t => [...keywords(t)].some(w => words.has(w)))) needs.reports = true;
  return needs;
}

/**
 * The memories most relevant to the message, best first: those sharing words with it,
 * then the rest in their existing order (importance and recency).
 */
export function relevantMemories(memories = [], message = '', limit = LEAN_MEMORY_LIMIT) {
  const words = keywords(message);
  return memories
    .map((m, index) => ({m, index, score: [...keywords(m?.content)].filter(w => words.has(w)).length}))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(x => x.m);
}
