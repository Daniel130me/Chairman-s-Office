// Document kinds are stored as slugs ("investigation-review"). People read them as
// plain words ("Investigation review"), so every screen shows them through this.
export function documentKindLabel(kind) {
  const words = String(kind || '').replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}
