import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Volume2, VolumeX, Check, Mic, MicOff, MessageSquare, Hand, EllipsisVertical, PhoneOff, Users, Captions, Gavel, RefreshCw } from 'lucide-react';
import { api } from '../../api.js';
import { useRealtimeMeetingMic } from '../../useRealtimeMeetingMic.js';
import { useMeetingMic } from '../../useMeetingMic.js';
import { mayAutoDebate } from '../../meeting-overlap.mjs';
import { useExecutiveVoice } from '../../useExecutiveVoice.js';
import { Avatar } from '../../ui/Avatar.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { MeetingTiles, MeetingSheet, ChatPanel, ResolutionsPanel } from './meeting-parts.jsx';

/** How long the last remark stays as a caption once its voice has finished, in ms. */
const CAPTION_LINGER_MS = 6000;
export function Meeting({ m, state, onBack, onChange, notify }) {
  const { ask, confirm } = useSheet();
  const [text, setText] = useState(''),
    [turns, setTurns] = useState([]),
    [busy, setBusy] = useState(false),
    [ended, setEnded] = useState(m.status === 'concluded'),
    [voiceEnabled, setVoiceEnabled] = useState(true),
    [autoDebate, setAutoDebate] = useState(false),
    [overlapEnabled, setOverlapEnabled] = useState(false),
    [roundProgress, setRoundProgress] = useState({ saved: 0, expected: 0 }),
    // Which sheet is open over the meeting: 'chat', 'people', 'votes', 'more' or none.
    [panel, setPanel] = useState(null),
    [captionsOn, setCaptionsOn] = useState(true),
    [seenTurns, setSeenTurns] = useState(0),
    [lingerTurn, setLingerTurn] = useState(null);
  const firstLoad = useRef(true),
    joinedTurns = useRef(Infinity),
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
    [debateSource, setDebateSource] = useState(null),
    // True while the minutes are being written after End; that takes a few seconds.
    [ending, setEnding] = useState(false);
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
    // What was said before he joined is not new to him: only later remarks count as unread.
    if (firstLoad.current) {
      firstLoad.current = false;
      joinedTurns.current = turnResult.turns.length;
      setSeenTurns(turnResult.turns.length);
    }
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
  // While the chat is open everything in it counts as read; closed, new remarks show a count.
  useEffect(() => {
    if (panel === 'chat') setSeenTurns(turns.length);
  }, [panel, turns.length]);
  // The newest remark stays on screen as a caption for a few seconds after it arrives.
  // Only remarks made after he joined are captioned; his own clear the caption at once.
  useEffect(() => {
    const latest = turns[turns.length - 1];
    if (!latest || turns.length <= joinedTurns.current || !latest.contact_id) {
      setLingerTurn(null);
      return;
    }
    setLingerTurn(latest);
    const timer = setTimeout(() => setLingerTurn(null), CAPTION_LINGER_MS);
    return () => clearTimeout(timer);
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
    setEnding(true);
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
      setEnding(false);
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
  const talkingId = voice.overlapSpeaker || voice.speaker;
  // Caption: what the person speaking now is saying, else the last remark for a moment.
  const speakingTurn = talkingId ? [...turns].reverse().find(t => t.contact_id === talkingId) : null;
  // While replies are still coming and no one is speaking, say so rather than replay an old line.
  const captionTurn = speakingTurn || (currentRound ? null : lingerTurn);
  const unread = Math.max(0, turns.length - seenTurns);
  const micOn = micActive || listening;
  const motions = (state.boardMotions || []).filter(x => x.meeting_id === m.id);
  const directedName = members.find(c => c.id === directed)?.name;
  // The mic button speaks one remark by voice; if an always-on mic is running, it turns it off.
  function toggleMic() {
    if (micActive) {
      mic.stop();
      streamMic.stop();
      return;
    }
    dictate(true);
  }
  async function hangUp() {
    if (busy || currentRound) {
      notify('Wait for the current replies to finish, or take the floor first.');
      return;
    }
    const ok = await confirm({
      title: 'End the meeting?',
      message: 'The minutes are filed in Documents for everyone who attended.',
      confirmLabel: 'End meeting',
      cancelLabel: 'Stay',
      danger: true,
    });
    if (ok) await end();
  }
  async function askAlwaysOnMic(kind) {
    const streaming = kind === 'streaming';
    const ok = await confirm({
      title: streaming ? 'Turn on the streaming mic?' : 'Turn on the hands-free mic?',
      message: streaming
        ? 'Your microphone stays open and the board follows you word by word, including background sound while it is on. Only what you finish saying goes into the minutes. Headphones help avoid echo. The microphone turns off when you leave the boardroom or put the phone away.'
        : 'The board will hear you without you pressing a button. What you say is written into the meeting minutes. Headphones help avoid echo. The microphone turns off when you leave the boardroom.',
      confirmLabel: 'Turn on',
    });
    if (!ok) return;
    setPanel(null);
    void (streaming ? streamMic.start() : mic.start());
  }
  return (
    <div className="meeting-app meet">
      <div className="meet-top">
        <button className="icon-circle" onClick={onBack} aria-label="Back">
          <ChevronLeft />
        </button>
        <div>
          <b>{m.title}</b>
          <small>
            {ended ? 'Meeting ended' : members.length + 1 + ' in the meeting'}
            {directedName && !ended ? ' · Speaking to ' + directedName.split(' ')[0] : ''}
          </small>
        </div>
        <button
          className="icon-circle"
          onClick={toggleVoice}
          aria-label={voiceEnabled ? 'Mute the board' : 'Unmute the board'}
          aria-pressed={!voiceEnabled}
        >
          {voiceEnabled ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className="meet-stage">
        <MeetingTiles
          members={members}
          speaker={voice.speaker}
          overlapSpeaker={voice.overlapSpeaker}
          directed={directed}
          onAddress={ended ? () => {} : setDirected}
          you={{ name: 'You', micOn }}
        />
        {ended && (
          <div className="meet-ended" role="status">
            <Check size={20} aria-hidden="true" /> Meeting ended. Minutes filed in Documents.
          </div>
        )}
        {ending && !ended && (
          <div className="meet-ended" role="status">
            Writing up the minutes. They are filed even if you leave now.
          </div>
        )}
        {!ended && !ending && captionsOn && (captionTurn || streamMic.caption || currentRound) && (
          <div className="meet-caption" aria-live="polite">
            {streamMic.caption && !captionTurn ? (
              <>
                <b>You</b> {streamMic.caption}
              </>
            ) : captionTurn ? (
              <>
                <b>{captionTurn.speaker}</b> {captionTurn.message}
              </>
            ) : (
              <span className="muted">
                The board is considering your remarks. {roundProgress.saved} of {roundProgress.expected} replied so far.
              </span>
            )}
          </div>
        )}
        {!ended && !panel && (
          <div className="meet-prompts">
            {debateSource && members.length > 1 && !busy && !voice.speaker && (
              <button type="button" onClick={continueDebate}>
                Let them debate further
              </button>
            )}
            {recoverable && (
              <button type="button" onClick={retryDiscussion}>
                Some replies were missed. Resume
              </button>
            )}
            {micActive && (
              <span className="meet-mic-state">
                {streamMic.active ? 'Streaming mic: ' + streamMic.phase : 'Hands-free mic: ' + mic.phase}
              </span>
            )}
          </div>
        )}
      </div>
      {ended ? (
        <div className="meet-controls ended">
          <button type="button" className="meet-wide" onClick={() => setPanel('chat')}>
            <MessageSquare size={20} /> Transcript
          </button>
          <button type="button" className="meet-wide" onClick={() => setPanel('votes')}>
            <Gavel size={20} /> Votes
          </button>
        </div>
      ) : (
        <div className="meet-controls" role="toolbar" aria-label="Meeting controls">
          <button type="button" className={'meet-btn' + (micOn ? ' on' : ' off')} onClick={toggleMic} aria-pressed={micOn} aria-label={micActive ? 'Turn the always-on mic off' : listening ? 'Stop speaking' : 'Speak to the board'}>
            {micOn ? <Mic /> : <MicOff />}
          </button>
          <button type="button" className={'meet-btn' + (captionsOn ? ' lit' : '')} onClick={() => setCaptionsOn(v => !v)} aria-pressed={captionsOn} aria-label={captionsOn ? 'Turn captions off' : 'Turn captions on'}>
            <Captions />
          </button>
          <button type="button" className="meet-btn" onClick={takeFloor} disabled={!voice.speaker && !currentRound} aria-label="Take the floor">
            <Hand />
          </button>
          <button type="button" className="meet-btn" onClick={() => setPanel('chat')} aria-label={unread ? 'Chat, ' + unread + ' new' : 'Chat'}>
            <MessageSquare />
            {unread > 0 && <span className="meet-badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
          <button type="button" className="meet-btn" onClick={() => setPanel('more')} aria-label="More options">
            <EllipsisVertical />
          </button>
          <button type="button" className="meet-btn hang" onClick={hangUp} aria-label="End meeting">
            <PhoneOff />
          </button>
        </div>
      )}
      {panel === 'chat' && (
        <MeetingSheet title={ended ? 'Transcript' : 'In-meeting chat'} onClose={() => setPanel(null)} tall>
          <ChatPanel
            turns={turns}
            members={members}
            directed={directed}
            setDirected={setDirected}
            text={text}
            setText={setText}
            onSend={() => speak(undefined, !!currentRound)}
            onDictate={() => dictate(false)}
            listening={listening}
            busy={busy && !currentRound}
            ended={ended}
            currentRound={currentRound}
            retryText={retryText}
          />
        </MeetingSheet>
      )}
      {panel === 'people' && (
        <MeetingSheet title="People" onClose={() => setPanel(null)}>
          <div className="meet-sheet-body">
            <p className="muted">Tap someone to speak to them directly. Tap again for everyone.</p>
            {members.map(c => (
              <button
                type="button"
                key={c.id}
                className={'meet-person' + (directed === c.id ? ' selected' : '')}
                aria-pressed={directed === c.id}
                onClick={() => setDirected(directed === c.id ? '' : c.id)}
                disabled={ended}
              >
                <Avatar name={c.name} size={40} />
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.title}
                    {talkingId === c.id ? ' · Speaking' : ''}
                  </small>
                </span>
                {directed === c.id && <Check size={18} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </MeetingSheet>
      )}
      {panel === 'votes' && (
        <MeetingSheet title="Votes" onClose={() => setPanel(null)} tall>
          <ResolutionsPanel
            motions={motions}
            votes={state.boardVotes || []}
            ended={ended}
            motionBusy={motionBusy}
            motionTitle={motionTitle}
            setMotionTitle={setMotionTitle}
            motionText={motionText}
            setMotionText={setMotionText}
            onCreate={createMotion}
            onDecide={decideMotion}
            onRefresh={() => onChange()}
          />
        </MeetingSheet>
      )}
      {panel === 'more' && (
        <MeetingSheet title="More" onClose={() => setPanel(null)}>
          <div className="meet-sheet-body meet-menu">
            <button type="button" className="meet-item" onClick={() => setPanel('people')}>
              <Users size={20} /> People <small>{members.length + 1}</small>
            </button>
            <button type="button" className="meet-item" onClick={() => setPanel('votes')}>
              <Gavel size={20} /> Votes <small>{motions.length || ''}</small>
            </button>
            <label className="meet-item">
              <input
                type="checkbox"
                checked={autoDebate}
                onChange={e => {
                  holdAuto.current = false;
                  setAutoDebate(e.target.checked);
                }}
              />
              Let them keep debating
            </label>
            <label className="meet-item">
              <input type="checkbox" checked={overlapEnabled} onChange={e => setOverlapEnabled(e.target.checked)} />
              Let people cut in briefly
            </label>
            {!micActive && (
              <button type="button" className="meet-item" disabled={!mic.supported || listening} onClick={() => askAlwaysOnMic('hands-free')}>
                <Mic size={20} /> Hands-free mic
              </button>
            )}
            {!micActive && streamingAvailable && (
              <button type="button" className="meet-item" disabled={!streamMic.supported || listening} onClick={() => askAlwaysOnMic('streaming')}>
                <Mic size={20} /> Streaming mic
              </button>
            )}
            <button
              type="button"
              className="meet-item"
              onClick={() => {
                setPanel(null);
                refreshDiscussion().catch(e => notify(e.message));
              }}
            >
              <RefreshCw size={20} /> Refresh the discussion
            </button>
          </div>
        </MeetingSheet>
      )}
    </div>
  );
}
