import RichText from '../../RichText.jsx';
import { shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
export function Document({ d, onBack }) {
  return (
    <>
      <AppHeader title="Document" back={onBack} compact />
      <div className="document-paper">
        <div className="paper-heading">
          CHAIRMAN'S OFFICE <small>CONFIDENTIAL</small>
        </div>
        <h2>{d.title}</h2>
        <div className="document-meta">
          {d.kind} · {shortDate(d.created_at)}
        </div>
        <RichText text={d.body} className="document-rich-text" structured />
        <div className="document-foot">PRIVATE EXECUTIVE DOCUMENT · CONFIDENTIAL</div>
      </div>
    </>
  );
}
