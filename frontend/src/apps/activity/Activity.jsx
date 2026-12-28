import { useEffect, useMemo, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import {
  Users,
  CalendarDays,
  BriefcaseBusiness,
  Landmark,
  FileText,
  ShieldCheck,
  ChevronRight,
  Search,
  Clock3,
  Check,
  ClipboardList,
  Globe2,
  HandCoins,
  X,
  PhoneCall,
} from 'lucide-react';
import { api, shortDate, shortTime } from '../../api.js';
import { buildActivityFeed, mergeActivityHistory } from '../../activity-feed.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function Activity({ state, user, onBack, targetEventId, onOpen }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all'),
    [period, setPeriod] = useState('all');
  const [catchUp, setCatchUp] = useState({ ready: false, lastSeenAt: null, firstVisit: true });
  const [history, setHistory] = useState({ rows: [], cursor: null, loading: true, error: null });
  const visitId = useRef(null),
    historyBusy = useRef(false);
  useEffect(() => {
    let active = true;
    visitId.current ||= globalThis.crypto.randomUUID();
    api('/activity/visit', { method: 'POST', body: { visitId: visitId.current } })
      .then(r => {
        if (active) setCatchUp({ ready: true, lastSeenAt: r.lastSeenAt, firstVisit: !r.lastSeenAt });
      })
      .catch(() => {
        if (active) setCatchUp({ ready: false, lastSeenAt: null, firstVisit: true });
      });
    api('/activity/history')
      .then(r => {
        if (active) setHistory({ rows: r.rows || [], cursor: r.nextCursor, loading: false, error: null });
      })
      .catch(e => {
        if (active) setHistory({ rows: [], cursor: null, loading: false, error: e.message });
      });
    return () => {
      active = false;
    };
  }, [user?.id]);
  const loadOlder = async () => {
    if (historyBusy.current) return;
    historyBusy.current = true;
    setHistory(h => ({ ...h, loading: true, error: null }));
    try {
      const r = await api(
        '/activity/history' + (history.cursor ? '?cursor=' + encodeURIComponent(history.cursor) : ''),
      );
      setHistory(h => ({
        rows: [...h.rows, ...(r.rows || [])],
        cursor: r.nextCursor,
        loading: false,
        error: null,
      }));
    } catch (e) {
      setHistory(h => ({ ...h, loading: false, error: e.message }));
    } finally {
      historyBusy.current = false;
    }
  };
  const items = useMemo(
    () => buildActivityFeed(mergeActivityHistory(state, history.rows), user),
    [state, history.rows, user],
  );
  useEffect(() => {
    if (targetEventId) {
      const target = document.getElementById('activity-' + targetEventId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetEventId, items.length]);
  const sinceLastVisit = items.filter(item => {
    const time = new Date(item.timestamp).getTime();
    return time <= Date.now() && (!catchUp.lastSeenAt || time > new Date(catchUp.lastSeenAt).getTime());
  });
  const newMessages = sinceLastVisit.filter(item => item.category === 'communication').length;
  const needsAttention = sinceLastVisit.filter(item => item.requiresAttention).length;
  const filters = [
    ['all', 'All activity'],
    ['attention', 'Needs attention'],
    ['you', 'You were involved'],
    ['away', 'While you were away'],
    ['communication', 'Calls & messages'],
    ['meetings', 'Meetings'],
    ['business-money', 'Business & money'],
    ['people', 'People'],
    ['security', 'Security'],
    ['personal', 'Personal'],
    ['intelligence', 'Intelligence'],
    ['documents', 'Documents'],
  ];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase(),
      now = Date.now();
    return items.filter(item => {
      if (filter === 'attention' && !item.requiresAttention) return false;
      if (filter === 'you' && !['you', 'addressed'].includes(item.participation)) return false;
      if (filter === 'away' && item.participation !== 'away') return false;
      if (filter === 'business-money' && !['business', 'finance'].includes(item.category)) return false;
      if (!['all', 'attention', 'you', 'away', 'business-money'].includes(filter) && item.category !== filter)
        return false;
      const time = new Date(item.timestamp).getTime(),
        age = now - time;
      if (period === 'today' && new Date(item.timestamp).toDateString() !== new Date().toDateString())
        return false;
      if (period === '7d' && Math.abs(age) > 7 * 24 * 60 * 60 * 1000) return false;
      if (period === '30d' && Math.abs(age) > 30 * 24 * 60 * 60 * 1000) return false;
      if (
        needle &&
        ![item.title, item.body, item.actor, item.person, item.company, item.source, item.status]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      )
        return false;
      return true;
    });
  }, [items, filter, period, query]);
  const grouped = useMemo(() => {
    const groups = new Map();
    for (const item of filtered) {
      const date = new Date(item.timestamp),
        today = new Date(),
        yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const label =
        date.toDateString() === today.toDateString()
          ? 'Today'
          : date.toDateString() === yesterday.toDateString()
            ? 'Yesterday'
            : date.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
              });
      const group = groups.get(label) || [];
      group.push(item);
      groups.set(label, group);
    }
    return [...groups.entries()].map(([label, entries]) => ({ label, items: entries }));
  }, [filtered]);
  const icons = {
    communication: PhoneCall,
    meetings: CalendarDays,
    finance: Landmark,
    people: Users,
    security: ShieldCheck,
    personal: HandCoins,
    intelligence: Globe2,
    documents: FileText,
    approvals: Check,
    business: BriefcaseBusiness,
  };
  const participationLabel = item =>
    item.participation === 'you'
      ? 'You participated'
      : item.participation === 'addressed'
        ? 'You were contacted'
        : 'While you were away';
  return (
    <>
      <AppHeader title="Activity" back={onBack} subtitle="Your executive world · recorded timeline" />
      <div className="activity-screen">
        <section className="activity-welcome">
          <div className="activity-welcome-head">
            <div>
              <span className="activity-eyebrow">YOUR EXECUTIVE BRIEFING</span>
              <h2>{user?.name ? 'Welcome back, ' + user.name.split(' ')[0] : 'Welcome back, Chairman'}</h2>
              <p>
                {catchUp.firstVisit
                  ? 'Your first visit to Activity. Here is the recorded history available in your office.'
                  : sinceLastVisit.length
                    ? 'Here is the loaded activity since your last visit.'
                    : 'No new activity in the loaded history since your last visit.'}
              </p>
            </div>
            <span className="activity-welcome-icon">
              <Clock3 size={25} />
            </span>
          </div>
          <div className="activity-stats">
            <div className="activity-stat">
              <strong>{catchUp.ready ? sinceLastVisit.length : '—'}</strong>
              <small>{catchUp.firstVisit ? 'Loaded records' : 'Loaded since last visit'}</small>
            </div>
            <div className="activity-stat">
              <strong>{catchUp.ready ? newMessages : '—'}</strong>
              <small>Calls & messages</small>
            </div>
            <div className="activity-stat">
              <strong>{catchUp.ready ? needsAttention : '—'}</strong>
              <small>Need attention</small>
            </div>
          </div>
          <div className="activity-welcome-foot">
            <span>Meetings · decisions · people · money · opportunities · risks</span>
            {catchUp.lastSeenAt && <span>Last visit {shortDate(catchUp.lastSeenAt)}</span>}
          </div>
        </section>
        <div className="activity-toolbar">
          <label className="activity-search">
            <Search size={18} />
            <input
              aria-label="Search activity"
              placeholder="Search people, companies, decisions..."
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>
          <select
            className="activity-period"
            aria-label="Activity date range"
            value={period}
            onChange={e => setPeriod(e.target.value)}
          >
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
          </select>
        </div>
        <div className="activity-filters" aria-label="Filter activity">
          {filters.map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={'activity-filter ' + (filter === id ? 'active' : '')}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="activity-results-heading">
          <b>{filter === 'all' ? 'All recorded activity' : filters.find(x => x[0] === filter)?.[1]}</b>
          <span>
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
          </span>
        </div>
        {grouped.length ? (
          <div className="activity-timeline">
            {grouped.map(group => (
              <section className="activity-day" key={group.label}>
                <h3>
                  {group.label}
                  <span>{group.items.length}</span>
                </h3>
                <div className="activity-list">
                  {group.items.map(item => {
                    const Icon = icons[item.category] || ClipboardList;
                    return (
                      <div className="activity-event" id={'activity-' + item.id} key={item.id}>
                        <div className="activity-event-rail">
                          <span className={'activity-event-icon ' + item.category}>
                            <Icon size={16} />
                          </span>
                          <span className="activity-event-line" />
                        </div>
                        <button
                          type="button"
                          className="activity-event-card"
                          onClick={() => onOpen?.(item)}
                          aria-label={'Open ' + item.title}
                        >
                          <div className="activity-event-top">
                            <span>{item.source}</span>
                            <time>{shortTime(item.timestamp)}</time>
                          </div>
                          <div className="activity-event-heading">
                            <strong>{item.title}</strong>
                            {item.requiresAttention && (
                              <span className="activity-attention">Action needed</span>
                            )}
                          </div>
                          {item.body && <RichText text={item.body} />}
                          <div className="activity-event-meta">
                            <span className={'activity-pill ' + item.participation}>
                              {participationLabel(item)}
                            </span>
                            {item.company && <span className="activity-pill">{item.company}</span>}
                            {item.status && <span className="activity-pill">{item.status}</span>}
                          </div>
                          <span className="activity-open-hint">
                            Open related app <ChevronRight size={13} />
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <Empty
            title={items.length ? 'No matching activity' : 'No recorded activity'}
            description={
              items.length
                ? 'Try another filter, date range or search term.'
                : 'Calls, conversations, meetings, decisions and business developments will appear here.'
            }
          />
        )}
        {history.error && <p className="activity-footnote">History could not be loaded: {history.error}</p>}
        {(history.cursor || history.error || history.loading) && (
          <button type="button" className="activity-filter" disabled={history.loading} onClick={loadOlder}>
            {history.loading ? 'Loading history…' : history.error ? 'Retry history' : 'Load older activity'}
          </button>
        )}
        {history.cursor && (
          <p className="activity-footnote">
            Older records are available. Counts and searches cover loaded records.
          </p>
        )}
        <p className="activity-footnote">
          The timeline is built from recorded office events and business records. It does not invent activity
          when no record exists.
        </p>
      </div>
    </>
  );
}
