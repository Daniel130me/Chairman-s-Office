import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd, shortDate } from '../../api.js';
import TravelConcierge from '../../TravelConcierge.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
import { revealOnMount } from '../../ui/reveal.js';
export function Travel({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [type, setType] = useState('business'),
    [title, setTitle] = useState(''),
    [origin, setOrigin] = useState(''),
    [destination, setDestination] = useState(''),
    [purpose, setPurpose] = useState(''),
    [depart, setDepart] = useState(''),
    [ret, setRet] = useState(''),
    [trip, setTrip] = useState(''),
    [bookingType, setBookingType] = useState('flight'),
    [provider, setProvider] = useState(''),
    [detail, setDetail] = useState(''),
    [amount, setAmount] = useState(''),
    [personalAccount, setPersonalAccount] = useState(state.personalAccounts?.[0]?.id || ''),
    [company, setCompany] = useState(state.companies[0]?.id || ''),
    [busy, setBusy] = useState(false);
  // The account list can change while the app is open; fall back to the first account so a
  // select never shows one account while an empty id is sent.
  const personalAccountId = (state.personalAccounts || []).some(a => a.id === personalAccount)
    ? personalAccount
    : state.personalAccounts?.[0]?.id || '';
  const trips = state.trips || [],
    bookings = state.travelBookings || [];
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const r = await api('/trips', {
        method: 'POST',
        body: {
          tripType: type,
          title,
          origin,
          destination,
          purpose,
          departAt: new Date(depart).toISOString(),
          returnAt: ret ? new Date(ret).toISOString() : null,
          operationKey: crypto.randomUUID(),
        },
      });
      setTrip(r.trip.id);
      setTitle('');
      setPurpose('');
      await onChange();
      notify('Trip itinerary created.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function add(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/trips/' + trip + '/bookings', {
        method: 'POST',
        body: {
          bookingType,
          provider,
          description: detail,
          amount,
          paymentSource: type === 'personal' ? 'personal' : 'company',
          personalAccountId,
          companyId: company,
          operationKey: crypto.randomUUID(),
        },
      });
      setProvider('');
      setDetail('');
      setAmount('');
      await onChange();
      notify('Booking added as pending. No money has moved yet.');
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
      await api('/bookings/' + id + '/' + action, { method: 'POST', body: { reason } });
      await onChange();
      notify('Booking ' + action + ' recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function refund(b) {
    const answer = await ask({
      title: 'Refund booking',
      fields: [
        {
          name: 'amount',
          label: 'Refund amount (USD)',
          type: 'money',
          defaultValue: (Number(b.amount) - Number(b.refunded_total || 0)).toFixed(2),
          required: true,
        },
        { name: 'reason', label: 'Reason for the refund', type: 'textarea', required: true },
      ],
      confirmLabel: 'Post refund',
    });
    if (!answer) return;
    const { amount, reason } = answer;
    setBusy(true);
    try {
      await api('/bookings/' + b.id + '/refund', {
        method: 'POST',
        body: { amount, reason, operationKey: crypto.randomUUID() },
      });
      await onChange();
      notify('Refund posted to the original funding account.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function revise(t) {
    const answer = await ask({
      title: 'Change itinerary',
      fields: [
        { name: 'origin', label: 'From', defaultValue: t.origin, required: true },
        { name: 'destination', label: 'To', defaultValue: t.destination, required: true },
        { name: 'departAt', label: 'Departure', type: 'datetime', defaultValue: t.depart_at, required: true },
        {
          name: 'returnAt',
          label: 'Return',
          type: 'datetime',
          defaultValue: t.return_at || '',
          required: false,
          hint: 'Leave empty for an open-ended trip.',
        },
        { name: 'reason', label: 'Reason for the change', type: 'textarea', required: true },
      ],
      confirmLabel: 'Save changes',
    });
    if (!answer) return;
    const { origin, destination, departAt, returnAt, reason } = answer;
    setBusy(true);
    try {
      await api('/trips/' + t.id + '/change', {
        method: 'POST',
        body: {
          origin,
          destination,
          departAt,
          returnAt: returnAt || null,
          reason,
          operationKey: crypto.randomUUID(),
        },
      });
      await onChange();
      notify('Itinerary revision recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Travel & Lifestyle" back={onBack} />
      <TravelConcierge state={state} onChange={onChange} notify={notify} />
      <Collapsible title="Plan a trip" description="Business or personal travel">
        <form className="form-card" aria-busy={busy} onSubmit={create}>
          <h3>Plan a trip</h3>
          <label>
            Trip type
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="business">Business</option>
              <option value="personal">Personal</option>
            </select>
          </label>
          <label>
            Trip title
            <input required value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label>
            Origin
            <input required value={origin} onChange={e => setOrigin(e.target.value)} />
          </label>
          <label>
            Destination
            <input required value={destination} onChange={e => setDestination(e.target.value)} />
          </label>
          <label>
            Purpose
            <input required value={purpose} onChange={e => setPurpose(e.target.value)} />
          </label>
          <label>
            Departure
            <input required type="datetime-local" value={depart} onChange={e => setDepart(e.target.value)} />
          </label>
          <label>
            Return
            <input type="datetime-local" value={ret} onChange={e => setRet(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy}>
            Create itinerary
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Trips</h3>
        {trips.map(t => (
          <div className="detail-section" key={t.id}>
            <b>{t.title}</b>
            <p>
              {t.origin} → {t.destination} · {t.trip_type} · {t.status}
            </p>
            <p>
              {shortDate(t.depart_at)} · {t.purpose}
            </p>
            {['planning', 'booked'].includes(t.status) && (
              <>
                <button
                  disabled={busy}
                  onClick={() => {
                    setTrip(t.id);
                    setType(t.trip_type);
                  }}
                >
                  Add booking
                </button>
                <button disabled={busy} onClick={() => revise(t)}>
                  Revise itinerary
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      {trip && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={add}>
          <h3>Add travel booking</h3>
          <label>
            Booking type
            <select value={bookingType} onChange={e => setBookingType(e.target.value)}>
              <option value="flight">Flight</option>
              <option value="hotel">Hotel</option>
              <option value="ground">Ground transport</option>
              <option value="experience">Experience</option>
              <option value="private-aviation">Private aviation</option>
              <option value="security">Travel security</option>
            </select>
          </label>
          <label>
            Provider
            <input required value={provider} onChange={e => setProvider(e.target.value)} />
          </label>
          <label>
            Description
            <input required value={detail} onChange={e => setDetail(e.target.value)} />
          </label>
          <label>
            Cost (USD)
            <input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          {type === 'personal' ? (
            <label>
              Personal payment account
              <select value={personalAccountId} onChange={e => setPersonalAccount(e.target.value)}>
                {(state.personalAccounts || []).map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Paying company
              <select value={company} onChange={e => setCompany(e.target.value)}>
                {state.companies.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="primary-btn" disabled={busy || !trip}>
            Add pending booking
          </button>
        </form>
      )}
      <div className="content-section">
        <h3>Bookings</h3>
        {bookings.map(b => (
          <div className="detail-section" key={b.id}>
            <b>
              {b.booking_type} · {b.provider}
            </b>
            <p>
              {b.trip_title} · {b.status} · {usd(b.amount)}
            </p>
            <RichText text={b.description} />
            {b.status === 'pending' && (
              <button disabled={busy} onClick={() => act(b.id, 'confirm')}>
                Confirm and pay
              </button>
            )}
            {['pending', 'booked'].includes(b.status) && (
              <button disabled={busy} onClick={() => act(b.id, 'cancel')}>
                Cancel
              </button>
            )}
            {Number(b.refunded_total || 0) > 0 && <p>Refunded {usd(b.refunded_total)}</p>}
            {b.status === 'cancelled' && b.booked_at && Number(b.refunded_total || 0) < Number(b.amount) && (
              <button disabled={busy} onClick={() => refund(b)}>
                Record confirmed refund
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
