import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { ChevronRight } from 'lucide-react';
import { api, shortDate, shortTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function Matter({ t, state, onBack, onChange, notify }) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false);
  const decisions = state.decisions.filter(d => d.thread_id === t.id);
  async function submit() {
    setBusy(true);
    try {
      await api('/decisions', { method: 'POST', body: { threadId: t.id, content: text } });
      setText('');
      await onChange();
      notify('Directive entered into your decision ledger.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader
        title="Strategic matter"
        back={onBack}
        subtitle={t.priority ? t.priority[0].toUpperCase() + t.priority.slice(1) + ' priority' : undefined}
      />
      <div className="matter-detail">
        <span className="matter-pill">{t.category}</span>
        <h2>{t.title}</h2>
        <RichText text={t.summary} />
      </div>
      <div className="content-section">
        <h3>Chairman's decision ledger</h3>
        {decisions.length ? (
          decisions.map(d => (
            <div className="decision" key={d.id}>
              <b>
                {shortDate(d.created_at)} · {shortTime(d.created_at)}
              </b>
              <RichText text={d.content} />
            </div>
          ))
        ) : (
          <p className="section-copy">No formal direction recorded yet.</p>
        )}
        <label className="decision-input">
          Issue an executive directive
          <textarea
            rows={4}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Record your decision, instruction or position…"
          />
        </label>
        <Primary disabled={!text.trim() || busy} onClick={submit}>
          Record directive <ChevronRight size={18} />
        </Primary>
      </div>
    </>
  );
}
