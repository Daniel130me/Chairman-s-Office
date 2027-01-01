import { useState } from 'react';
import { FileText, ChevronRight, Search } from 'lucide-react';
import { shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { documentKindLabel } from './kind-label.js';

// The executive archive: every report, with who wrote it, searchable by title, author or type.
export function Documents({ state, onBack, onOpen }) {
  const [q, setQ] = useState(''),
    [kind, setKind] = useState('all');
  const authors = new Map(state.contacts.map(c => [c.id, c.name]));
  const kinds = [...new Set(state.documents.map(d => d.kind).filter(Boolean))].sort();
  // Reports repeat their title each review cycle ("Performance review · Daniel Mercer").
  // The newest keeps the plain title; earlier ones are marked, so the list never shows
  // two identical rows with nothing to tell them apart.
  const newestByTitle = new Map();
  for (const d of state.documents) {
    const seen = newestByTitle.get(d.title);
    if (!seen || new Date(d.created_at) > new Date(seen.created_at)) newestByTitle.set(d.title, d);
  }
  const isEarlier = d => newestByTitle.get(d.title)?.id !== d.id;
  const term = q.trim().toLowerCase();
  const shown = state.documents.filter(
    d =>
      (kind === 'all' || d.kind === kind) &&
      (!term ||
        [d.title, documentKindLabel(d.kind), authors.get(d.contact_id)].some(v =>
          String(v || '')
            .toLowerCase()
            .includes(term)
        ))
  );
  return (
    <>
      <AppHeader title="Documents" back={onBack} />
      <div className="document-banner">
        <FileText size={30} />
        <div>
          <strong>Executive archive</strong>
          <p>
            {state.documents.length} {state.documents.length === 1 ? 'document' : 'documents'} · Private to your office
          </p>
        </div>
      </div>
      <div className="searchbox">
        <Search size={20} />
        <input type="search" name="document-search" autoComplete="off" enterKeyHint="search" aria-label="Search documents" placeholder="Search by title, author or type" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {kinds.length > 1 && (
        // Filter chips in one sliding row, as a phone's Files app filters by type.
        <div className="filter-chips" role="radiogroup" aria-label="Type">
          {['all', ...kinds].map(k => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'selected' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : documentKindLabel(k)}
            </button>
          ))}
        </div>
      )}
      <div className="content-section">
        <h3>{term || kind !== 'all' ? 'Matching documents' : 'Recent documents'}</h3>
        {shown.map(d => (
          <button className="document-row" key={d.id} onClick={() => onOpen(d)}>
            <span>
              <FileText size={22} />
            </span>
            <div>
              <b>{d.title}</b>
              <small>
                {[isEarlier(d) && 'Earlier version', authors.get(d.contact_id), documentKindLabel(d.kind)].filter(Boolean).join(' · ')}
                {' · '}
                <span className="nowrap">{shortDate(d.created_at)}</span>
              </small>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
        {!shown.length && <Empty title="No matching documents" icon={FileText} />}
      </div>
    </>
  );
}
