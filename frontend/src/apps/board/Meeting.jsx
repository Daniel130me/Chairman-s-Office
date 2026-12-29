import { useEffect, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import { ChevronLeft, Send, Volume2, VolumeX, Check } from 'lucide-react';
import { api, shortTime } from '../../api.js';
import { useRealtimeMeetingMic } from '../../useRealtimeMeetingMic.js';
import { useMeetingMic } from '../../useMeetingMic.js';
import { mayAutoDebate } from '../../meeting-overlap.mjs';
import { useExecutiveVoice } from '../../useExecutiveVoice.js';
import { Avatar } from '../../ui/Avatar.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
export function Meeting({ m, state, onBack, onChange, notify }) {
  const { ask, confirm } = useSheet();
  const [text, setText] = useState(''),
    [turns, setTurns] = useState([]),
    [busy, setBusy] = useState(false),
    [ended, setEnded] = useState(m.status === 'concluded'),
    [voiceEnabled, setVoiceEnabled] = useState(true),
    [autoDebate, setAutoDebate] = useState(false),
    [overlapEnabled, setOverlapEnabled] = useState(false),
    [roundProgress, setRoundProgress] = useState({ saved: 0, expected: 0 });
  const chatEndRef = useRef(),
    active = useRef(true),
    recognizer = useRef(null),
    speakingLock = useRef(false),
    roundRef = useRef(null),
    pollToken = useRef(0),
    retryRef = useRef(null);
  const [listening, setListening] = useState(false);
  const members = state.contacts.filter(c => m.attendees.includes(c.id));
  const [directed, setDirected] = useState(''),
    [currentRound, setCurrentRound] = useState(null),
    [retryText, setRetryText] = useState(''),
    [recoverable, setRecoverable] = useState(null),
    [debateSource, setDebateSource] = useState(null);
  const [streamingAvailable, setStreamingAvailable] = useState(false),
    [progressiveAudio, setProgressiveAudio] = useState(false);
  const micInterruption = useRef(null),
    latencyRound = useRef(null),
    holdAuto = useRef(false);
  const onMicStart = () => {
    voice.skip();
    micInterruption.current = takeFloor();
  };
  const onMicText = async message => {
    await micInterruption.current;
    micInterruption.current = null;
    if (!active.current || ended) return;
    if (speakingLock.current) {
      setText(message);
      notify('Your remark is retained. Tap Speak to submit it when the current request finishes.');
      return;
    }
    await speak(message, true);
  };
  function recordAudioLatency(turn) {
    const sample = latencyRound.current;
    if (sample && sample.roundId === turn.round_id && !sample.recorded) {
      sample.recorded = true;
      console.info(
        '[meeting] first reply audio after submission (ms)',
        Math.round(performance.now() - sample.startedAt),
      ); /* Diagnostic only: timing never appears on the player's screen. */
    }
  }
  const mic = useMeetingMic({
    meetingId: m.id,
    onStartSpeaking: onMicStart,
    onTranscript: onMicText,
    onError: notify,
  });
  const streamMic = useRealtimeMeetingMic({
    meetingId: m.id,
    onStartSpeaking: onMicStart,
    onTranscript: onMicText,
    onError: notify,
  });
  const micActive = mic.active || streamMic.active,
    micCapturing = mic.capturing || streamMic.capturing;
  useEffect(() => {
    let live = true;
    api('/meeting-voice/config')
      .then(r => {
        if (live) {
          setStreamingAvailable(r.streaming === true);
          setProgressiveAudio(r.progressiveAudio === true);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [m.id]);
  const voice = useExecutiveVoice({
    turns,
    members,
    enabled: voiceEnabled,
    paused: micCapturing || listening,
    notify,
    onPlayback: recordAudioLatency,
    progressiveAudio,
    overlapEnabled,
  });
  const [motionTitle, setMotionTitle] = useState(''),
    [motionText, setMotionText] = useState(''),
    [motionKey, setMotionKey] = useState(() => crypto.randomUUID()),
    [motionBusy, setMotionBusy] = useState(false);
  async function createMotion(e) {
    e.preventDefault();
    setMotionBusy(true);
    try {
      await api('/meetings/' + m.id + '/motions', {
        method: 'POST',
        body: { title: motionTitle, proposal: motionText, operationKey: motionKey },
      });
      setMotionTitle('');
      setMotionText('');
      setMotionKey(crypto.randomUUID());
      await onChange();
      notify('Advisory vote opened. Executives will vote independently.');
    } catch (e) {
      notify(e.message);
    } finally {
      setMotionBusy(false);
    }
  }
  async function decideMotion(motion, decision) {
    const reason = await askText(ask, {
      title: 'Final board decision',
      label: 'Reason for the decision',
      type: 'textarea',
      confirmLabel: 'Record decision',
    });
    if (!reason?.trim()) return;
    setMotionBusy(true);
    try {
      await api('/board-motions/' + motion.id + '/decide', { method: 'POST', body: { decision, reason } });
      await onChange();
      notify('Board resolution recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setMotionBusy(false);
    }
  }
  function dictate(sendImmediately = false) {
    if (listening) {
      recognizer.current?.stop();
      return;
    }
    if (mic.active) mic.stop();
    if (streamMic.active) streamMic.stop();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      notify('Speech input unavailable. Use text to address the board.');
      return;
    }
    voice.skip();
    const recognition = new Recognition();
    recognizer.current = recognition;
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onresult = e => {
      const message = Array.from(e.results)
        .map(r => r[0].transcript)
        .join(' ')
        .trim();
      if (sendImmediately && message) void speak(message, true);
      else setText(old => (old + ' ' + message).trim());
    };
    recognition.onerror = () => notify('Microphone input unavailable.');
    recognition.onend = () => {
      setListening(false);
      recognizer.current = null;
    };
    try {
      recognition.start();
      setListening(true);
    } catch (e) {
      notify(e.message);
    }
  }
  function rememberRound(id) {
    roundRef.current = id;
    setCurrentRound(id);
  }
  async function pollRound(roundId) {
    const token = ++pollToken.current;
    rememberRound(roundId);
    setRecoverable(null);
    setDebateSource(null);
    setBusy(true);
    try {
      for (let i = 0; i < 240; i++) {
        if (i) await new Promise(resolve => setTimeout(resolve, 1000));
        if (!active.current || pollToken.current !== token) return;
        const [turnResult, roundResult] = await Promise.all([
          api('/meetings/' + m.id + '/turns'),
          api('/meetings/' + m.id + '/rounds/' + roundId),
        ]);
        if (!active.current || pollToken.current !== token) return;
        const round = roundResult.round;
        setTurns(turnResult.turns);
        setRoundProgress({ saved: round.responses_saved, expected: round.expected_responses });
        if (['completed', 'partial', 'failed', 'interrupted'].includes(round.status)) {
          if (round.status === 'interrupted') voice.suppressRound(roundId);
          rememberRound(null);
          setBusy(false);
          setDebateSource(round.status === 'completed' && round.debate_depth < 2 ? round.id : null);
          setRecoverable(
            ['failed', 'partial'].includes(round.status) && round.worker_attempts < 3 ? round : null,
          );
          await onChange();
          if (round.status === 'partial')
            notify('Some executive responses were unavailable; the recorded discussion is preserved.');
          if (round.status === 'failed') notify(round.error || 'The boardroom workflow could not complete.');
          return;
        }
      }
      if (active.current && pollToken.current === token)
        notify('Discussion is still running. Refresh or take the floor to continue.');
    } catch (e) {
      if (active.current && pollToken.current === token) {
        setBusy(false);
        notify('Discussion connection interrupted. Refresh the meeting to reconnect.');
      }
    }
  }
  async function refreshDiscussion() {
    const token = ++pollToken.current;
    const [turnResult, roundResult] = await Promise.all([
      api('/meetings/' + m.id + '/turns'),
      api('/meetings/' + m.id + '/rounds'),
    ]);
    if (!active.current || pollToken.current !== token) return;
    voice.markHistory(turnResult.turns);
    setTurns(turnResult.turns);
    const current = roundResult.rounds.find(r => ['pending', 'running'].includes(r.status));
    if (current) {
      setRoundProgress({ saved: current.responses_saved, expected: current.expected_responses });
      void pollRound(current.id);
    } else {
      rememberRound(null);
      setBusy(false);
      const latest = roundResult.rounds[0];
      setDebateSource(latest?.status === 'completed' && latest.debate_depth < 2 ? latest.id : null);
      setRecoverable(
        latest && ['failed', 'partial'].includes(latest.status) && latest.worker_attempts < 3 ? latest : null,
      );
    }
  }
  useEffect(() => {
    active.current = true;
    void refreshDiscussion().catch(e => notify(e.message));
    return () => {
      active.current = false;
      pollToken.current++;
      recognizer.current?.abort();
    };
  }, [m.id]);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length]);
  async function continueDebate() {
    if (!debateSource || speakingLock.current || ended || busy) return;
    speakingLock.current = true;
    try {
      const result = await api('/meetings/' + m.id + '/continue-debate', {
        method: 'POST',
        body: { sourceRoundId: debateSource },
      });
      setDebateSource(null);
      void pollRound(result.roundId);
    } catch (e) {
      notify(e.message);
      void refreshDiscussion().catch(() => {});
    } finally {
      speakingLock.current = false;
    }
  }
  useEffect(() => {
    if (!autoDebate || !debateSource) return;
    const timer = setTimeout(() => {
      if (
        mayAutoDebate({
          enabled: autoDebate,
          source: debateSource,
          participants: members.length,
          busy: busy || speakingLock.current || !!roundRef.current,
          voiceBusy: voice.hasPending(),
          micBusy: micCapturing || listening,
          hasDraft: !!text.trim(),
          hidden: document.hidden,
          ended,
          held: holdAuto.current,
        })
      )
        void continueDebate();
    }, 850);
    return () => clearTimeout(timer);
  }, [
    autoDebate,
    debateSource,
    busy,
    voice.speaker,
    voice.mode,
    voice.overlapSpeaker,
    micCapturing,
    listening,
    text,
    ended,
  ]);
  async function retryDiscussion() {
    if (!recoverable || speakingLock.current || ended) return;
    speakingLock.current = true;
    voice.skip();
    try {
      const result = await api('/meetings/' + m.id + '/retry', {
        method: 'POST',
        body: { roundId: recoverable.id },
      });
      void pollRound(result.roundId);
    } catch (e) {
      notify(e.message);
      void refreshDiscussion().catch(() => {});
    } finally {
      speakingLock.current = false;
    }
  }
  async function takeFloor() {
    holdAuto.current = true;
    setAutoDebate(false);
    if (speakingLock.current || ended) return;
    const id = roundRef.current;
    voice.suppressRound(id);
    if (!id) return;
    speakingLock.current = true;
    pollToken.current++;
    try {
      await api('/meetings/' + m.id + '/interrupt', { method: 'POST', body: { roundId: id } });
      await refreshDiscussion();
    } catch (e) {
      notify(e.message);
      void refreshDiscussion().catch(() => {});
    } finally {
      speakingLock.current = false;
    }
  }
  async function speak(message, interrupt = false) {
    if (ended || speakingLock.current) return;
    const value = (typeof message === 'string' ? message : text).trim();
    if (!value) {
      notify('Speak or type a message first.');
      return;
    }
    holdAuto.current = false;
    speakingLock.current = true;
    const prev = retryRef.current,
      contactId = directed || null;
    const payload =
      prev && prev.message === value && prev.contactId === contactId
        ? prev
        : {
            message: value,
            contactId,
            requestId: crypto.randomUUID(),
            interrupt: !!interrupt || !!roundRef.current,
          };
    retryRef.current = payload;
    setRetryText(value);
    voice.suppressRound(roundRef.current);
    pollToken.current++;
    setBusy(true);
    const startedAt = performance.now();
    latencyRound.current = null;
    try {
      const result = await api('/meetings/' + m.id + '/speak', { method: 'POST', body: payload });
      retryRef.current = null;
      setRetryText('');
      setText('');
      latencyRound.current = { roundId: result.roundId, startedAt, recorded: false };
      setRoundProgress({ saved: 0, expected: result.expectedResponses || members.length });
      void pollRound(result.roundId);
    } catch (e) {
      setText(value);
      setBusy(false);
      notify(e.message);
      void refreshDiscussion().catch(() => {});
    } finally {
      speakingLock.current = false;
    }
  }

  async function end() {
    setBusy(true);
    voice.skip();
    mic.stop();
    streamMic.stop();
    recognizer.current?.abort();
    try {
      await api(`/meetings/${m.id}/end`, { method: 'POST', body: {} });
      setEnded(true);
      await onChange();
      notify('Meeting concluded and minutes filed.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  function toggleVoice() {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (!next) window.speechSynthesis.cancel();
      else {
        const warmup = new SpeechSynthesisUtterance('');
        warmup.volume = 0;
        window.speechSynthesis.speak(warmup);
      }
    }
  }
  return (
    <div className="meeting-app">
      <div className="meeting-top">
        <button className="icon-circle" onClick={onBack} aria-label="Back">
          <ChevronLeft />
        </button>
        <div>
          <b>{m.title}</b>
          <small>{ended ? 'Meeting concluded' : 'In session'}</small>
        </div>
        <button
          className="icon-circle"
          onClick={toggleVoice}
          title={voiceEnabled ? 'Turn executive voice playback off' : 'Turn executive voice playback on'}
          aria-label={voiceEnabled ? 'Turn executive voice playback off' : 'Turn executive voice playback on'}
          aria-pressed={voiceEnabled}
        >
          {voiceEnabled ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className="participant-strip">
        {members.map(c => (
          <div
            key={c.id}
            className={voice.speaker === c.id || voice.overlapSpeaker === c.id ? 'speaking-participant' : ''}
            role="button"
            tabIndex={0}
            title={'Address ' + c.name}
            onClick={() => setDirected(c.id)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') setDirected(c.id);
            }}
          >
            <Avatar name={c.name} size={54} />
            <small>
              {c.name.split(' ')[0]}
              {voice.overlapSpeaker === c.id
                ? ' · Interjecting'
                : voice.speaker === c.id
                  ? ' · Speaking'
                  : ''}
            </small>
          </div>
        ))}
      </div>
      <div className="meeting-chat">
        <div className="meeting-note">
          PRIVATE & CONFIDENTIAL · {members.length} PARTICIPANTS ·{' '}
          {voiceEnabled ? 'VOICE PLAYBACK ON' : 'VOICE PLAYBACK OFF'}
          {(voice.speaker || currentRound) && <button onClick={takeFloor}>Take the floor</button>}
        </div>
        {turns.map(t => (
          <div className="speaker-turn" key={t.id}>
            <Avatar name={t.speaker} size={35} />
            <div>
              <strong>{t.speaker}</strong>
              <RichText text={t.message} />
              <small>{shortTime(t.created_at)}</small>
              {t.delivery_style === 'interjection' && <small> · Brief interjection</small>}
              {t.contact_id && voiceEnabled && (
                <button type="button" onClick={() => voice.replay(t)}>
                  Replay voice
                </button>
              )}
            </div>
          </div>
        ))}
        {currentRound && (
          <div className="meeting-note">
            The executives are discussing your remarks. {roundProgress.saved} of {roundProgress.expected}{' '}
            responses recorded…
          </div>
        )}
        <div className="content-section">
          <h3>Board resolutions</h3>
          {(state.boardMotions || [])
            .filter(x => x.meeting_id === m.id)
            .map(x => (
              <div className="detail-section" key={x.id}>
                <b>
                  {x.title} · {x.status}
                </b>
                <RichText text={x.proposal} />
                {(state.boardVotes || [])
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
                  <>
                    {x.status !== 'no-quorum' && (
                      <button disabled={motionBusy} onClick={() => decideMotion(x, 'adopted')}>
                        Adopt resolution
                      </button>
                    )}
                    <button disabled={motionBusy} onClick={() => decideMotion(x, 'rejected')}>
                      Reject resolution
                    </button>
                  </>
                )}
              </div>
            ))}
          {!ended && (
            <Collapsible title="Propose a resolution" description="Ask the board for an advisory vote">
              <form className="form-card" aria-busy={motionBusy} onSubmit={createMotion}>
                <label>
                  Motion title
                  <input required value={motionTitle} onChange={e => setMotionTitle(e.target.value)} />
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
          <button disabled={motionBusy} onClick={() => onChange()}>
            Refresh votes
          </button>
        </div>
        <div ref={chatEndRef} />
      </div>
      {!ended ? (
        <div className="meeting-compose">
          {debateSource && members.length > 1 && !busy && !voice.speaker && (
            <div className="meeting-note">
              <button type="button" onClick={continueDebate}>
                Let the executives debate further
              </button>
            </div>
          )}
          {recoverable && (
            <div className="meeting-note">
              Some replies were unavailable. Saved statements remain intact.{' '}
              <button type="button" onClick={retryDiscussion}>
                Resume missing responses
              </button>
            </div>
          )}
          <label className="meeting-address">
            To
            <select value={directed} onChange={e => setDirected(e.target.value)}>
              <option value="">Entire board</option>
              {members.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          {micActive ? (
            <div className="meeting-note" role="status">
              {streamMic.active ? 'Streaming microphone: ' + streamMic.phase : 'Microphone: ' + mic.phase} ·{' '}
              <button
                type="button"
                onClick={() => {
                  mic.stop();
                  streamMic.stop();
                }}
              >
                Turn mic off
              </button>
              {streamMic.caption && <p aria-live="polite">Live caption: {streamMic.caption}</p>}
            </div>
          ) : null}
          <textarea
            aria-label="Address the board"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Address the board or ask a question…"
            rows={2}
          />
          <div className="meeting-actions">
            <button className="text-danger" onClick={end} disabled={!!currentRound || busy}>
              Conclude
            </button>
            <button type="button" disabled={micActive} onClick={() => dictate(false)}>
              {listening ? 'Stop mic' : 'Dictate'}
            </button>
            <button type="button" disabled={micActive} onClick={() => dictate(true)}>
              {listening ? 'Stop mic' : 'Speak by voice'}
            </button>
            <button
              className="primary-mini"
              onClick={() => speak(undefined, !!currentRound)}
              disabled={micCapturing}
            >
              <Send size={18} /> {currentRound ? 'Interrupt & speak' : 'Speak'}
            </button>
            <button type="button" onClick={() => refreshDiscussion().catch(e => notify(e.message))}>
              Refresh
            </button>
          </div>
          {retryText && <small>Unconfirmed submission retained in the text box for retry.</small>}
          {/* Settings for how the meeting runs stay one tap away so the chat keeps its room. */}
          <details className="meeting-options">
            <summary>Meeting options</summary>
            <div className="meeting-option-list">
              <label>
                <input
                  type="checkbox"
                  checked={autoDebate}
                  onChange={e => {
                    holdAuto.current = false;
                    setAutoDebate(e.target.checked);
                  }}
                />{' '}
                Let them keep debating
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={overlapEnabled}
                  onChange={e => setOverlapEnabled(e.target.checked)}
                />{' '}
                Let executives cut in briefly
              </label>
            </div>
            {!micActive && (
              <div className="card-actions">
                <button
                  type="button"
                  disabled={!mic.supported || listening}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Turn on the hands-free mic?',
                        message:
                          'The board will hear you without you pressing a button. What you say is written into the meeting minutes. Headphones help avoid echo. The microphone turns off when you leave the boardroom.',
                        confirmLabel: 'Turn on',
                      })
                    )
                      void mic.start();
                  }}
                >
                  Enable hands-free mic
                </button>
                {streamingAvailable && (
                  <button
                    type="button"
                    disabled={!streamMic.supported || listening}
                    onClick={async () => {
                      if (
                        await confirm({
                          title: 'Turn on the streaming mic?',
                          message:
                            'Your microphone stays open and the board follows you word by word, including background sound while it is on. Only what you finish saying goes into the minutes. Headphones help avoid echo. The microphone turns off when you leave the boardroom or put the phone away.',
                          confirmLabel: 'Turn on',
                        })
                      )
                        void streamMic.start();
                    }}
                  >
                    Enable streaming mic
                  </button>
                )}
              </div>
            )}
          </details>
        </div>
      ) : (
        <div className="meeting-concluded">
          <Check size={18} /> Minutes filed in Documents
        </div>
      )}
    </div>
  );
}
