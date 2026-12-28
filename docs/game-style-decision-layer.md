# Game-style decision layer

How Chairman's Office keeps a living world without paying the AI to think every
minute. Modelled on how sports and open-world games run their characters: cheap
rules decide *when* something worth doing has happened; the AI is used only for
judgment and for every word the Chairman reads.

## Principles

1. **Code is the physics.** Time, money, workload, morale, pressure and their decay
   are numbers updated by rules. Free, exact, never forgets.
2. **AI is the judgment and the voice.** It wakes only when the rules say something
   crossed a line (someone is fed up enough to act, a reply is owed, an instruction
   needs doing) and decides *what* the person does and *how they say it*.
3. **Code never writes a word the Chairman reads.** Messages, reports, complaints and
   resignation letters always come from the AI, in the character's voice.
4. **What the Chairman asks for always runs.** Handoffs, memory of his own
   conversations and calls he requested bypass every throttle and the daily cap.
5. **A company sleeps.** At night proactive planning and internal chatter pause;
   the economy, incidents and anything the Chairman asked for keep running, so a
   real crisis can still wake him.

## Where the AI budget went (29 Nov, last full day of autonomy)

| Stage | AI calls | Trigger before this work |
| --- | --- | --- |
| character-agency | 194 | every queued decision, including one per colleague message (reply chains) |
| character-memory | 165 | two jobs per spoken line of every colleague call |
| character-agendas | 104 | every character, every 6 hours, whether or not anything happened |
| colleague-calls | 34 | queued by agendas, communications and the Chairman |
| character-relationships | 33 | review jobs |
| communications | 33 | a new character-to-character message every 20 minutes, day and night |

## Stage 1 (done first)

- **Memory per call, not per line** (one job per person per colleague call).
- **No synthesized audio** for colleague calls (nobody listens in).
- **Attention gate for agendas.** A character's planning review is due every
  6 hours, but the AI only runs if something has happened to them since their last
  review (a new memory, task, handoff, relationship change, message with the
  Chairman or HR case). Otherwise the review is skipped for free. A full review
  still happens at least every 48 hours so slow-burning goals move.
- **Sleep.** During the world's night (the Chairman's quiet hours, default
  22:00 to 07:00 local) agendas and internal chatter pause.
- **Slower internal chatter.** Character-to-character messages at most every
  90 minutes by day (was 20).

## Stage 2 (next): drives and thresholds

Each person carries drives computed by code from what happens to them:

- **frustration**: rises when overruled, ignored, overloaded (aging tasks), passed
  over, underpaid against peers; decays with recognition, completed work, raises.
- **ambition pressure**: rises with strong performance and no advancement.
- **loyalty**: rises with fair treatment and trust; falls with conflict and broken
  commitments.
- **stress**: workload, incidents, deadlines.

Utility scoring (as in game AI) turns drives into options with scores: push a
deal, ask for a raise, confront the Chairman, start looking elsewhere, quietly
talk to a rival, resign, stay put. The highest score above its threshold wakes the
AI with the person's full context to decide and to write what happens next. This
replaces most periodic "decide something" calls, and it lets executives, not only
junior staff, resign or rebel, so there is a reason to hire and fire.

## Measuring

`autonomous_ai_usage` records every autonomous provider attempt per stage and day.
Each stage of this plan is judged by attempts per day before and after, with the
world still producing events the Chairman notices.

## Stage 2 status (engine revision 38)

Implemented in `lib/character-drives-rules.mjs` (pure scoring) and `lib/character-drives.mjs`
(engine stage `character-drives`, before `character-agency`). One grouped query per pass; no AI
call unless an option clears its threshold, at most one reaction per pass, none at night.
Escalation: raise-concern / ask-for-raise -> look-elsewhere -> resign (resign needs earlier
warning signs and 30 days' tenure). Snapshot table: `character_drive_state`.
