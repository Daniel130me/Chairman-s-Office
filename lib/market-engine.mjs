import {CALL_REASON_RULE,CALL_REASON_MAX} from './human-voice.mjs';
import {clipText} from './event-notifications.mjs';
import {CURRENT_PRESSURE_SQL} from './competitor-pressure.mjs';
import {sql,one,transaction,uid} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';
import {localTime,isQuiet} from './schedule.mjs';
import {refreshRealWorldSignals,realWorldSignalSnapshot} from './real-world-signals.mjs';
import {realWorldDecisionContext} from './real-world-context.mjs';
import {marketMoveEffect} from './market-impact-rules.mjs';

/**
 * The call goes out from the rival's own founder, so the reason must be theirs. Seen live:
 * Helix's CEO, whose firm was poaching our engineers, rang to ask the Chairman to "review
 * the talent retention plan and decide on counter-offers", which is our own team's advice.
 */
export const RIVAL_CALLER_RULE='callReason is spoken by the rival’s own contact, for the rival’s interest: a probe, an offer, a veiled warning or a bid to talk terms. It is never advice on how our side should respond to the rival’s move.';
const utcDayOffset=days=>{const d=new Date();d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const legacyNetwork=[
 ['David Okoro','Chief Executive','Northstar Consumer Group','client','Direct and commercially demanding','Secure reliable supply and favorable service levels'],
 ['Priya Nair','Private Banker','Crown Meridian Bank','banker','Discreet and risk-conscious','Grow lending and wealth-management relationships'],
 ['Ruth Mensah','Commissioner','West African Trade Authority','regulator','Formal and evidence-driven','Ensure compliance and protect public confidence'],
 ['Daniel Brooks','Investigations Editor','The Continental Ledger','journalist','Persistent and skeptical','Publish stories that withstand scrutiny'],
 ['Omar Haddad','Founder and CEO','Helix Industrial Systems','competitor','Ambitious and highly competitive','Win market share and recruit scarce talent'],
 ['Grace Osei','Managing Director','Osei Global Supply','supplier','Practical and price-sensitive','Secure long-term procurement contracts'],
 ['Samuel Dube','Chairman','Dube Ventures','friend','Sociable but strategically cautious','Build trusted business relationships'],
 ['Alex Chen','General Partner','Summit Frontier Partners','investor','Analytical and impatient','Find high-growth investments with governance discipline']
];
export async function marketSnapshot(userId){
 // Upgrade existing worlds with the expanded external network, preserving any existing contact identities.
 const world=await one('SELECT * FROM worlds WHERE user_id=$1',[userId]);
 if(world){
  await transaction(async q=>{
   const locked=(await q('SELECT id FROM worlds WHERE id=$1 AND user_id=$2 FOR UPDATE',[world.id,userId]))[0];if(!locked)return;
   const existing=await q('SELECT name FROM contacts WHERE user_id=$1 AND world_id=$2 AND name=ANY($3::text[])',[userId,world.id,legacyNetwork.map(x=>x[0])]);
   const present=new Set(existing.map(x=>x.name));
   for(const [name,title,organization,kind,temperament,agenda] of legacyNetwork){
    if(present.has(name))continue;
    const org=(await q(`INSERT INTO external_organizations(id,user_id,world_id,name,sector,organization_type,strategy,market_position,reputation,competitive_pressure)
      VALUES($1,$2,$3,$4,$5,$6,$7,'established',55,CASE WHEN $6='competitor' THEN 70 ELSE 25 END)
      ON CONFLICT(user_id,world_id,name) DO UPDATE SET strategy=external_organizations.strategy RETURNING id`,[uid(),userId,world.id,organization,world.sectors?.[0]||'General',kind,agenda]))[0];
    const contactId=uid();
    await q('INSERT INTO contacts(id,user_id,world_id,name,title,company,kind,relationship,temperament,agenda,organization_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[contactId,userId,world.id,name,title,organization,kind,'external stakeholder',temperament,agenda,org.id]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,world.id,contactId,'network-contact-added','New business contact · '+name,name+' entered the external network as '+title+' at '+organization+'.']);
   }
  });
 }
 // Older worlds created before the external-organization model are upgraded lazily
 // from their existing contact directory without inventing financial figures.
 const unlinked=await sql("SELECT id,world_id,name,company,kind,agenda FROM contacts WHERE user_id=$1 AND kind<>'internal' AND organization_id IS NULL",[userId]);
 for(const person of unlinked){
  const kind=['rival','competitor'].includes(person.kind)?'competitor':person.kind;
  await transaction(async q=>{
   const org=(await q("INSERT INTO external_organizations(id,user_id,world_id,name,sector,organization_type,strategy,market_position,reputation,competitive_pressure) SELECT $1,$2,$3,$4,coalesce((SELECT sector FROM companies WHERE user_id=$2 AND disposed_at IS NULL ORDER BY created_at LIMIT 1),'General'),$5,$6,'established',55,CASE WHEN $5='competitor' THEN 70 ELSE 25 END ON CONFLICT(user_id,world_id,name) DO UPDATE SET strategy=external_organizations.strategy RETURNING id",[uid(),userId,person.world_id,person.company||person.name,kind,person.agenda||'Maintain a commercial relationship']))[0];
   await q('UPDATE contacts SET organization_id=$1 WHERE id=$2 AND user_id=$3 AND organization_id IS NULL',[org.id,person.id,userId]);
  });
 }
 // Pressure as it stands today (eased since the last move), with each one's latest move.
 const organizations=await sql(`SELECT o.*,${CURRENT_PRESSURE_SQL} AS competitive_pressure_now,
   (SELECT json_build_object('title',m.title,'at',m.created_at) FROM market_moves m WHERE m.organization_id=o.id AND m.user_id=o.user_id ORDER BY m.created_at DESC LIMIT 1) AS latest_move
   FROM external_organizations o WHERE o.user_id=$1 AND o.status=$2 ORDER BY competitive_pressure_now DESC,o.name`,[userId,'active']);
 for(const o of organizations){o.competitive_pressure=o.competitive_pressure_now;delete o.competitive_pressure_now;}
 const moves=await sql('SELECT m.*,o.name AS organization_name,c.name AS contact_name,co.name AS company_name FROM market_moves m JOIN external_organizations o ON o.id=m.organization_id AND o.user_id=m.user_id LEFT JOIN contacts c ON c.id=m.contact_id AND c.user_id=m.user_id LEFT JOIN companies co ON co.id=m.company_id AND co.user_id=m.user_id WHERE m.user_id=$1 ORDER BY m.created_at DESC LIMIT 100',[userId]);
 const realWorldSignals=await realWorldSignalSnapshot(userId);
 return {externalOrganizations:organizations,marketMoves:moves,realWorldSignals};
}
export async function processMarketMoves(userId){
 await refreshRealWorldSignals(userId);
 const reserved=await transaction(async q=>{
  const w=(await q('SELECT * FROM worlds WHERE user_id=$1 FOR UPDATE',[userId]))[0];if(!w)return null;
  if(w.last_market_move_at&&Date.now()-new Date(w.last_market_move_at).getTime()<12*60*60*1000)return null;
  if(w.last_market_attempt_at&&Date.now()-new Date(w.last_market_attempt_at).getTime()<10*60*1000)return null;
  const s=(await q('SELECT * FROM settings WHERE user_id=$1',[userId]))[0];if(!s)return null;
  const now=localTime(w.timezone);const quiet=!!s.quiet_enabled&&isQuiet(now.minute,s.quiet_start,s.quiet_end);
  const rival=(await q(`SELECT o.*,c.id AS contact_id,c.name AS contact_name,c.title AS contact_title,c.temperament,c.agenda
   FROM external_organizations o JOIN contacts c ON c.organization_id=o.id AND c.user_id=o.user_id
   WHERE o.user_id=$1 AND o.world_id=$2 AND o.status='active' AND o.organization_type IN ('rival','competitor')
   ORDER BY o.last_move_at NULLS FIRST,${CURRENT_PRESSURE_SQL} DESC LIMIT 1`,[userId,w.id]))[0];
  if(!rival)return null;
  const company=(await q('SELECT id,name,sector FROM companies WHERE user_id=$1 AND disposed_at IS NULL ORDER BY created_at LIMIT 1',[userId]))[0];
  await q('UPDATE worlds SET last_market_attempt_at=now() WHERE id=$1',[w.id]);
  return {world:w,settings:s,rival,company,quiet};
 });
 if(!reserved)return false;
 const {world,rival,company,settings,quiet}=reserved;
 const externalContext=await realWorldDecisionContext(userId,12);
 const signals=externalContext.signals;
 const raw=await ask(
  'Create one plausible move by an invented competitor (never a real company). Return JSON only with moveType,title,description,impact,impactDirection,severity,requiresAttention,callReason. Use supplied current external news and indicators to shape the rival’s incentives and our risk assessment when relevant. If a credible report affects regulation, talent, supply chains, currency, weather or demand, reflect its implications and cite source/date in the description. Do not present the rival’s invented actions as real-world events, fake statistics, invented financial figures, or claim a deal was completed. Choose only from market-entry, product-launch, price-pressure, talent-competition, partnership, public-positioning, regulatory-response. A move must fit the rival agenda and the Chairman’s sector. impactDirection must describe the expected near-term effect on our relevant company: adverse, favourable, mixed or neutral. severity is a qualitative score from 1 to 5, never a financial amount. Set requiresAttention only if a concrete Chairman decision or urgent response is needed. '+CALL_REASON_RULE+' '+RIVAL_CALLER_RULE+' If no meaningful move is plausible, return empty title and description.',
  JSON.stringify({world:{name:world.name,region:world.region,sectors:world.sectors},rival:{name:rival.name,sector:rival.sector,strategy:rival.strategy,position:rival.market_position,reputation:rival.reputation,competitivePressure:rival.competitive_pressure,contact:rival.contact_name,temperament:rival.temperament,agenda:rival.agenda},company,realWorldSignals:signals,realWorldNews:externalContext.news,realWorldContext:externalContext}),
  {json:true,fallback:null}
 );
 if(!raw||typeof raw.title!=='string'||typeof raw.description!=='string'){const error=Error('AI market generation unavailable');error.code='AI_MARKET_UNAVAILABLE';throw error;}
 if(!raw.title.trim()||!raw.description.trim()){await sql('UPDATE worlds SET last_market_move_at=now() WHERE id=$1 AND user_id=$2',[world.id,userId]);return false;}
 const types=['market-entry','product-launch','price-pressure','talent-competition','partnership','public-positioning','regulatory-response'];
 const type=types.includes(raw.moveType)?raw.moveType:'public-positioning';
 const severity=Number.isFinite(Number(raw.severity))?Math.max(1,Math.min(5,Math.round(Number(raw.severity)))):2;
 const direction=['adverse','favourable','mixed','neutral'].includes(raw.impactDirection)?raw.impactDirection:'mixed';
 const modeled=marketMoveEffect(type,severity,company?direction:'neutral');
 const impactStartsOn=modeled.revenueBps||modeled.expenseBps?utcDayOffset(1):null;
 const impactExpiresOn=impactStartsOn?utcDayOffset(31):null;
 const attention=raw.requiresAttention===true,reason=typeof raw.callReason==='string'?clipText(raw.callReason,CALL_REASON_MAX):'';
 await transaction(async q=>{
  await q('UPDATE worlds SET last_market_move_at=now() WHERE id=$1 AND user_id=$2',[world.id,userId]);
  const key='market-move:'+rival.id+':'+new Date().toISOString().slice(0,10);
  const prior=(await q('SELECT id FROM market_moves WHERE user_id=$1 AND operation_key=$2',[userId,key]))[0];if(prior)return;
  const move=(await q('INSERT INTO market_moves(id,user_id,world_id,organization_id,contact_id,company_id,move_type,title,description,impact,requires_attention,operation_key,severity,impact_direction,revenue_impact_bps,expense_impact_bps,impact_starts_on,impact_expires_on) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *',[uid(),userId,world.id,rival.id,rival.contact_id,company?.id||null,type,String(raw.title).trim().slice(0,160),String(raw.description).trim().slice(0,1800),String(raw.impact||'Monitor for relevance.').trim().slice(0,400),attention,key,severity,direction,modeled.revenueBps,modeled.expenseBps,impactStartsOn,impactExpiresOn]))[0];
  // A new move builds on today's eased pressure, not on the old peak.
  await q(`UPDATE external_organizations o SET last_move_at=now(),competitive_pressure=least(100,greatest(0,${CURRENT_PRESSURE_SQL}+CASE WHEN $2='price-pressure' THEN 4 WHEN $2='talent-competition' THEN 3 ELSE 1 END)) WHERE o.id=$1`,[rival.id,type]);
  const thread=(await q(`INSERT INTO threads(id,user_id,world_id,company_id,contact_id,title,category,summary,priority)
   VALUES($1,$2,$3,$4,$5,$6,'competition',$7,$8) RETURNING id`,[uid(),userId,world.id,company?.id||null,rival.contact_id,move.title,move.description,attention?'high':'normal']))[0];
  await q('INSERT INTO events(id,user_id,world_id,thread_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[uid(),userId,world.id,thread.id,rival.contact_id,'competitor-move',move.title,move.description+' Impact assessment: '+move.impact]);
  if(attention&&reason&&!quiet){
   const count=(await q("SELECT count(*)::int n FROM invites WHERE user_id=$1 AND created_at>=now()-interval '24 hours'",[userId]))[0].n;
   if(count<settings.max_daily)await q('INSERT INTO invites(id,user_id,world_id,thread_id,contact_id,kind,subject,preview,due_at,schedule_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),$9) ON CONFLICT(user_id,schedule_key) DO NOTHING',[uid(),userId,world.id,thread.id,rival.contact_id,'network','Incoming call · '+rival.contact_name,reason,key+':call']);
  }
 });
 return true;
}
