// Standing orders: lasting instructions the Chairman gives one person ("whenever I
// miss your call, text me"). Unlike a handoff they never complete; the person keeps
// them in mind and decides, in character, whether to follow them each time.
// Additive only, like the rest of lib/migrate.mjs.
export const standingOrdersSchema = `
CREATE TABLE IF NOT EXISTS chairman_standing_orders(
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relayed_by_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  instruction text NOT NULL,
  source_type text NOT NULL,
  source_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
  operation_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, operation_key)
);
CREATE INDEX IF NOT EXISTS chairman_standing_orders_person ON chairman_standing_orders(user_id, contact_id, status, created_at DESC);
`;
