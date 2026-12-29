import { shortDate } from '../../api.js';
export function PerformanceCard({ p, compact = false }) {
  if (!p) return <p className="subtle">No assessment available.</p>;
  return (
    <div className="detail-section">
      <div className="card-head">
        <div>
          <b>{p.name}</b>
          <small>{p.title}</small>
        </div>
        <span className={'status-pill' + (p.rank ? ' accent' : '')}>
          {p.rank ? 'Rank ' + p.rank + ' · ' + p.roleGroup : 'Unranked'}
        </span>
      </div>
      <p>
        {p.score == null
          ? 'Insufficient evidence for ranking'
          : p.score + ' / 100 · ' + Math.round(p.confidence * 100) + '% evidence confidence'}{' '}
        · {p.evidenceCount} scored observations
      </p>
      {p.previousScore != null && <p>Previous 30-day comparison: {p.previousScore}/100</p>}
      <p>
        Recommendation: {p.recommendation.action.replaceAll('-', ' ')} · {p.recommendation.reason}
      </p>
      <details open={!compact}>
        <summary>Performance dimensions and evidence</summary>
        {Object.entries(p.dimensions || {}).map(([key, d]) => (
          <div key={key} className="fact-row">
            <span>{key.replace(/([A-Z])/g, ' $1')}</span>
            <b>
              {d.score == null ? 'Not assessed' : d.score + '/100'} · {d.evidenceCount} observations
            </b>
          </div>
        ))}
        <p className="subtle">
          Scores use role-weighted evidence from the last {p.periodDays} days. Unknown dimensions are not
          scored.
        </p>
        <h4>Recent recorded outcomes</h4>
        {p.recentEvidence?.map(x => (
          <p key={x.id}>
            {shortDate(x.occurredAt)} · {x.outcome} · {x.reason} · {x.attribution} (
            {Math.round(Number(x.confidence) * 100)}%)
          </p>
        ))}
        <h4>Learning and development</h4>
        {Object.entries(p.development?.stateOffsets || {}).map(([key, v]) => (
          <p key={key}>
            {key}: {v > 0 ? '+' : ''}
            {v}
          </p>
        ))}
        {Object.entries(p.development?.traitOffsets || {}).map(([key, v]) => (
          <p key={key}>
            {key}: {v > 0 ? '+' : ''}
            {v}
          </p>
        ))}
        {!Object.keys(p.development?.stateOffsets || {}).length &&
          !Object.keys(p.development?.traitOffsets || {}).length && <p>No sustained trait changes yet.</p>}
        <h4>Observer-specific reputation</h4>
        {p.audiences?.map(a => (
          <p key={a.observerId}>
            {a.observerName} ({a.audience}) · Trust {a.trust} · Respect {a.respect} · Loyalty {a.loyalty} ·{' '}
            {a.evidenceCount} linked outcomes
          </p>
        ))}
      </details>
    </div>
  );
}
