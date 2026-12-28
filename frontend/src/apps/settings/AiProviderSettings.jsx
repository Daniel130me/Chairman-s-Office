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
              {p.model} · {p.configured ? 'Configured' : 'Not configured'}
            </p>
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
