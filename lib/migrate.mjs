import { init, sql } from '../backend/src/db.mjs';
import {executiveExperienceSchema} from './executive-experience-schema.mjs';
import {advancedOperationsSchema} from './advanced-operations-schema.mjs';
import {subsidiaryDisposalSchema} from './subsidiary-disposal-schema.mjs';
import {corporateFinanceSchema} from './corporate-finance-schema.mjs';
import {economySchema} from './economy-schema.mjs';
import {characterPsychologySchema} from './character-psychology-schema.mjs';
import {characterAgencySchema} from './character-agency-schema.mjs';
import {characterDevelopmentSchema} from './character-development-schema.mjs';
import {livingAgencySchema} from './living-agency-schema.mjs';
import {chairmanHandoffsSchema} from './chairman-handoffs-schema.mjs';
import {characterDrivesSchema} from './character-drives-schema.mjs';
import {standingOrdersSchema} from './standing-orders-schema.mjs';
export async function migrate() {
  await init();
  // Additive only. Original data, UUIDs, and relationships remain intact.
  await sql(`
    ALTER TABLE worlds ADD COLUMN IF NOT EXISTS scheduler_checked_at timestamptz;
    ALTER TABLE worlds ADD COLUMN IF NOT EXISTS last_communication_attempt_at timestamptz;
    ALTER TABLE worlds ADD COLUMN IF NOT EXISTS last_market_attempt_at timestamptz;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id text;
    CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_unique ON users(auth_user_id);
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS push_sent_at timestamptz;
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS push_attempt_at timestamptz;
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS push_attempts integer NOT NULL DEFAULT 0;
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS schedule_key text;
    CREATE UNIQUE INDEX IF NOT EXISTS invites_schedule_key_unique ON invites(user_id,schedule_key);
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS followup_state text;
    ALTER TABLE invites ADD COLUMN IF NOT EXISTS followup_attempt_at timestamptz;
    ALTER TABLE invites ALTER COLUMN followup_state SET DEFAULT 'pending';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS source_invite_id uuid REFERENCES invites(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS source_call_id uuid REFERENCES calls(id) ON DELETE SET NULL;
    DROP INDEX IF EXISTS messages_missed_call_unique;
    CREATE UNIQUE INDEX IF NOT EXISTS messages_missed_call_incoming_unique ON messages(source_call_id) WHERE source_call_id IS NOT NULL AND direction='incoming';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS audio_available boolean NOT NULL DEFAULT false;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS transcription_status text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_key uuid;
    CREATE UNIQUE INDEX IF NOT EXISTS messages_client_key_unique ON messages(user_id,client_message_key) WHERE client_message_key IS NOT NULL;
    CREATE TABLE IF NOT EXISTS voice_notes (
      message_id uuid PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime_type text NOT NULL CHECK(mime_type IN ('audio/webm','audio/ogg','audio/mp4','audio/wav','audio/mpeg')),
      audio bytea NOT NULL CHECK(octet_length(audio) BETWEEN 16 AND 2097152),
      created_at timestamptz NOT NULL DEFAULT now(),
      transcript_status text NOT NULL DEFAULT 'pending' CHECK(transcript_status IN ('pending','ready')),
      reply_status text NOT NULL DEFAULT 'pending' CHECK(reply_status IN ('pending','sent','skipped')),
      attempted_at timestamptz,
      synthetic boolean NOT NULL DEFAULT false
    );
    CREATE INDEX IF NOT EXISTS voice_notes_pending ON voice_notes(created_at) WHERE reply_status='pending';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS subject text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at timestamptz;
    -- The report an email delivers (lib/report-mail.mjs); unique so a report is mailed once.
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS source_document_id uuid REFERENCES documents(id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS messages_source_document ON messages(source_document_id) WHERE source_document_id IS NOT NULL;
    -- Late replies (lib/late-replies.mjs): tries so far on a Chairman message that got no reply.
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_attempts smallint NOT NULL DEFAULT 0;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_attempt_at timestamptz;
    -- Email Cc/Bcc, copies, attachments and archive (lib/mail-recipients.mjs).
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS cc_contact_ids uuid[] NOT NULL DEFAULT '{}';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS bcc_contact_ids uuid[] NOT NULL DEFAULT '{}';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS copy_of_message_id uuid REFERENCES messages(id) ON DELETE CASCADE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS mail_role text CHECK (mail_role IN ('cc','bcc'));
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_expected boolean NOT NULL DEFAULT true;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_document_ids uuid[] NOT NULL DEFAULT '{}';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS archived_at timestamptz;
    -- Report write-up (lib/report-writing.mjs): when its author finished it, and tries so far.
    ALTER TABLE documents ADD COLUMN IF NOT EXISTS written_at timestamptz;
    ALTER TABLE documents ADD COLUMN IF NOT EXISTS write_attempts smallint NOT NULL DEFAULT 0;
    CREATE UNIQUE INDEX IF NOT EXISTS messages_missed_invite_unique ON messages(source_invite_id) WHERE source_invite_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS request_limits (user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,bucket timestamptz NOT NULL,count integer NOT NULL DEFAULT 0,PRIMARY KEY(user_id,bucket));
    CREATE TABLE IF NOT EXISTS engine_runs (day date PRIMARY KEY,token text NOT NULL,started_at timestamptz NOT NULL DEFAULT now(),heartbeat_at timestamptz NOT NULL DEFAULT now(),run_id text);
    ALTER TABLE engine_runs ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS activity_visits (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,last_seen_at timestamptz,previous_seen_at timestamptz,visit_id uuid);
    CREATE TABLE IF NOT EXISTS engine_stage_status (
      world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
      stage text NOT NULL,last_attempt_at timestamptz NOT NULL DEFAULT now(),
      last_success_at timestamptz,last_error_code text,consecutive_failures integer NOT NULL DEFAULT 0,
      PRIMARY KEY(world_id,stage)
    );
    CREATE TABLE IF NOT EXISTS engine_control (name text PRIMARY KEY,last_tick timestamptz NOT NULL DEFAULT '-infinity',lease_until timestamptz NOT NULL DEFAULT '-infinity',lease_token text);
    ALTER TABLE engine_control ADD COLUMN IF NOT EXISTS last_tick timestamptz;
    ALTER TABLE engine_control ADD COLUMN IF NOT EXISTS lease_until timestamptz;
    ALTER TABLE engine_control ADD COLUMN IF NOT EXISTS lease_token text;
    ALTER TABLE engine_control ALTER COLUMN last_tick SET DEFAULT '-infinity';
    ALTER TABLE engine_control ALTER COLUMN lease_until SET DEFAULT '-infinity';
    UPDATE engine_control SET last_tick='-infinity' WHERE last_tick IS NULL;
    UPDATE engine_control SET lease_until='-infinity' WHERE lease_until IS NULL;
    ALTER TABLE engine_control ALTER COLUMN last_tick SET NOT NULL;
    ALTER TABLE engine_control ALTER COLUMN lease_until SET NOT NULL;
    INSERT INTO engine_control(name) VALUES('world') ON CONFLICT DO NOTHING;
    CREATE UNIQUE INDEX IF NOT EXISTS scheduler_jobs_action_key_unique ON scheduler_jobs(user_id,(payload->>'actionKey')) WHERE payload ? 'actionKey' AND done_at IS NULL;
  `);
  await sql(economySchema);
  await sql(corporateFinanceSchema);
  await sql(advancedOperationsSchema);
  await sql(executiveExperienceSchema);
  await sql(subsidiaryDisposalSchema);
  await sql(characterPsychologySchema);
  await sql(characterAgencySchema);
  await sql(characterDevelopmentSchema);
  await sql(livingAgencySchema);
  await sql(chairmanHandoffsSchema);
  await sql(characterDrivesSchema);
  await sql(standingOrdersSchema);
  await sql('CREATE TABLE IF NOT EXISTS ai_provider_preferences(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, provider_order text[] NOT NULL)');
  // Meeting reminders, each sent once (lib/meeting-reminders.mjs).
  await sql('ALTER TABLE meetings ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz, ADD COLUMN IF NOT EXISTS start_called_at timestamptz');
  // Keys the Chairman pastes into Settings: one per provider, encrypted (lib/provider-keys.mjs).
  await sql('CREATE TABLE IF NOT EXISTS ai_provider_keys(user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider text NOT NULL, ciphertext text NOT NULL, iv text NOT NULL, tag text NOT NULL, last4 text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,provider))');
  // Cloudflare keys need the account they belong to (an identifier, not a secret).
  await sql('ALTER TABLE ai_provider_keys ADD COLUMN IF NOT EXISTS account_id text');
  // When a standing change happened, for its daily limit and the card (lib/chairman-standing.mjs).
  await sql('ALTER TABLE relationship_outcomes ADD COLUMN IF NOT EXISTS occurred_at timestamptz');
  await sql('CREATE TABLE IF NOT EXISTS ai_provider_usage(user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, day date NOT NULL, provider text NOT NULL, model text NOT NULL, attempts bigint NOT NULL DEFAULT 0, successes bigint NOT NULL DEFAULT 0, input_tokens bigint NOT NULL DEFAULT 0, output_tokens bigint NOT NULL DEFAULT 0, metered bigint NOT NULL DEFAULT 0, PRIMARY KEY(user_id,day,provider,model))');
}
