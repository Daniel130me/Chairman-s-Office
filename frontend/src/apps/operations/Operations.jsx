import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd, shortDate, shortTime } from '../../api.js';
import DisputePaymentPlans from '../../DisputePaymentPlans.jsx';
import AdvancedOperations from '../../AdvancedOperations.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
export function Operations({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const companies = state.companies || [],
    [company, setCompany] = useState(companies[0]?.id || ''),
    [customer, setCustomer] = useState(''),
    [description, setDescription] = useState(''),
    [amount, setAmount] = useState(''),
    [due, setDue] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
    [invoiceKey, setInvoiceKey] = useState(() => crypto.randomUUID()),
    [title, setTitle] = useState(''),
    [counterparty, setCounterparty] = useState(''),
    [terms, setTerms] = useState(''),
    [value, setValue] = useState(''),
    [contractKey, setContractKey] = useState(() => crypto.randomUUID()),
    [period, setPeriod] = useState(() => {
      const d = new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)).toISOString().slice(0, 7);
    }),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState('');
  const ops = state.operations || { invoices: [], contracts: [], payroll: [], auditLog: [] };
  async function createInv(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/invoices', {
        method: 'POST',
        body: {
          companyId: company,
          customer,
          description,
          amount,
          dueAt: new Date(due + 'T23:59:59').toISOString(),
          operationKey: invoiceKey,
        },
      });
      setCustomer('');
      setDescription('');
      setAmount('');
      setInvoiceKey(crypto.randomUUID());
      await onChange();
      notify('Invoice issued. No payment has been recorded yet.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function pay(id) {
    setBusy(true);
    try {
      await api('/invoices/' + id + '/pay', { method: 'POST', body: {} });
      await onChange();
      notify('Payment posted to the company ledger.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function createCtr(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/contracts', {
        method: 'POST',
        body: { companyId: company, title, counterparty, terms, value, operationKey: contractKey },
      });
      setTitle('');
      setCounterparty('');
      setTerms('');
      setValue('');
      setContractKey(crypto.randomUUID());
      await onChange();
      notify('Contract draft saved for review.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function changeContract(id, status) {
    const why = await askText(ask, {
      title: 'Contract decision',
      label: 'Reason for this decision',
      type: 'textarea',
    });
    if (!why?.trim()) return;
    setBusy(true);
    try {
      await api('/contracts/' + id + '/transition', { method: 'POST', body: { status, reason: why } });
      await onChange();
      notify('Contract status updated and audited.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function payroll() {
    setBusy(true);
    try {
      await api('/payroll/run', { method: 'POST', body: { companyId: company, periodMonth: period } });
      await onChange();
      notify('Payroll paid.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Operations" back={onBack} />
      <AdvancedOperations state={state} onChange={onChange} notify={notify} />
      <DisputePaymentPlans state={state} onChange={onChange} notify={notify} />
      <div className="form-card">
        <label>
          Operating company
          <select value={company} onChange={e => setCompany(e.target.value)}>
            {companies.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Collapsible title="Issue an invoice" description="Bill a customer">
        <form className="form-card" aria-busy={busy} onSubmit={createInv}>
          <h3>Issue customer invoice</h3>
          <label>
            Customer
            <input required value={customer} onChange={e => setCustomer(e.target.value)} />
          </label>
          <label>
            Description
            <input required value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <label>
            Amount (USD)
            <input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          <label>
            Due date
            <input type="date" required value={due} onChange={e => setDue(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !company}>
            Issue invoice
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Invoices</h3>
        {ops.invoices.map(x => (
          <div className="detail-section" key={x.id}>
            <b>
              {x.invoice_number} · {x.customer_name}
            </b>
            <RichText text={x.company_name + ' · ' + x.description} />
            <p>
              {usd(x.amount)} · {x.status} · Due {shortDate(x.due_at)}
            </p>
            {x.settlement_paid !== null && x.settlement_paid !== undefined && (
              <p>
                Settlement received {usd(x.settlement_paid)} · Credit {usd(x.settlement_credit)}
              </p>
            )}
            {x.disposed_at && <p>Transferred with former subsidiary · read-only.</p>}
            {!x.disposed_at && x.status === 'issued' && (
              <button disabled={busy} onClick={() => pay(x.id)}>
                Record payment received
              </button>
            )}
          </div>
        ))}
      </div>
      <Collapsible title="Draft a contract" description="Agree terms with a customer or supplier">
        <form className="form-card" aria-busy={busy} onSubmit={createCtr}>
          <h3>Draft commercial contract</h3>
          <label>
            Title
            <input required value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label>
            Counterparty
            <input required value={counterparty} onChange={e => setCounterparty(e.target.value)} />
          </label>
          <label>
            Contract value (USD)
            <input required inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} />
          </label>
          <label>
            Terms and conditions
            <textarea required value={terms} onChange={e => setTerms(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !company}>
            Save draft
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Contracts</h3>
        {ops.contracts.map(x => (
          <div className="detail-section" key={x.id}>
            <b>{x.title}</b>
            <p>
              {x.counterparty} · {x.company_name} · {usd(x.value)}
            </p>
            <p>Status: {x.status}</p>
            {x.disposed_at && <p>Transferred with former subsidiary · read-only.</p>}
            {!x.disposed_at && x.status === 'draft' && (
              <button disabled={busy} onClick={() => changeContract(x.id, 'active')}>
                Approve and activate
              </button>
            )}
            {!x.disposed_at && x.status === 'active' && (
              <>
                <button disabled={busy} onClick={() => changeContract(x.id, 'completed')}>
                  Mark completed
                </button>
                <button disabled={busy} onClick={() => changeContract(x.id, 'disputed')}>
                  Raise dispute
                </button>
                <button disabled={busy} onClick={() => changeContract(x.id, 'terminated')}>
                  Terminate
                </button>
              </>
            )}
            {!x.disposed_at && x.status === 'disputed' && (
              <button disabled={busy} onClick={() => changeContract(x.id, 'active')}>
                Resolve and reactivate
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="form-card">
        <h3>Monthly payroll</h3>
        <label>
          Payroll month
          <input type="month" value={period} onChange={e => setPeriod(e.target.value)} />
        </label>
        <p>
          Calculates prorated salary for completed calendar months using historical employment dates and
          terms. Requires sufficient company cash. This records a salary payment from company cash.
        </p>
        <button className="primary-btn" disabled={busy || !company} onClick={payroll}>
          Run payroll
        </button>
      </div>
      <div className="content-section">
        <h3>Payroll history</h3>
        {ops.payroll.map(x => (
          <div className="detail-section" key={x.id}>
            <b>
              {x.company_name} · {x.period_month}
            </b>
            <p>
              {x.employee_count} employees · {usd(x.total)} · {shortDate(x.paid_at)}
            </p>
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Audit trail</h3>
        {ops.auditLog.map(x => (
          <div className="detail-section" key={x.id}>
            <b>
              {x.action} · {x.entity_type}
            </b>
            <p>
              {x.actor_name} · {shortDate(x.created_at)} {shortTime(x.created_at)}
            </p>
            <RichText text={x.reason || 'No additional reason recorded.'} />
          </div>
        ))}
      </div>
    </>
  );
}
