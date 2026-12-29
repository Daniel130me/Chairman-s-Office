import { useState } from 'react';
import { api, usd, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
export function Philanthropy({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [source, setSource] = useState('personal'),
    [account, setAccount] = useState(state.personalAccounts?.[0]?.id || ''),
    [company, setCompany] = useState(state.companies[0]?.id || ''),
    [recipient, setRecipient] = useState(''),
    [program, setProgram] = useState(''),
    [purpose, setPurpose] = useState(''),
    [amount, setAmount] = useState(''),
    [busy, setBusy] = useState(false);
  // The account list can change while the app is open; fall back to the first account so the
  // select never shows one account while an empty id is sent.
  const accountId = (state.personalAccounts || []).some(a => a.id === account)
    ? account
    : state.personalAccounts?.[0]?.id || '';
  const grants = state.grants || [];
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/grants', {
        method: 'POST',
        body: {
          fundingSource: source,
          personalAccountId: accountId,
          companyId: company,
          recipient,
          program,
          purpose,
          amount,
          operationKey: crypto.randomUUID(),
        },
      });
      setRecipient('');
      setProgram('');
      setPurpose('');
      setAmount('');
      await onChange();
      notify('Grant proposal created. No funds have moved.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function act(id, action) {
    const reason = await askText(ask, { title: 'Reason to ' + action, label: 'Reason', type: 'textarea' });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await api('/grants/' + id + '/' + action, { method: 'POST', body: { reason } });
      await onChange();
      notify('Grant ' + action + ' recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function updateGrant(g, action, body) {
    setBusy(true);
    try {
      await api('/grants/' + g.id + '/' + action, { method: 'POST', body });
      await onChange();
      notify('Grant record updated.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function verify(g, status) {
    const evidence = await askText(ask, {
      title: 'Verify grant',
      label: 'Supporting evidence',
      type: 'textarea',
    });
    if (evidence?.trim()) await updateGrant(g, 'verify', { status, evidence });
  }
  async function impact(g) {
    const answer = await ask({
      title: 'Record impact',
      fields: [
        { name: 'metric', label: 'Measured outcome or metric', required: true },
        { name: 'value', label: 'Reported value', type: 'number', required: true },
        { name: 'unit', label: 'Unit of measurement', required: true },
        { name: 'evidence', label: 'Source or evidence', type: 'textarea', required: true },
      ],
      confirmLabel: 'Record impact',
    });
    if (!answer) return;
    const { metric, value, unit, evidence } = answer;
    await updateGrant(g, 'impact', { metric, value, unit, evidence, operationKey: crypto.randomUUID() });
  }
  return (
    <>
      <AppHeader title="Philanthropy" back={onBack} />
      <Collapsible title="Propose a grant" description="Give to a cause from you or a company">
        <form className="form-card" aria-busy={busy} onSubmit={create}>
          <h3>Propose a charitable grant</h3>
          <label>
            Funding source
            <select value={source} onChange={e => setSource(e.target.value)}>
              <option value="personal">Personal wealth</option>
              <option value="company">Company funds</option>
            </select>
          </label>
          {source === 'personal' && !accountId && (
            <p className="form-help">Add a personal account in Family Office before giving from personal wealth.</p>
          )}
          {source === 'personal' ? (
            <label>
              Personal account
              <select required value={accountId} onChange={e => setAccount(e.target.value)}>
                {(state.personalAccounts || []).map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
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
          )}
          <label>
            Recipient organization
            <input required value={recipient} onChange={e => setRecipient(e.target.value)} />
          </label>
          <label>
            Foundation / program
            <input required value={program} onChange={e => setProgram(e.target.value)} />
          </label>
          <label>
            Purpose
            <input required value={purpose} onChange={e => setPurpose(e.target.value)} />
          </label>
          <label>
            Grant amount (USD)
            <input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || (source === 'personal' && !accountId)}>
            Create grant proposal
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Grant register</h3>
        {grants.map(g => (
          <div className="detail-section" key={g.id}>
            <b>{g.recipient}</b>
            <p>
              {g.program} · {g.status} · {usd(g.amount)}
            </p>
            <p>
              {g.purpose} · {g.funding_source}
            </p>
            <p>Recipient verification: {g.verification_status || 'unverified'}</p>
            {g.verification_evidence && <p>{g.verification_evidence}</p>}
            {['proposed', 'approved', 'paid'].includes(g.status) && (
              <>
                <button disabled={busy} onClick={() => verify(g, 'verified')}>
                  Record verification
                </button>
                <button disabled={busy} onClick={() => verify(g, 'rejected')}>
                  Reject verification
                </button>
              </>
            )}
            {g.status === 'paid' && (
              <>
                <button disabled={busy} onClick={() => impact(g)}>
                  Record impact evidence
                </button>
                {!g.parent_grant_id && g.verification_status === 'verified' && (
                  <button
                    disabled={busy}
                    onClick={() => updateGrant(g, 'recurring', { enabled: !g.recurring_monthly })}
                  >
                    {g.recurring_monthly ? 'Stop monthly proposals' : 'Generate monthly proposals'}
                  </button>
                )}
              </>
            )}
            {g.next_grant_on && <p>Next proposed grant: {shortDate(g.next_grant_on)}</p>}
            {(state.grantImpact || [])
              .filter(i => i.grant_id === g.id)
              .map(i => (
                <p key={i.id}>
                  {i.metric}: {i.value} {i.unit} · Reported evidence: {i.evidence}
                </p>
              ))}
            {g.status === 'proposed' && (
              <button
                disabled={busy || (g.verification_required && g.verification_status !== 'verified')}
                onClick={() => act(g.id, 'approve')}
              >
                Approve grant
              </button>
            )}
            {g.status === 'approved' && (
              <button
                disabled={busy || (g.verification_required && g.verification_status !== 'verified')}
                onClick={() => act(g.id, 'pay')}
              >
                Disburse grant
              </button>
            )}
            {['proposed', 'approved'].includes(g.status) && (
              <button disabled={busy} onClick={() => act(g.id, 'cancel')}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
