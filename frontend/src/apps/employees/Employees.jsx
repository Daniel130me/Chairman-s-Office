import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd, shortDate } from '../../api.js';
import { PerformanceCard } from './PerformanceCard.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Collapsible } from '../../ui/Collapsible.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { revealOnMount } from '../../ui/reveal.js';
import { statusWord } from '../../ui/format.js';

// Cases HR has settled (carried out, declined, called off) go under "Past HR decisions".
const SETTLED_HR_STATUSES = Object.freeze(['executed', 'completed', 'rejected', 'cancelled', 'deferred']);

// One HR case: a review, vacancy or change HR has brought to the Chairman.
function HrCaseCard({ h, busy, decide }) {
  return (
    <div className="detail-section">
      <div className="card-head">
        <div>
          <b>{h.title}</b>
          <small>
            {h.company_name} · {statusWord(h.kind)}
          </small>
        </div>
        <span className={'status-pill' + (h.status === 'ready' ? ' warning' : '')}>{statusWord(h.status)}</span>
      </div>
      <p>
        {h.actor_name || 'HR'}
        {h.effective_on ? ' · Effective ' + h.effective_on : ''}
      </p>
      {h.proposal && (
        <>
          {h.proposal.name && (
            <p>
              Candidate: {h.proposal.name} · {h.proposal.profile}
            </p>
          )}
          {h.proposal.title && (
            <p>
              Proposed role: {h.proposal.title} · Annual salary {usd(h.proposal.salary)}
            </p>
          )}
          {h.proposal.recommendation && <p>Recommendation: {h.proposal.recommendation}</p>}
          <RichText text={h.proposal.reason} />
          {h.proposal.development && <p>Development: {h.proposal.development}</p>}
        </>
      )}
      {h.decision_reason && <p>Decision: {h.decision_reason}</p>}
      <details>
        <summary>Recorded evidence</summary>
        <p>
          {h.evidence?.employee_name} · {h.evidence?.job_title} · Completed tasks (30 days):{' '}
          {h.evidence?.completed_tasks ?? 0} · Assigned tasks older than 7 days:{' '}
          {h.evidence?.aging_tasks ?? 0}
        </p>
      </details>
      {h.status === 'ready' && ['recruitment', 'promotion'].includes(h.kind) && (
        <>
          <button disabled={busy} onClick={() => decide(h, 'approved')}>
            Approve
          </button>
          <button disabled={busy} onClick={() => decide(h, 'rejected')}>
            Reject
          </button>
        </>
      )}
    </div>
  );
}

function CharacterPerformance({ state, onChange, notify }) {
  const { ask } = useSheet();
  const [actor, setActor] = useState(''),
    [kind, setKind] = useState('judgment'),
    [finding, setFinding] = useState('sound'),
    [source, setSource] = useState(''),
    [attribution, setAttribution] = useState('direct'),
    [confidence, setConfidence] = useState('0.8'),
    [reason, setReason] = useState(''),
    [context, setContext] = useState(''),
    [refs, setRefs] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const findings = {
    judgment: ['sound', 'unsound', 'uncertain'],
    conduct: ['substantiated', 'unsubstantiated', 'exemplary', 'uncertain'],
    performance: ['strong', 'deficient', 'uncertain'],
  };
  const investigation = kind === 'conduct' && finding !== 'exemplary';
  const evidence =
    kind === 'judgment'
      ? (state.characterDecisions || [])
          .filter(d => d.contact_id === actor && d.decision_context && d.decision)
          .map(d => ({ id: d.id, title: d.decision.title }))
      : investigation
        ? (state.operations?.investigations || [])
            .filter(c => ['substantiated', 'unsubstantiated', 'closed'].includes(c.status))
            .map(c => ({ id: c.id, title: c.title + ' · ' + c.status }))
        : (state.characterConsequences || [])
            .filter(
              c =>
                c.contact_id === actor &&
                [
                  'report-delivered',
                  'expense-posted',
                  'message-delivered-in-app',
                  'reserved-action-executed',
                  'task-assigned',
                  'delegated-work-completed',
                  'contract-completed',
                  'contract-disputed',
                  'contract-suspended',
                  'contract-terminated',
                ].includes(c.outcome),
            )
            .map(c => ({ id: c.id, title: c.outcome + ' · ' + shortDate(c.occurred_at) }));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/character-assessment/' + actor, {
        method: 'POST',
        body: {
          kind,
          finding,
          sourceId: source,
          attribution,
          confidence: Number(confidence),
          reason,
          knownAtDecision: kind === 'judgment' ? context : undefined,
          subjectLink: investigation ? context : undefined,
          evidenceIds: refs,
        },
      });
      await onChange();
      setReason('');
      setContext('');
      notify('Evidence-based assessment recorded.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function withdraw(id) {
    if (busy) return;
    const why = await askText(ask, {
      title: 'Withdraw assessment',
      label: 'Why should it be withdrawn?',
      type: 'textarea',
      confirmLabel: 'Withdraw',
    });
    if (!why?.trim() || busy) return;
    setBusy(true);
    try {
      await api('/character-assessment/' + id + '/withdraw', { method: 'POST', body: { reason: why } });
      await onChange();
      notify('Assessment withdrawn; history retained.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const scores = [...(state.characterPerformance || [])].sort(
    (a, b) =>
      a.roleGroup.localeCompare(b.roleGroup) ||
      (a.rank ?? 999) - (b.rank ?? 999) ||
      a.name.localeCompare(b.name),
  );
  const reviewRows = (state.characterConsequences || []).filter(
    r =>
      r.source_type === 'chairman-assessment' &&
      r.contact_id === actor &&
      !(state.characterConsequences || []).some(c => c.supersedes_id === r.id),
  );
  return (
    <div className="content-section">
      <h3>Performance</h3>
      <p className="subtle">
        Ranks compare people in the same kind of role. Scores reflect evidence, not
        personality, agreement with the Chairman or unproven allegations.
      </p>
      {scores
        .filter(p => p.kind === 'internal' || p.kind === 'former-employee')
        .map(p => (
          <PerformanceCard key={p.id} p={p} compact />
        ))}
      <Collapsible title="Record an assessment" description="Write feedback backed by recorded evidence">
      <form className="form-card" aria-busy={busy} onSubmit={save}>
        <h3>Record an evidence-based assessment</h3>
        <p className="subtle">
          Your written feedback goes to the person you selected. Private investigation evidence stays in the
          review record.
        </p>
        <label>
          Person
          <select
            required
            value={actor}
            onChange={e => {
              setActor(e.target.value);
              setSource('');
              setRefs([]);
            }}
          >
            <option value="">Select person</option>
            {state.contacts.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assessment category
          <select
            value={kind}
            onChange={e => {
              setKind(e.target.value);
              setFinding(findings[e.target.value][0]);
              setSource('');
              setRefs([]);
              setContext('');
            }}
          >
            <option value="judgment">Decision quality</option>
            <option value="conduct">Integrity / conduct</option>
            <option value="performance">Work quality</option>
          </select>
        </label>
        <label>
          Finding
          <select
            value={finding}
            onChange={e => {
              setFinding(e.target.value);
              setSource('');
              setRefs([]);
            }}
          >
            {findings[kind].map(f => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Recorded evidence
          <select
            required
            value={source}
            onChange={e => {
              setSource(e.target.value);
              setRefs([]);
            }}
          >
            <option value="">Select evidence</option>
            {evidence.map(x => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </label>
        {investigation && (
          <fieldset>
            <legend>Supporting investigation evidence</legend>
            {(state.operations?.evidence || [])
              .filter(x => x.case_id === source)
              .map(x => (
                <label key={x.id}>
                  <input
                    type="checkbox"
                    checked={refs.includes(x.id)}
                    onChange={e =>
                      setRefs(old => (e.target.checked ? [...old, x.id] : old.filter(id => id !== x.id)))
                    }
                  />
                  {x.description}
                </label>
              ))}
          </fieldset>
        )}
        {(kind === 'judgment' || investigation) && (
          <label>
            {investigation
              ? 'How does the evidence establish this person’s responsibility?'
              : 'What was reasonably knowable when the decision was made?'}
            <textarea required value={context} onChange={e => setContext(e.target.value)} maxLength={1800} />
          </label>
        )}
        <label>
          Attribution
          <select value={attribution} onChange={e => setAttribution(e.target.value)}>
            <option value="direct">Individual responsibility</option>
            <option value="shared">Shared responsibility</option>
            <option value="external">External factors</option>
            <option value="uncertain">Uncertain</option>
          </select>
        </label>
        <label>
          Confidence (0–1)
          <input
            type="number"
            min="0"
            max="1"
            step=".1"
            required
            value={confidence}
            onChange={e => setConfidence(e.target.value)}
          />
        </label>
        <label>
          Reason and evidence interpretation
          <textarea required maxLength={1800} value={reason} onChange={e => setReason(e.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button
          type="submit"
          className="primary-btn"
          disabled={busy || !actor || !source || (investigation && !refs.length)}
        >
          Record assessment
        </button>
      </form>
      </Collapsible>
      {reviewRows.map(r => (
        <div className="detail-section" key={r.id}>
          <b>{r.outcome}</b>
          <p>{r.reason}</p>
          <button disabled={busy} onClick={() => withdraw(r.id)}>
            Withdraw assessment
          </button>
        </div>
      ))}
    </div>
  );
}
export function Employees({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [company, setCompany] = useState(state.companies[0]?.id || ''),
    [name, setName] = useState(''),
    [title, setTitle] = useState(''),
    [salary, setSalary] = useState(''),
    [key, setKey] = useState(() => crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(null),
    [reason, setReason] = useState(''),
    [changing, setChanging] = useState(null),
    [newTitle, setNewTitle] = useState(''),
    [newSalary, setNewSalary] = useState(''),
    [changeReason, setChangeReason] = useState('');
  // A raise, pay cut or new title, decided by the Chairman (lib/employment.mjs changeEmployee).
  async function change(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/employees/' + changing.id + '/change', {
        method: 'POST',
        body: {
          title: newTitle.trim() !== changing.job_title ? newTitle.trim() : '',
          salary: newSalary.trim(),
          reason: changeReason
        }
      });
      setChanging(null);
      await onChange();
      notify(changing.name + ' has been told.');
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function hire(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/employees', {
        method: 'POST',
        body: { companyId: company, name, title, salary, operationKey: key },
      });
      setName('');
      setTitle('');
      setSalary('');
      setKey(crypto.randomUUID());
      await onChange();
      notify('Employee hired and added to Contacts.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function fire(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/employees/' + selected.id + '/terminate', { method: 'POST', body: { reason } });
      setSelected(null);
      setReason('');
      await onChange();
      notify('Employment ended. Contact history retained.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(h, decision) {
    const reason = await askText(ask, {
      title: 'Record your decision',
      label: decision === 'approved' ? 'Why are you approving it?' : 'Why are you rejecting it?',
      type: 'textarea',
    });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await api('/hr-cases/' + h.id + '/decide', { method: 'POST', body: { decision, reason } });
      await onChange();
      notify(
        decision === 'approved'
          ? 'Approved; HR will execute the recorded proposal.'
          : 'HR proposal rejected.',
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  // A steady order (highest paid first, then by name), so rows don't jump between visits.
  const payroll = [...(state.employees || [])].sort(
    (a, b) => Number(b.annual_salary || 0) - Number(a.annual_salary || 0) || String(a.name).localeCompare(String(b.name))
  );
  const hrCases = state.hrCases || [];
  const openHrCases = hrCases.filter(h => !SETTLED_HR_STATUSES.includes(h.status));
  const pastHrCases = hrCases.filter(h => SETTLED_HR_STATUSES.includes(h.status));
  return (
    <>
      <AppHeader title="Employees" back={onBack} />
      <div className="content-section">
        <h3>HR proposals</h3>
        {!openHrCases.length && (
          <p className="subtle">Nothing waiting. HR brings reviews and vacancies here when they arise.</p>
        )}
        {openHrCases.map(h => (
          <HrCaseCard key={h.id} h={h} busy={busy} decide={decide} />
        ))}
        {pastHrCases.length > 0 && (
          // Settled cases stay on record but out of the way, so what needs him leads.
          <Collapsible title={'Past HR decisions (' + pastHrCases.length + ')'} description="Reviews and changes already settled">
            {pastHrCases.map(h => (
              <HrCaseCard key={h.id} h={h} busy={busy} decide={decide} />
            ))}
          </Collapsible>
        )}
      </div>
      <div className="content-section">
        <h3>Leadership</h3>
        <p className="subtle">Board members and appointments that sit outside the payroll.</p>
        {state.contacts
          .filter(c => c.kind === 'internal' && !(state.employees || []).some(e => e.contact_id === c.id))
          .map(c => (
            <div key={c.id} className="finance-company">
              <div>
                <Avatar name={c.name} size={40} />
                <div>
                  <b>{c.name}</b>
                  <small>{c.title}</small>
                </div>
              </div>
            </div>
          ))}
      </div>
      <div className="content-section">
        <h3>On the payroll</h3>
        {!(state.employees || []).length && <p className="subtle">Nobody has been hired yet.</p>}
        {payroll.map(e => (
          <div className="detail-section" key={e.id}>
            <div className="card-head">
              <div>
                <b>{e.name}</b>
                <small>
                  {e.job_title} · {e.company_name}
                </small>
              </div>
              <span className={'status-pill' + (e.status === 'active' ? ' positive' : '')}>{statusWord(e.status)}</span>
            </div>
            <p>Annual salary: {usd(e.annual_salary)}</p>
            {e.separation_type && (
              <p>
                Separation: {e.separation_type} · {e.termination_reason}
              </p>
            )}
            {e.disposed_at && <p>Employment continues with former subsidiary · read-only.</p>}
            {!e.disposed_at && e.status === 'active' && (
              <button
                className="link-btn"
                disabled={busy}
                onClick={() => {
                  setChanging(e);
                  setNewTitle(e.job_title);
                  setNewSalary('');
                  setChangeReason('');
                }}
              >
                Change role or pay
              </button>
            )}
            {!e.disposed_at && e.status === 'active' && (
              <button
                className="text-danger"
                disabled={busy}
                onClick={() => {
                  setSelected(e);
                  setReason('');
                }}
              >
                End employment
              </button>
            )}
          </div>
        ))}
      </div>
      {changing && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={change}>
          <h3>Change role or pay: {changing.name}</h3>
          <p>
            Now: {changing.job_title} · {usd(changing.annual_salary)} a year. They will be told, and it bears on their loyalty.
          </p>
          <label>
            Role
            <input type="text" name="role" autoComplete="off" maxLength={100} value={newTitle} onChange={e => setNewTitle(e.target.value)} />
          </label>
          <label>
            New annual salary (USD) <small>(leave blank to keep)</small>
            <input type="text" name="salary" autoComplete="off" inputMode="decimal" value={newSalary} onChange={e => setNewSalary(e.target.value)} />
          </label>
          <label>
            Reason
            <textarea required value={changeReason} onChange={e => setChangeReason(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy}>
            Confirm change
          </button>
          <button type="button" className="form-secondary" onClick={() => setChanging(null)}>
            Cancel
          </button>
        </form>
      )}
      {selected && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={fire}>
          <h3>End employment: {selected.name}</h3>
          <p>Contact and communication history will be retained. Open tasks will be cancelled.</p>
          <label>
            Reason
            <textarea required value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy}>
            Confirm termination
          </button>
          <button type="button" className="form-secondary" onClick={() => setSelected(null)}>
            Keep employee
          </button>
        </form>
      )}
      <CharacterPerformance state={state} onChange={onChange} notify={notify} />
      <div className="content-section">
        <Collapsible title="Appoint an employee" description="Hire someone into a group company">
          <form className="form-card" aria-busy={busy} onSubmit={hire}>
            <h3>Appoint an employee</h3>
            <label>
              Company
              <select value={company} onChange={e => setCompany(e.target.value)}>
                {state.companies.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Name
              <input required value={name} onChange={e => setName(e.target.value)} />
            </label>
            <label>
              Role
              <input required value={title} onChange={e => setTitle(e.target.value)} />
            </label>
            <label>
              Agreed annual salary (USD)
              <input required inputMode="decimal" value={salary} onChange={e => setSalary(e.target.value)} />
            </label>
            <button type="submit" className="primary-btn" disabled={busy || !company}>
              Hire employee
            </button>
          </form>
        </Collapsible>
      </div>
    </>
  );
}
