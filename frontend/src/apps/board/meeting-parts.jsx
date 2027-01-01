import { useEffect, useRef } from 'react';
import { Mic, MicOff, Send, X } from 'lucide-react';
import RichText from '../../RichText.jsx';
import { shortTime } from '../../api.js';
import { Avatar } from '../../ui/Avatar.jsx';
import { Collapsible } from '../../ui/Collapsible.jsx';

/**
 * Pieces of the boardroom meeting screen, laid out like a video meeting on a phone:
 * a grid of participant tiles, captions, a round control bar and bottom sheets for
 * chat, people, votes and options. Meeting.jsx keeps the state and the server calls.
 */

/** Columns for the tile grid: one person alone, two columns up to six, then three. */
export function tileColumns(count) {
  if (count <= 1) return 1;
  if (count <= 6) return 2;
  return 3;
}

/**
 * One tile per executive plus the Chairman's own. The tile of whoever is speaking is
 * outlined and its avatar pulses; tapping an executive's tile addresses them directly.
 */
export function MeetingTiles({ members, speaker, overlapSpeaker, directed, onAddress, you }) {
  // With two or more executives the Chairman's own tile floats small in a corner, as a
  // self view does, so the people he is meeting get the room.
  const floating = members.length >= 2;
  const count = members.length + (floating ? 0 : 1);
  const cols = tileColumns(count);
  return (
    <div className="meet-tiles" style={{ '--meet-cols': cols, '--meet-rows': Math.ceil(count / cols) }}>
      {members.map(c => {
        const talking = speaker === c.id || overlapSpeaker === c.id;
        return (
          <button
            type="button"
            key={c.id}
            className={'meet-tile' + (talking ? ' talking' : '') + (directed === c.id ? ' addressed' : '')}
            onClick={() => onAddress(directed === c.id ? '' : c.id)}
            aria-pressed={directed === c.id}
            aria-label={c.name + (talking ? ', speaking' : '') + (directed === c.id ? ', you are speaking to them' : '')}
          >
            <span className="meet-tile-avatar">
              <Avatar name={c.name} size={TILE_AVATAR} />
            </span>
            <span className="meet-tile-name">
              {talking && <i className="meet-bars" aria-hidden="true"><b /><b /><b /></i>}
              <span className="ellipsis">{c.name}</span>
            </span>
            {directed === c.id && <span className="meet-tile-tag">Speaking to</span>}
          </button>
        );
      })}
      <div className={'meet-tile you' + (floating ? ' floating' : '') + (you.micOn ? ' talking' : '')} aria-label={you.micOn ? 'You, microphone on' : 'You, microphone off'}>
        <span className="meet-tile-avatar">
          <Avatar name={you.name} size={floating ? SELF_AVATAR : TILE_AVATAR} />
        </span>
        <span className="meet-tile-name">
          {you.micOn ? <Mic size={14} aria-hidden="true" /> : <MicOff size={14} aria-hidden="true" />}
          <span className="ellipsis">You</span>
        </span>
      </div>
    </div>
  );
}
/** Avatar size on a tile, in pixels. */
const TILE_AVATAR = 72;
/** Avatar size on the small floating self view. */
const SELF_AVATAR = 40;

/** A bottom sheet inside the meeting screen, above its control bar. */
export function MeetingSheet({ title, onClose, children, tall = false }) {
  const panel = useRef(null);
  useEffect(() => {
    panel.current?.focus();
    const onKey = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="meet-scrim" onClick={e => e.target === e.currentTarget && onClose()}>
      <section className={'meet-sheet' + (tall ? ' tall' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <header className="meet-sheet-head">
          <h3>{title}</h3>
          <button type="button" className="icon-circle" onClick={onClose} aria-label={'Close ' + title.toLowerCase()}>
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

/** The meeting's chat: every remark in order, and a box to address the board by text. */
export function ChatPanel({ turns, members, directed, setDirected, text, setText, onSend, onDictate, listening, busy, ended, currentRound, retryText }) {
  const end = useRef(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [turns.length]);
  return (
    <>
      <div className="meet-chat">
        {!turns.length && <p className="muted meet-empty">No one has spoken yet.</p>}
        {turns.map(t => (
          <article className={'meet-msg' + (t.contact_id ? '' : ' mine')} key={t.id}>
            <header>
              <b>{t.contact_id ? t.speaker : 'You'}</b>
              <time dateTime={t.created_at}>{shortTime(t.created_at)}</time>
            </header>
            <RichText text={t.message} />
            {t.delivery_style === 'interjection' && <small>Brief interjection</small>}
          </article>
        ))}
        <div ref={end} />
      </div>
      {!ended && (
        <form
          className="meet-compose"
          onSubmit={e => {
            e.preventDefault();
            onSend();
          }}
        >
          {/* Who hears it: the whole board, or one person, as chips. */}
          <div className="meet-to" role="radiogroup" aria-label="Speaking to">
            {[{ id: '', name: 'Everyone' }, ...members].map(p => (
              <button
                type="button"
                role="radio"
                aria-checked={directed === p.id}
                key={p.id || 'all'}
                className={directed === p.id ? 'selected' : ''}
                onClick={() => setDirected(p.id)}
              >
                {p.id ? p.name.split(' ')[0] : p.name}
              </button>
            ))}
          </div>
          <div className="meet-compose-row">
            <button type="button" className={'meet-dictate' + (listening ? ' on' : '')} onClick={onDictate} aria-label={listening ? 'Stop dictating' : 'Dictate into the message'}>
              {listening ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <textarea
              aria-label="Message to the board"
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder={'Message ' + (members.find(p => p.id === directed)?.name.split(' ')[0] || 'everyone')}
              rows={1}
            />
            <button type="submit" className="meet-send" disabled={!text.trim() || busy} aria-label={currentRound ? 'Cut in and send' : 'Send message'}>
              <Send size={18} />
            </button>
          </div>
          {retryText && <small className="muted">That message did not go through; it is back in the box to send again.</small>}
        </form>
      )}
    </>
  );
}

/** Advisory votes the Chairman put to the board in this meeting, and his final decision. */
export function ResolutionsPanel({ motions, votes, ended, motionBusy, motionTitle, setMotionTitle, motionText, setMotionText, onCreate, onDecide, onRefresh }) {
  return (
    <div className="meet-sheet-body">
      {!motions.length && <p className="muted">No votes in this meeting yet.</p>}
      {motions.map(x => (
        <div className="detail-section" key={x.id}>
          <b>
            {x.title} · {String(x.status).replace(/-/g, ' ')}
          </b>
          <RichText text={x.proposal} />
          {votes
            .filter(v => v.motion_id === x.id)
            .map(v => (
              <div key={v.id}>
                <p>
                  {v.name}: {v.vote || 'Awaiting vote'}
                </p>
                {v.rationale && <RichText text={v.rationale} />}
              </div>
            ))}
          {x.chairman_reason && <p>Decision: {x.chairman_reason}</p>}
          {['recommended', 'not-recommended', 'no-quorum'].includes(x.status) && (
            <div className="card-actions">
              {x.status !== 'no-quorum' && (
                <button type="button" disabled={motionBusy} onClick={() => onDecide(x, 'adopted')}>
                  Adopt resolution
                </button>
              )}
              <button type="button" disabled={motionBusy} onClick={() => onDecide(x, 'rejected')}>
                Reject resolution
              </button>
            </div>
          )}
        </div>
      ))}
      {!ended && (
        <Collapsible title="Propose a resolution" description="Ask the board for an advisory vote">
          <form className="form-card" aria-busy={motionBusy} onSubmit={onCreate}>
            <label>
              Motion title
              <input type="text" name="motion-title" autoComplete="off" required value={motionTitle} onChange={e => setMotionTitle(e.target.value)} />
            </label>
            <label>
              Proposed resolution
              <textarea required value={motionText} onChange={e => setMotionText(e.target.value)} />
            </label>
            <button type="submit" className="primary-btn" disabled={motionBusy}>
              Open advisory vote
            </button>
          </form>
        </Collapsible>
      )}
      <button type="button" className="link-btn" disabled={motionBusy} onClick={onRefresh}>
        Refresh votes
      </button>
    </div>
  );
}
