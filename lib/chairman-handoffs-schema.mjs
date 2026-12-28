// A handoff is one instruction the Chairman gave that someone else now owns:
// "have the CFO work on this and get back to me", "talk to Amara about it",
// "tell David to call me". It is the shared record every person involved can see,
// so the assignee, whoever relayed it and any outside party all know about it, in
// texts and on calls, until it is reported back.
//
// kind:
//   work      the assignee works on it and reports back to the Chairman
//   referral  the assignee speaks with an outside counterpart, then reports back
//   callback  the assignee was asked to call the Chairman (no written report)
//
// Additive only, like the rest of lib/migrate.mjs.
export const chairmanHandoffsSchema = `
CREATE TABLE IF NOT EXISTS chairman_handoffs(
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('work','referral','callback')),
  assignee_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relayed_by_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  counterpart_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  instruction text NOT NULL,
  source_type text NOT NULL,
  source_id text NOT NULL,
  report_back boolean NOT NULL DEFAULT true,
  colleague_call_id uuid REFERENCES colleague_calls(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reported','failed','cancelled')),
  report text,
  report_message_id uuid,
  report_invite_id uuid,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error_code text,
  operation_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reported_at timestamptz,
  UNIQUE(user_id, operation_key)
);
CREATE INDEX IF NOT EXISTS chairman_handoffs_due ON chairman_handoffs(user_id, status, next_attempt_at);
CREATE INDEX IF NOT EXISTS chairman_handoffs_assignee ON chairman_handoffs(user_id, assignee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chairman_handoffs_relayer ON chairman_handoffs(user_id, relayed_by_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chairman_handoffs_counterpart ON chairman_handoffs(user_id, counterpart_id, created_at DESC);
-- Why an executive is calling: shown to the caller on the call, so a delegated
-- callback never starts with "I didn't call you".
ALTER TABLE invites ADD COLUMN IF NOT EXISTS reason text;
`;
