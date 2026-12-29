import { FileText, ChevronRight } from 'lucide-react';
import { shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
export function Documents({ state, onBack, onOpen }) {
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
      <div className="content-section">
        <h3>Recent documents</h3>
        {state.documents.map(d => (
          <button className="document-row" key={d.id} onClick={() => onOpen(d)}>
            <span>
              <FileText size={22} />
            </span>
            <div>
              <b>{d.title}</b>
              <small>
                {d.kind} · {shortDate(d.created_at)}
              </small>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
    </>
  );
}
