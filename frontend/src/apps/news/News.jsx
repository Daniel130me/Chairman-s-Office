import { useState } from 'react';
import { Search, ArrowUpRight, Newspaper, RefreshCw } from 'lucide-react';
import { api, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function News({ state, onBack, onRefresh, notify }) {
  const [query, setQuery] = useState(''),
    [refreshing, setRefreshing] = useState(false);
  const items = (state.realWorldNews || []).filter(n =>
    (n.title + ' ' + n.domain + ' ' + (n.source_country || '')).toLowerCase().includes(query.toLowerCase()),
  );
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await api('/intelligence/refresh', { method: 'POST', body: {} });
      await new Promise(resolve => setTimeout(resolve, 7000));
      await onRefresh?.();
      notify?.(
        'News and external indicators refreshed. Review the source and publication dates before relying on them.',
      );
    } catch (error) {
      notify?.(error.message || 'The intelligence refresh could not be started.');
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <>
      <AppHeader
        title="News"
        back={onBack}
        subtitle="External reporting connected to your business world"
        action={
          <button className="icon-circle" disabled={refreshing} onClick={refresh}>
            <RefreshCw size={18} />
          </button>
        }
      />
      <div className="search-field">
        <Search size={18} />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search headlines and publishers"
        />
      </div>
      <div className="content-section">
        {items.map(item => (
          <article className="detail-section" key={item.id}>
            <div className="row-head">
              <b>{item.domain}</b>
              <small>
                {item.published_at ? shortDate(item.published_at) : 'Publication date unavailable'}
              </small>
            </div>
            <h3>{item.title}</h3>
            <p className="subtle">
              {[item.source_country, item.language].filter(Boolean).join(' · ') || 'External source'} ·
              Retrieved {shortDate(item.retrieved_at)}
            </p>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              Read original report <ArrowUpRight size={15} />
            </a>
          </article>
        ))}
        {!items.length && (
          <Empty
            title="No external reports yet"
            description="Use the refresh control to retrieve current reports from GDELT, Google News, BBC and The Guardian."
            icon={Newspaper}
          />
        )}
      </div>
      <div className="info-note">
        Headlines are third-party reporting, not independently verified facts. Review the original source
        before making business decisions. Available feeds include GDELT, Google News RSS, BBC and The
        Guardian.
      </div>
    </>
  );
}
