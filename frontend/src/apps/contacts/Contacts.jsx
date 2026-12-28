import { useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function Contacts({ state, onBack, openContact }) {
  const [q, setQ] = useState('');
  const contacts = [...state.contacts]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter(c =>
      [c.name, c.title, c.company, ...(c.expertise || [])].join(' ').toLowerCase().includes(q.toLowerCase()),
    );
  return (
    <div className="contacts-page">
      <AppHeader
        title="Contacts"
        back={onBack}
        subtitle={state.contacts.length + ' people in your network'}
      />
      <div className="searchbox">
        <Search size={20} />
        <input
          value={q}
          placeholder="Search contacts, roles or expertise"
          onChange={e => setQ(e.target.value)}
        />
      </div>
      <div className="list-area">
        <p className="section-label">YOUR NETWORK</p>
        {contacts.map(person => (
          <button key={person.id} className="contact-row" onClick={() => openContact(person)}>
            <Avatar name={person.name} />
            <div className="row-copy">
              <strong>{person.name}</strong>
              <small>
                {person.title} · {person.company}
              </small>
              <small className="ellipsis">{(person.expertise || []).slice(0, 3).join(' · ')}</small>
            </div>
            <ChevronRight size={19} className="quiet-icon" />
          </button>
        ))}
        {!contacts.length && (
          <Empty title="No contacts found" description="Try another name, company, role or skill." />
        )}
      </div>
    </div>
  );
}
