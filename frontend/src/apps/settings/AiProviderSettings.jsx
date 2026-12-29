import { useEffect, useState } from 'react';
import { api } from '../../api.js';
export function AiProviderSettings({ notify }) {
  const [data, setData] = useState(null),
    [order, setOrder] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function refresh() {
    try {
      const r = await api('/providers');
      setData(r);
      setOrder(r.providers.map(p => p.name));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  // After a key is saved or removed: new status, same usage and order.
  function setProviders(providers) {
    setData(d => ({ ...d, providers }));
  }
  function move(i, d) {
    setOrder(old => {
      const next = [...old];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  }
  async function save() {
    setBusy(true);
    try {
      await api('/providers', { method: 'PUT', body: { order } });
      await refresh();
      notify('AI provider order saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="settings-group">
      <h3>AI providers &amp; usage</h3>
      <p className="settings-note">
        First configured provider is tried first. Usage starts at deployment; UTC days. Tokens are
        provider-reported, not billing totals.
      </p>
      {error && <p role="alert">{error}</p>}
      {order.map((name, i) => {
        const p = data.providers.find(x => x.name === name),
          rows = (data.usage || []).filter(x => x.provider === name && x.day === today),
          sum = k => rows.reduce((n, x) => n + Number(x[k]), 0);
        return (
          <div className="form-card" key={name}>
            <b>
              {i + 1}. {name}
            </b>
            <p>
              {p.model} · {p.keySource === 'saved' ? 'Your key' : p.keySource === 'server' ? 'App key' : 'No key'}
            </p>
            <ProviderKeyBox provider={p} onChange={setProviders} notify={notify} />
            <p>
              Today: {sum('attempts')} requests · {sum('successes')} HTTP successes · {sum('metered')} metered
              responses
            </p>
            <p>
              Input: {sum('input_tokens').toLocaleString()} · Output: {sum('output_tokens').toLocaleString()}{' '}
              tokens
            </p>
            <button disabled={busy || i === 0} onClick={() => move(i, -1)}>
              Move up
            </button>{' '}
            <button disabled={busy || i === order.length - 1} onClick={() => move(i, 1)}>
              Move down
            </button>
          </div>
        );
      })}
      <button className="primary-btn" disabled={busy || !data} onClick={save}>
        Save provider order
      </button>{' '}
      <button disabled={busy} onClick={refresh}>
        Refresh usage
      </button>
      <details>
        <summary>Last 7 days by model</summary>
        {(data?.usage || []).map(x => (
          <p key={x.day + x.provider + x.model}>
            {x.day} · {x.provider} · {x.model}: {x.attempts} requests, {x.input_tokens} input /{' '}
            {x.output_tokens} output tokens
          </p>
        ))}
      </details>
      <p className="settings-note">
        Vapi, separate audio APIs and unscoped workflows excluded. Complimentary allowance and charges must be
        checked with the provider.
      </p>
    </div>
  );
}
// Plain download link: the authenticated session cookie is sent automatically.

/**
 * One provider's key. The key typed here is sent once, checked with the provider by the
 * server, and stored encrypted; it is never shown again, only its last four characters.
 */
function ProviderKeyBox({ provider, onChange, notify }) {
  const [key, setKey] = useState(''),
    [accountId, setAccountId] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    if (!key.trim()) return;
    setBusy(true);
    setError('');
    try {
      const r = await api('/providers/keys/' + provider.name, { method: 'PUT', body: provider.needsAccount ? { key, accountId } : { key } });
      setKey('');
      setAccountId('');
      onChange(r.providers);
      notify('Key saved for ' + provider.name + '.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError('');
    try {
      const r = await api('/providers/keys/' + provider.name, { method: 'DELETE' });
      onChange(r.providers);
      notify('Your ' + provider.name + ' key was removed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="provider-key" onSubmit={save}>
      {provider.savedKeyLast4 && (
        <p>
          Your key ending {provider.savedKeyLast4}
          {provider.savedAccountLast4 ? ' · account ending ' + provider.savedAccountLast4 : ''}{' '}
          <button type="button" disabled={busy} onClick={remove}>
            Remove
          </button>
        </p>
      )}
      {provider.needsAccount && (
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label={'Account ID for ' + provider.name}
          placeholder="Account ID"
          value={accountId}
          onChange={e => setAccountId(e.target.value)}
          disabled={busy}
        />
      )}
      <input
        type="password"
        autoComplete="off"
        spellCheck={false}
        aria-label={'API key for ' + provider.name}
        placeholder={provider.needsAccount ? 'API token' : provider.savedKeyLast4 ? 'Paste a new key to replace it' : 'Paste API key'}
        value={key}
        onChange={e => setKey(e.target.value)}
        disabled={busy}
      />{' '}
      <button type="submit" disabled={busy || !key.trim() || (provider.needsAccount && !accountId.trim())}>
        {busy ? 'Checking…' : 'Save key'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
