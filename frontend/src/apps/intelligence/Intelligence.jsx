import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { ArrowUpRight, RefreshCw, Globe2 } from 'lucide-react';
import { api, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
export function Intelligence({ state, onBack, onOpen, onChange, notify }) {
  const [refreshing, setRefreshing] = useState(false);
  const percentFromBps = value =>
    (Number(value) > 0 ? '+' : '') + (Number(value || 0) / 100).toFixed(2) + '%';
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await api('/intelligence/refresh', { method: 'POST', body: {} });
      notify(
        'External intelligence refresh queued. New sourced reports will appear when processing completes.',
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <>
      <AppHeader title="Intelligence" back={onBack} subtitle="Your world never stands still" />
      <div className="intel-hero">
        <Globe2 size={31} />
        <h2>Executive intelligence</h2>
        <p>Signals, shifts and developments from inside and beyond your group.</p>
        <button className="primary-btn" disabled={refreshing} onClick={refresh}>
          <RefreshCw size={16} /> {refreshing ? 'Queueing refresh…' : 'Refresh external intelligence'}
        </button>
        <small>
          Last indicator refresh:{' '}
          {state.world.last_real_signal_at
            ? new Date(state.world.last_real_signal_at).toLocaleString()
            : 'Not yet refreshed'}{' '}
          · News:{' '}
          {state.world.last_real_news_at
            ? new Date(state.world.last_real_news_at).toLocaleString()
            : 'Not yet refreshed'}
        </small>
      </div>
      <div className="content-section">
        <h3>Latest sourced real-world signals</h3>
        {(state.realWorldSignals || []).map(s => (
          <div className="detail-section" key={s.id}>
            <b>{s.label}</b>
            <p>
              {Number(s.value).toLocaleString(undefined, { maximumFractionDigits: 4 })} {s.unit} · Observed{' '}
              {shortDate(s.observed_at)}
            </p>
            <p>Source: {s.source_name}</p>
            <a href={s.source_url} target="_blank" rel="noreferrer">
              Open source
            </a>
          </div>
        ))}
        {!(state.realWorldSignals || []).length && (
          <p className="settings-note">
            No sourced indicators are available yet. The world engine refreshes exchange rates, macroeconomic
            indicators and local weather when external sources respond.
          </p>
        )}
      </div>
      <div className="content-section">
        <h3>Latest external news</h3>
        {(state.realWorldNews || []).slice(0, 8).map(item => (
          <div className="detail-section" key={item.id}>
            <div className="row-head">
              <b>{item.domain}</b>
              <small>{item.published_at ? shortDate(item.published_at) : 'Date unavailable'}</small>
            </div>
            <p>{item.title}</p>
            <a href={item.url} target="_blank" rel="noreferrer">
              Read original report <ArrowUpRight size={14} />
            </a>
          </div>
        ))}
        {!(state.realWorldNews || []).length && (
          <p className="settings-note">
            No current external headlines are available. Check the News app for source status and refresh the
            feeds.
          </p>
        )}
      </div>
      <div className="content-section">
        <h3>External organizations</h3>
        {(state.externalOrganizations || []).map(o => (
          <div className="detail-section" key={o.id}>
            <b>{o.name}</b>
            <p>
              {o.organization_type} · {o.sector} · {o.market_position}
            </p>
            <p>
              Reputation {o.reputation}/100 · Competitive pressure {o.competitive_pressure}/100
            </p>
            <RichText text={o.strategy} />
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Independent character agendas</h3>
        {(state.characterGoals || [])
          .filter(g => g.status === 'active')
          .map(g => (
            <div className="detail-section" key={g.id}>
              <b>
                {g.character_name} · {g.title}
              </b>
              <p>
                {g.goal_type} · {g.priority} · {g.progress}% progress
              </p>
              <RichText text={g.description} />
            </div>
          ))}
      </div>
      <div className="content-section">
        <h3>Relationship developments</h3>
        {(state.relationshipOutcomes || []).map(r => (
          <div className="detail-section" key={r.id}>
            <b>{r.contact_name}</b>
            <RichText text={r.reason} />
            <p>
              Trust {r.before_state.trust} → {r.after_state.trust} · Tension {r.before_state.tension} →{' '}
              {r.after_state.tension}
            </p>
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Character-to-character relationship changes</h3>
        {(state.characterRelationshipEvents || []).map(e => (
          <div className="detail-section" key={e.id}>
            <b>
              {e.from_name} → {e.to_name}
            </b>
            <p>
              {e.event_type} · {shortDate(e.created_at)}
            </p>
            <RichText text={e.reason} />
            <p>
              Trust {e.before_state.trust} → {e.after_state.trust} · Respect {e.before_state.respect} →{' '}
              {e.after_state.respect} · Loyalty {e.before_state.loyalty} → {e.after_state.loyalty} · Tension{' '}
              {e.before_state.tension} → {e.after_state.tension}
            </p>
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Independent stakeholder outreach</h3>
        {(state.stakeholderEngagements || []).map(e => (
          <div className="detail-section" key={e.id}>
            <b>
              {e.contact_name} · {e.company}
            </b>
            <p>
              {e.kind} · {e.decision?.deliveredVia} · {shortDate(e.completed_at)}
            </p>
            <RichText text={e.decision?.message} />
            {state.threads.find(t => t.id === e.thread_id) && (
              <button onClick={() => onOpen(state.threads.find(t => t.id === e.thread_id))}>
                Review matter
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Competitor moves and financial consequences</h3>
        {(state.marketMoves || []).map(m => (
          <div className="detail-section" key={m.id}>
            <b>{m.title}</b>
            <p>
              {m.organization_name} · {m.move_type} · {shortDate(m.created_at)}
            </p>
            <RichText text={m.description} />
            <p>
              Assessment: {m.impact} · {m.impact_direction || 'unclassified'} · severity {m.severity || 2}/5
            </p>
            {Number(m.revenue_impact_bps) || Number(m.expense_impact_bps) ? (
              <p>
                Modeled operating effect: revenue {percentFromBps(m.revenue_impact_bps)} · operating costs{' '}
                {percentFromBps(m.expense_impact_bps)}. Starts {shortDate(m.impact_starts_on)} and fades
                through {shortDate(m.impact_expires_on)}.
              </p>
            ) : (
              <p>No direct ledger adjustment was justified for this move.</p>
            )}
          </div>
        ))}
        {!(state.marketMoves || []).length && <p className="subtle">No competitor moves recorded yet.</p>}
        <p className="settings-note">
          These are bounded market adjustments, not audited forecasts. They affect future daily
          operating-ledger entries and fade over 30 days.
        </p>
      </div>
      <div className="content-section">
        <h3>Latest developments</h3>
        {state.events.map(e => (
          <div className="intelligence-event" key={e.id}>
            <div className="intel-timeline" />
            <small>
              {shortDate(e.created_at)} · {e.kind}
            </small>
            <h4>{e.title}</h4>
            <RichText text={e.body} />
            {state.threads.find(t => t.id === e.thread_id) && (
              <button onClick={() => onOpen(state.threads.find(t => t.id === e.thread_id))}>
                Review matter <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
