// Command-line export of one user's conversations as JSON Lines.
// Usage: node --env-file=.env.local scripts/export-conversations.mjs owner@example.com > conversations.jsonl
import {one,database} from '../backend/src/db.mjs';
import {conversationRecords,toJsonLines} from '../lib/conversation-export.mjs';

const email=String(process.argv[2]||'').trim().toLowerCase();
if(!email){console.error('Usage: export-conversations.mjs <user email>');process.exit(2);}
try{
  const user=await one('SELECT id FROM users WHERE lower(email)=$1',[email]);
  if(!user){console.error('No user with that email.');process.exitCode=1;}
  else{const records=await conversationRecords(user.id);process.stdout.write(toJsonLines(records));console.error('Exported '+records.length+' conversations.');}
}catch(error){console.error('Export failed:',error.code||error.name);process.exitCode=1;}
finally{await database().end();}
