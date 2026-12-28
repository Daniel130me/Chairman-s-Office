// Drive snapshot per employee (see lib/character-drives.mjs). Recomputed by code each
// engine pass; history keeps recent drive actions for cooldowns and escalation.
// Additive only, like the rest of lib/migrate.mjs.
export const characterDrivesSchema = `
CREATE TABLE IF NOT EXISTS character_drive_state(
  contact_id uuid PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  frustration smallint NOT NULL DEFAULT 0 CHECK (frustration BETWEEN 0 AND 100),
  loyalty smallint NOT NULL DEFAULT 50 CHECK (loyalty BETWEEN 0 AND 100),
  stress smallint NOT NULL DEFAULT 0 CHECK (stress BETWEEN 0 AND 100),
  ambition smallint NOT NULL DEFAULT 50 CHECK (ambition BETWEEN 0 AND 100),
  causes jsonb NOT NULL DEFAULT '[]',
  last_action text,
  last_action_at timestamptz,
  history jsonb NOT NULL DEFAULT '[]',
  computed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS character_drive_state_user ON character_drive_state(user_id, world_id);
`;
