import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
import { statusTone } from '../../ui/format.js';
function CharacterAuthority({ state, onChange, notify }) {
  const executives = (state.contacts || []).filter(c => c.kind === 'internal'),
    companies = (state.companies || []).filter(c => !c.disposed_at);
  const [actor, setActor] = useState(''),
    [company, setCompany] = useState(''),
    [action, setAction] = useState('assign-task'),
    [mode, setMode] = useState('chairman'),
    [reviewer, setReviewer] = useState(''),
    [per, setPer] = useState(''),
    [daily, setDaily] = useState(''),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const requiresLimits = action === 'expense' && ['delegated', 'coapproval'].includes(mode);
  const names = id => executives.find(c => c.id === id)?.name || 'Executive';
  const companyName = id => companies.find(c => c.id === id)?.name || 'Company';
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await api('/character-authority/' + actor, {
        method: 'POST',
        body: {
          companyId: company,
          actionType: action,
          mode,
          reviewerId: mode === 'coapproval' ? reviewer : undefined,
          perActionLimit: requiresLimits ? per : undefined,
          dailyLimit: requiresLimits ? daily : undefined,
          reason: reason.trim(),
        },
      });
      await onChange();
      setReason('');
      notify('Authority policy saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Collapsible title="Delegate authority" description="Let an executive act within limits you set">
        <form className="form-card" onSubmit={save} aria-busy={busy}>
          <h3>Executive authority</h3>
          <p className="form-help">
            Delegation applies only to the selected executive, company and action. Employment changes and
            contract activation remain reserved. Expenses post to the company ledger.
          </p>
          <label>
            Executive
            <select
              required
              value={actor}
              onChange={e => {
                setActor(e.target.value);
                setReviewer('');
              }}
            >
              <option value="">Select executive</option>
              {executives.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Company
            <select required value={company} onChange={e => setCompany(e.target.value)}>
              <option value="">Select company</option>
              {companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Action
            <select value={action} onChange={e => setAction(e.target.value)}>
              <option value="assign-task">Assign tasks</option>
              <option value="expense">Expense</option>
            </select>
          </label>
          <label>
            Authority
            <select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="chairman">Chairman approval</option>
              <option value="delegated">Delegated execution</option>
              <option value="coapproval">Independent executive approval</option>
              <option value="prohibited">Prohibited</option>
            </select>
          </label>
          {mode === 'coapproval' && (
            <label>
              Independent reviewer
              <select required value={reviewer} onChange={e => setReviewer(e.target.value)}>
                <option value="">Select reviewer</option>
                {executives
                  .filter(c => c.id !== actor)
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {requiresLimits && (
            <>
              <label>
                Per-action limit (USD)
                <input required inputMode="decimal" value={per} onChange={e => setPer(e.target.value)} />
              </label>
              <label>
                Daily limit (USD)
                <input required inputMode="decimal" value={daily} onChange={e => setDaily(e.target.value)} />
              </label>
            </>
          )}
          <label>
            Delegation reason
            <textarea required maxLength={700} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary-btn" type="submit" disabled={busy || !actor || !company}>
            Save authority policy
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Current authority grants</h3>
        {(state.characterAuthorityGrants || []).map(g => (
          <div className="detail-section" key={g.id}>
            <b>
              {names(g.contact_id)} · {companyName(g.company_id)}
            </b>
            <p>
              {g.action_type} · {g.mode}
            </p>
            {g.per_action_limit && (
              <p>
                {usd(g.per_action_limit)} per action · {usd(g.daily_limit)} daily
              </p>
            )}
            {g.reviewer_id && <p>Reviewer: {names(g.reviewer_id)}</p>}
            <p>{g.reason}</p>
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Decisions your people made on their own</h3>
        {(state.characterDecisions || []).map(d => (
          <div className="detail-section" key={d.id}>
            <b>{d.decision?.title || 'Decision pending'}</b>
            <p>
              {d.character_name} · {d.decision?.choice || 'Undecided'} · {d.status}
            </p>
            {d.decision?.reason && <RichText text={d.decision.reason} />}
            <p>{d.authority?.reason || ''}</p>
            {d.parent_decision_id && <p>Follow-up decision · coordination step {d.coordination_depth}</p>}
            {d.result?.callStatus && (
              <p>
                Call:{' '}
                {d.result.callStatus === 'queued'
                  ? 'Queued — check the actual call history'
                  : d.result.callStatus}
              </p>
            )}
            {d.review && (
              <p>
                Independent review: {d.review.choice} · {d.review.reason}
              </p>
            )}
            {d.result?.taskId && <p>Task assigned; completion is tracked separately.</p>}
            {d.last_error && <p>Processing issue: {d.last_error}</p>}
          </div>
        ))}
      </div>
    </>
  );
}
export function Approvals({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [busy, setBusy] = useState(false);
  const rows = state.actionRequests || [];
  async function decide(row, decision) {
    const reason = await askText(ask, {
      title: decision === 'approved' ? 'Approve request' : 'Reject request',
      label: decision === 'approved' ? 'Why are you approving it?' : 'Why are you rejecting it?',
      type: 'textarea',
      confirmLabel: decision === 'approved' ? 'Approve' : 'Reject',
    });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const result = await api('/approvals/' + row.id + '/decide', {
        method: 'POST',
        body: { decision, reason },
      });
      await onChange();
      notify(
        result.approval.status === 'executed'
          ? 'Approved action executed and recorded.'
          : result.approval.status === 'failed'
            ? 'Approval recorded, but execution failed. Review the error and retry if appropriate.'
            : decision === 'rejected'
              ? 'Request rejected.'
              : 'Approved; execution is queued.',
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Approvals" back={onBack} />
      <div className="content-section">
        <h3>Pending requests</h3>
        {rows
          .filter(x => x.status === 'pending')
          .map(x => (
            <div className="detail-section" key={x.id}>
              <div className="card-head">
                <div>
                  <b>{x.title}</b>
                  <small>
                    {x.requester_name} · {x.requester_title}
                  </small>
                </div>
                <span className="status-pill warning">{x.action_type}</span>
              </div>
              <RichText text={x.reason} />
              <p>{x.company_name || 'Group-wide'}</p>
              <div className="card-actions">
                <button className="primary-mini" disabled={busy} onClick={() => decide(x, 'approved')}>
                  Approve
                </button>
                <button disabled={busy} onClick={() => decide(x, 'rejected')}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        {!rows.some(x => x.status === 'pending') && (
          <Empty title="Nothing waiting for you" description="Requests from your executives appear here." />
        )}
      </div>
      <div className="content-section">
        <h3>Decision history</h3>
        {!rows.some(x => x.status !== 'pending') && <p className="subtle">No decisions recorded yet.</p>}
        {rows
          .filter(x => x.status !== 'pending')
          .map(x => (
            <div className="detail-section" key={x.id}>
              <div className="card-head">
                <div>
                  <b>{x.title}</b>
                  <small>
                    {x.requester_name} · {x.action_type}
                  </small>
                </div>
                <span className={'status-pill ' + statusTone(x.status)}>{x.status}</span>
              </div>
              <RichText text={x.reason} />
              {x.decision_reason && <p>Decision: {x.decision_reason}</p>}
              {x.last_error && (
                <>
                  <p>Execution issue: {x.last_error}</p>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      const why = await askText(ask, {
                        title: 'Retry execution',
                        label: 'Why retry it?',
                        type: 'textarea',
                        confirmLabel: 'Retry',
                      });
                      if (!why?.trim()) return;
                      setBusy(true);
                      try {
                        const r = await api('/approvals/' + x.id + '/retry', {
                          method: 'POST',
                          body: { reason: why },
                        });
                        await onChange();
                        notify(
                          r.approval.status === 'executed'
                            ? 'Retry succeeded.'
                            : 'Retry did not complete; review the error.',
                        );
                      } catch (e) {
                        notify(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Retry execution
                  </button>
                </>
              )}
            </div>
          ))}
      </div>
      <CharacterAuthority state={state} onChange={onChange} notify={notify} />
    </>
  );
}
