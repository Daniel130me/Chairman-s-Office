import { memo, useEffect, useMemo, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import { Phone, ChevronLeft, Send, Mic, MicOff, CheckCheck, Trash2 } from 'lucide-react';
import { api, shortTime, withDayChips } from '../../api.js';
import { Avatar } from '../../ui/Avatar.jsx';
import { useSheet } from '../../ui/sheet/useSheet.js';
export function Conversation({ state, contact, onBack, onCall, onSent, notify }) {
  const { confirm } = useSheet();
  // draftText: a starting line handed over by the screen that opened the chat (e.g. a document's Ask).
  const [text, setText] = useState(contact.draftText || ''),
    [busy, setBusy] = useState(false),
    [sourceCallId, setSourceCallId] = useState(contact.missedCallId || null);
  const [recording, setRecording] = useState(false),
    [draft, setDraft] = useState(null),
    [draftUrl, setDraftUrl] = useState(null);
  const end = useRef(),
    recorder = useRef(null),
    stream = useRef(null),
    timer = useRef(null),
    disposed = useRef(false),
    starting = useRef(false);
  // Recomputed only when the messages or the contact change, not on every keystroke,
  // so the memoised history below is not redrawn while the Chairman types.
  const messages = useMemo(
    () =>
      state.messages
        .filter(m => m.contact_id === contact.id && m.channel !== 'email')
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
    [state.messages, contact.id]
  );
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy]);
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      clearTimeout(timer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach(t => t.stop());
    };
  }, []);
  useEffect(() => {
    if (!draft) {
      setDraftUrl(null);
      return;
    }
    const url = URL.createObjectURL(draft.blob);
    setDraftUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft]);
  async function send(e) {
    e.preventDefault();
    if (!text.trim() || recording || busy) return;
    const msg = text;
    setText('');
    setBusy(true);
    try {
      const result = await api('/messages/' + contact.id, {
        method: 'POST',
        body: { body: msg, sourceCallId },
      });
      setSourceCallId(null);
      await onSent();
    } catch (e) {
      setText(msg);
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function beginRecording() {
    if (recording || busy || draft || starting.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('Voice recording is not supported by this browser.');
      return;
    }
    if (
      !(await confirm({
        title: 'Record a voice message?',
        message:
          'When you send it, the audio will be stored privately and processed by our speech-to-text provider. You can review or discard the recording before sending.',
        confirmLabel: 'Record',
      }))
    )
      return;
    starting.current = true;
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed.current) {
        mic.getTracks().forEach(t => t.stop());
        return;
      }
      stream.current = mic;
      const preferred = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type =>
        MediaRecorder.isTypeSupported(type),
      );
      const rec = new MediaRecorder(
        mic,
        preferred ? { mimeType: preferred, audioBitsPerSecond: 64000 } : { audioBitsPerSecond: 64000 },
      );
      recorder.current = rec;
      const chunks = [];
      let total = 0;
      rec.ondataavailable = e => {
        if (e.data.size) {
          chunks.push(e.data);
          total += e.data.size;
          if (total > 2097152 && rec.state === 'recording') rec.stop();
        }
      };
      rec.onstop = () => {
        clearTimeout(timer.current);
        mic.getTracks().forEach(t => t.stop());
        if (disposed.current) return;
        setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || chunks[0]?.type || '' });
        if (blob.size && blob.size <= 2097152) setDraft({ blob, key: crypto.randomUUID() });
        else notify('Recording is empty or too large. Try again.');
      };
      rec.onerror = () => {
        mic.getTracks().forEach(t => t.stop());
        setRecording(false);
        notify('Recording failed.');
      };
      rec.start(500);
      setRecording(true);
      timer.current = setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 60000);
    } catch (e) {
      stream.current?.getTracks().forEach(t => t.stop());
      setRecording(false);
      notify('Microphone unavailable: ' + e.message);
    } finally {
      starting.current = false;
    }
  }
  async function sendRecording() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const headers = {
        'Content-Type': draft.blob.type,
        'X-CO-Request': '1',
        'X-Message-Key': draft.key,
        'X-Transcription-Consent': '1',
      };
      if (sourceCallId) headers['X-Source-Call-Id'] = sourceCallId;
      const r = await fetch('/api/voice-notes/' + contact.id, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: draft.blob,
      });
      const result = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(result.error || 'Recording could not be sent.');
      setDraft(null);
      setSourceCallId(null);
      await onSent();
      notify('Recording saved. Transcription and reply are queued.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="chat-app">
      <div className="conversation-head">
        <button className="icon-circle" onClick={onBack} aria-label="Back">
          <ChevronLeft />
        </button>
        <Avatar name={contact.name} size={38} />
        <div>
          <b>{contact.name}</b>
          <small>{contact.title}</small>
        </div>
        <button className="icon-circle" onClick={() => onCall(contact)} aria-label={'Call ' + contact.name}>
          <Phone />
        </button>
      </div>
      <div className="chat-history">
        {sourceCallId && <div className="chat-date">No answer. Leave a text or a voicemail</div>}
        <MessageList messages={messages} />
        {busy && (
          <div className="typing">
            <i />
            <i />
            <i />
          </div>
        )}
        <div ref={end} />
      </div>
      {draft && (
        <div className="voice-draft">
          <audio controls src={draftUrl || undefined} />
          <button onClick={() => setDraft(null)} disabled={busy} aria-label="Discard recording">
            <Trash2 size={18} />
          </button>
          <button disabled={busy} onClick={sendRecording}>
            Send recording
          </button>
        </div>
      )}
      <form className="chat-compose" onSubmit={send}>
        <input
          aria-label="Message"
          placeholder="Message"
          value={text}
          onChange={e => setText(e.target.value)}
        />
        <button
          type="button"
          className={recording ? 'recording' : ''}
          aria-label={recording ? 'Stop recording' : 'Record voice message'}
          disabled={busy || !!draft}
          onClick={() => (recording ? recorder.current?.stop() : beginRecording())}
        >
          {recording ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <button type="submit" aria-label="Send message" disabled={!text.trim() || busy || recording}>
          <Send size={20} />
        </button>
      </form>
      {recording && (
        <p className="voice-recording-label">Recording… tap microphone to stop (60 seconds maximum)</p>
      )}
    </div>
  );
}

/**
 * The conversation history. Memoised so typing in the message box (which changes
 * the parent's state on every key) does not redraw a long history each keystroke.
 */
const MessageList = memo(function MessageList({ messages }) {
  return (
    <>
      {withDayChips(messages, m => m.created_at, m => (
        <div
          key={m.id}
          id={'message-' + m.id}
          className={'bubble ' + (m.direction === 'outgoing' ? 'out' : 'in')}
        >
          <RichText text={m.body} />
          {m.audio_available && (
            <audio
              className="voice-playback"
              controls
              preload="none"
              src={'/api/voice-notes/' + m.id + '/audio'}
            />
          )}
          <small>
            {m.channel === 'voicemail'
              ? 'Voicemail · '
              : m.channel === 'voice-note'
                ? 'Voice note · '
                : m.channel === 'missed-call'
                  ? 'Missed call · '
                  : ''}
            {shortTime(m.created_at)} {m.direction === 'outgoing' && <CheckCheck size={12} />}
          </small>
        </div>
      )).map(e => (e.chip ? <div className="chat-date" key={e.key}>{e.chip}</div> : e.node))}
    </>
  );
});
