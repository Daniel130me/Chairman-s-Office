import { useState } from 'react';
import { api } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Collapsible } from '../../ui/Collapsible.jsx';
export function Investigations({ state, onBack, onChange, notify }) {
  const [title, setTitle] = useState(''),
    [allegation, setAllegation] = useState(''),
    [severity, setSeverity] = useState('moderate'),
    [company, setCompany] = useState(state.companies[0]?.id || ''),
    [selected, setSelected] = useState(null),
    [evidence, setEvidence] = useState(''),
    [finding, setFinding] = useState(''),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState('');
  const cases = state.operations?.investigations || [],
    items = state.operations?.evidence || [];
  async function open(e) {
    e.preventDefault();
    if (busy) return;
    setFormError('');
    if (!title.trim() || !allegation.trim()) {
      setFormError('Enter a case title and describe the concern.');
      return;
    }
    setBusy(true);
    try {
      await api('/investigations', {
        method: 'POST',
        body: {
          title: title.trim(),
          allegation: allegation.trim(),
          severity,
          companyId: company || undefined,
        },
      });
      setTitle('');
      setAllegation('');
      await onChange();
      notify('Investigation opened. Allegations are not findings.');
    } catch (e) {
      setFormError(e.message);
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function add() {
    if (!selected || !evidence.trim()) return;
    setBusy(true);
    try {
      await api('/investigations/' + selected.id + '/evidence', {
        method: 'POST',
        body: { type: 'note', description: evidence },
      });
      setEvidence('');
      await onChange();
      notify('Evidence recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function resolve(status) {
    if (!selected || !finding.trim()) return;
    setBusy(true);
    try {
      await api('/investigations/' + selected.id + '/resolve', { method: 'POST', body: { status, finding } });
      setSelected(null);
      setFinding('');
      await onChange();
      notify('Investigation outcome recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Investigations" back={onBack} />
      <Collapsible title="Open a case" description="Have a concern looked into">
        <form className="form-card" aria-busy={busy} onSubmit={open}>
          <h3>Open a case</h3>
          <p className="form-help">
            Record a concern for review. This does not establish wrongdoing. All fields except company are
            required.
          </p>
          <label>
            Case title
            <input
              required
              maxLength={160}
              placeholder="e.g. Unusual procurement request"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </label>
          <label>
            Company
            <select value={company} onChange={e => setCompany(e.target.value)}>
              <option value="">Group-wide</option>
              {state.companies
                .filter(c => !c.disposed_at)
                .map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Concern or allegation
            <textarea
              required
              rows={5}
              maxLength={2000}
              placeholder="Describe what happened and why it needs investigation."
              value={allegation}
              onChange={e => setAllegation(e.target.value)}
            />
          </label>
          <label>
            Initial severity
            <select required value={severity} onChange={e => setSeverity(e.target.value)}>
              <option value="low">Low</option>
              <option value="moderate">Moderate</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </label>
          {formError && (
            <p className="form-feedback error" role="alert">
              {formError}
            </p>
          )}
          <button type="submit" className="primary-btn" disabled={busy}>
            {busy ? 'Opening investigation…' : 'Open investigation'}
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Open and historical cases</h3>
        {cases.map(c => (
          <div className="detail-section" key={c.id}>
            <b>{c.title}</b>
            <p>
              {c.company_name || 'Group-wide'} · {c.severity} · {c.status}
            </p>
            <p>{c.allegation}</p>
            <p>{items.filter(x => x.case_id === c.id).length} evidence item(s)</p>
            {c.finding && <p>Finding: {c.finding}</p>}
            {['open', 'in-review'].includes(c.status) && (
              <button
                onClick={() => {
                  setSelected(c);
                  setEvidence('');
                  setFinding('');
                }}
              >
                Manage case
              </button>
            )}
          </div>
        ))}
      </div>
      {selected && (
        <div className="form-card">
          <h3>{selected.title}</h3>
          <label>
            Add evidence
            <textarea
              rows={4}
              maxLength={2000}
              placeholder="Record a specific observation or source."
              value={evidence}
              onChange={e => setEvidence(e.target.value)}
            />
          </label>
          <button disabled={busy || !evidence.trim()} onClick={add}>
            Record evidence
          </button>
          <label>
            Investigation findings
            <textarea
              rows={4}
              maxLength={2500}
              placeholder="Summarize the evidence and supported conclusions."
              value={finding}
              onChange={e => setFinding(e.target.value)}
            />
          </label>
          <button disabled={busy || !finding.trim()} onClick={() => resolve('substantiated')}>
            Substantiated
          </button>
          <button disabled={busy || !finding.trim()} onClick={() => resolve('unsubstantiated')}>
            Unsubstantiated
          </button>
          <button disabled={busy || !finding.trim()} onClick={() => resolve('closed')}>
            Close without finding
          </button>
        </div>
      )}
    </>
  );
}
