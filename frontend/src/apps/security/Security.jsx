import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
export function Security({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [title, setTitle] = useState(''),
    [category, setCategory] = useState('corporate'),
    [severity, setSeverity] = useState('medium'),
    [description, setDescription] = useState(''),
    [location, setLocation] = useState(''),
    [reporter, setReporter] = useState(''),
    [busy, setBusy] = useState(false),
    [assignees, setAssignees] = useState({});
  const rows = state.securityIncidents || [],
    people = (state.contacts || []).filter(
      c =>
        c.kind === 'internal' &&
        ['Chief Security Officer', 'Internal Audit Director', 'General Counsel'].includes(c.title),
    );
  const reviews = state.securityCaseReviews || [],
    workItems = state.securityWorkItems || [],
    interviews = state.securityInterviews || [];
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/security-incidents', {
        method: 'POST',
        body: { title, category, severity, description, location, reportedBy: reporter || undefined },
      });
      setTitle('');
      setDescription('');
      setLocation('');
      setReporter('');
      await onChange();
      notify('Incident and investigation case recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function update(row, status) {
    const findings = await askText(ask, {
      title: 'Update incident',
      label: 'Findings or next steps',
      type: 'textarea',
    });
    if (!findings?.trim()) return;
    setBusy(true);
    try {
      await api('/security-incidents/' + row.id + '/update', {
        method: 'POST',
        body: { status, findings, assignedTo: assignees[row.id] || undefined },
      });
      await onChange();
      notify('Incident updated.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function addEvidence(row) {
    const answer = await ask({
      title: 'Add evidence',
      fields: [
        {
          name: 'evidenceType',
          label: 'Evidence type',
          type: 'select',
          defaultValue: 'observation',
          required: true,
          options: ['observation', 'document', 'message', 'transaction', 'witness', 'other'].map(value => ({
            value,
            label: value[0].toUpperCase() + value.slice(1),
          })),
        },
        { name: 'detail', label: 'Describe the evidence', type: 'textarea', required: true },
      ],
      confirmLabel: 'Add evidence',
    });
    if (!answer) return;
    const { evidenceType, detail } = answer;
    setBusy(true);
    try {
      await api('/security-incidents/' + row.id + '/evidence', {
        method: 'POST',
        body: { evidenceType, description: detail },
      });
      await onChange();
      notify('Evidence recorded as unverified pending corroboration.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function complete(item) {
    const result = await askText(ask, {
      title: 'Record the work',
      label: 'Work performed and the result',
      type: 'textarea',
      hint: 'Include the source or evidence reference where available.',
    });
    if (!result?.trim()) return;
    setBusy(true);
    try {
      await api('/security-work-items/' + item.id + '/complete', { method: 'POST', body: { result } });
      await onChange();
      notify('Investigation work recorded. The result remains unverified until corroborated.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function verifyEvidence(ev, status) {
    const reason = await askText(ask, {
      title: 'Mark evidence ' + status,
      label: 'Independent source or basis',
      type: 'textarea',
    });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await api('/security-evidence/' + ev.id + '/verify', { method: 'POST', body: { status, reason } });
      await onChange();
      notify('Evidence status and rationale recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Security & Risk" back={onBack} subtitle="Internal audit · security · evidence" />
      <form className="form-card" aria-busy={busy} onSubmit={create}>
        <h3>Report an incident</h3>
        <label>
          Title
          <input required value={title} onChange={e => setTitle(e.target.value)} />
        </label>
        <label>
          Category
          <select value={category} onChange={e => setCategory(e.target.value)}>
            <option value="personal">Personal</option>
            <option value="physical">Physical security</option>
            <option value="cyber">Cybersecurity</option>
            <option value="fraud">Fraud</option>
            <option value="corporate">Corporate threat</option>
            <option value="travel">Travel security</option>
          </select>
        </label>
        <label>
          Severity
          <select value={severity} onChange={e => setSeverity(e.target.value)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </label>
        <label>
          Location
          <input value={location} onChange={e => setLocation(e.target.value)} />
        </label>
        <label>
          Reported by (optional)
          <select value={reporter} onChange={e => setReporter(e.target.value)}>
            <option value="">Chairman / no named reporter</option>
            {(state.contacts || []).map(c => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Description
          <textarea required value={description} onChange={e => setDescription(e.target.value)} />
        </label>
        <button type="submit" className="primary-btn" disabled={busy}>
          Record incident
        </button>
      </form>
      <div className="content-section">
        <h3>Incident register</h3>
        {rows.map(row => {
          const review = reviews.find(x => x.incident_id === row.id);
          return (
            <div className="detail-section" key={row.id}>
              <b>{row.title}</b>
              <p>
                {row.severity.toUpperCase()} · {row.category} · {row.status} ·{' '}
                {row.origin === 'simulated' ? 'UNVERIFIED LEAD' : row.origin || 'reported'}
              </p>
              <RichText text={row.description} />
              {row.origin === 'simulated' && (
                <p className="subtle">This lead is not corroborating evidence. No individual is accused.</p>
              )}
              {row.source_investigation_id && (
                <p className="subtle">
                  Linked investigation case · {row.source_investigation_id.slice(0, 8)}
                </p>
              )}
              {row.findings && <RichText text={row.findings} />}
              <p>
                {row.location || 'Location not specified'} · {row.assignee_name || 'Unassigned'}
              </p>
              <label>
                Assign to executive
                <select
                  value={assignees[row.id] || row.assigned_to_contact_id || ''}
                  onChange={e => setAssignees(v => ({ ...v, [row.id]: e.target.value }))}
                >
                  <option value="">Keep current assignment</option>
                  {people.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy || !assignees[row.id]} onClick={() => update(row, row.status)}>
                Save assignment
              </button>
              {review && (
                <div className="detail-section">
                  <b>
                    Latest independent review · {review.assessment} ·{' '}
                    {Math.round(Number(review.confidence) * 100)}% confidence
                  </b>
                  <RichText text={review.summary} />
                  <small>
                    {review.reviewer_name || 'Security Office'} · {shortDate(review.created_at)}
                  </small>
                </div>
              )}
              {workItems
                .filter(x => x.incident_id === row.id)
                .map(item => (
                  <div className="detail-section" key={item.id}>
                    <b>
                      {item.title} · {item.status}
                    </b>
                    <p>
                      {item.work_type.replaceAll('_', ' ')} · Assigned to{' '}
                      {item.assignee_name || 'Security Office'}
                      {item.target_name ? ' · Interview: ' + item.target_name : ''}
                    </p>
                    <RichText text={item.instructions} />
                    {item.result && <p>Result: {item.result}</p>}
                    {item.status !== 'completed' && item.work_type !== 'interview' && (
                      <button disabled={busy} onClick={() => complete(item)}>
                        Record completed work
                      </button>
                    )}
                  </div>
                ))}
              {(state.securityEvidence || [])
                .filter(ev => ev.incident_id === row.id)
                .map(ev => (
                  <div className="detail-section" key={ev.id}>
                    <small>
                      {ev.evidence_type} · {ev.epistemic_status || 'unverified'} · {shortDate(ev.created_at)}:{' '}
                      {ev.description}
                    </small>
                    {ev.provenance?.chairmanReview?.reason && (
                      <p className="subtle">Chairman review: {ev.provenance.chairmanReview.reason}</p>
                    )}
                    {!['resolved', 'false-alarm'].includes(row.status) && (
                      <div>
                        <button
                          disabled={busy || ev.epistemic_status === 'corroborated'}
                          onClick={() => verifyEvidence(ev, 'corroborated')}
                        >
                          Mark corroborated
                        </button>
                        <button
                          disabled={busy || ev.epistemic_status === 'disputed'}
                          onClick={() => verifyEvidence(ev, 'disputed')}
                        >
                          Dispute evidence
                        </button>
                        <button
                          disabled={busy || ev.epistemic_status === 'unverified'}
                          onClick={() => verifyEvidence(ev, 'unverified')}
                        >
                          Reset to unverified
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              {!['resolved', 'false-alarm'].includes(row.status) && (
                <>
                  <button disabled={busy} onClick={() => update(row, 'investigating')}>
                    Investigate
                  </button>
                  <button disabled={busy} onClick={() => addEvidence(row)}>
                    Add evidence
                  </button>
                  <button disabled={busy} onClick={() => update(row, 'resolved')}>
                    Resolve
                  </button>
                  <button disabled={busy} onClick={() => update(row, 'false-alarm')}>
                    Mark false alarm
                  </button>
                </>
              )}
            </div>
          );
        })}
        {!rows.length && <p>No security incidents have been reported yet.</p>}
      </div>
      <div className="content-section">
        <h3>Interview statements</h3>
        {interviews.map(item => (
          <div className="detail-section" key={item.id}>
            <b>
              {item.interviewee_name} · {item.status}
            </b>
            <p>
              {item.incident_title} · Interviewed by {item.interviewer_name || 'Security Office'}
            </p>
            <p>{item.question}</p>
            {item.response && (
              <>
                <p>{item.response}</p>
                <small>
                  Reported statement · {item.knowledge_basis} · {Math.round(Number(item.confidence) * 100)}%
                  confidence
                </small>
              </>
            )}
          </div>
        ))}
        {!interviews.length && <p>No interviews have been requested yet.</p>}
      </div>
      <div className="info-note">
        AI reviews recommend investigative steps; they do not establish guilt. Interview statements, scenario
        leads and Chairman-recorded work results remain reported or unverified until independently
        corroborated. No automatic punishment or irreversible action is taken.
      </div>
    </>
  );
}
