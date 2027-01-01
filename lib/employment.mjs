import {transaction,sql,uid} from '../backend/src/db.mjs';
import {EconomyError,amountString,operationKey} from './economy-rules.mjs';
export async function hireEmployee(user,body){
 const key='hire:'+operationKey(body.operationKey);
 const name=String(body.name||'').trim().slice(0,100),title=String(body.title||'').trim().slice(0,100),salary=amountString(body.salary);
 if(!name||!title)throw new EconomyError('Enter a name and role.');
 return transaction(async q=>{
  const w=(await q('SELECT id FROM worlds WHERE user_id=$1 FOR UPDATE',[user.id]))[0];
  if(!w)throw new EconomyError('Empire unavailable.',404);
  const c=(await q('SELECT id,name FROM companies WHERE id=$1 AND user_id=$2 AND world_id=$3 AND disposed_at IS NULL FOR SHARE',[body.companyId,user.id,w.id]))[0];
  if(!c)throw new EconomyError('Company unavailable.',404);
  const prior=(await q('SELECT e.*,p.name FROM employment_records e JOIN contacts p ON p.id=e.contact_id AND p.user_id=e.user_id WHERE e.user_id=$1 AND e.operation_key=$2',[user.id,key]))[0];
  if(prior){
   if(prior.name!==name||prior.job_title!==title||prior.company_id!==c.id||prior.annual_salary!==salary)throw new EconomyError('Operation reference already used.',409);
   return prior;
  }
  const contact=uid();
  await q(`INSERT INTO contacts(id,user_id,world_id,name,title,company,kind,relationship,temperament,agenda)
   VALUES($1,$2,$3,$4,$5,$6,'internal','employee','Professional and developing their own approach','Deliver the responsibilities of the role and build a career')`,[contact,user.id,w.id,name,title,c.name]);
  const row=(await q('INSERT INTO employment_records(id,user_id,world_id,company_id,contact_id,job_title,annual_salary,operation_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[uid(),user.id,w.id,c.id,contact,title,salary,key]))[0];
  await q('INSERT INTO employment_terms(id,user_id,employment_id,effective_on,job_title,annual_salary,reason) VALUES($1,$2,$3,(now() AT TIME ZONE \'UTC\')::date,$4,$5,$6)',[uid(),user.id,row.id,title,salary,'Initial agreed terms']);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),user.id,w.id,contact,'employee-hired',name+' hired',name+' joined '+c.name+' as '+title+' at an agreed annual salary of USD '+salary+'.']);
  return row;
 });
}
export async function terminateEmployee(user,id,body){
 const reason=String(body.reason||'').trim().slice(0,500);
 if(!reason)throw new EconomyError('Enter a termination reason.');
 return transaction(async q=>{
  const initial=(await q('SELECT company_id FROM employment_records WHERE id=$1 AND user_id=$2',[id,user.id]))[0];
  if(!initial)throw new EconomyError('Employee unavailable.',404);
  const [activeCompany]=await q('SELECT id FROM companies WHERE id=$1 AND user_id=$2 AND disposed_at IS NULL FOR UPDATE',[initial.company_id,user.id]);if(!activeCompany)throw new EconomyError('Company is archived.',409);
  const e=(await q('SELECT * FROM employment_records WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,user.id]))[0];
  if(!e)throw new EconomyError('Employee unavailable.',404);
  if(e.status==='terminated')return e;
  const row=(await q("UPDATE employment_records SET status='terminated',terminated_at=now(),termination_reason=$3,separation_type='termination' WHERE id=$1 AND user_id=$2 RETURNING *",[id,user.id,reason]))[0];
  await q("UPDATE contacts SET kind='former-employee',relationship='former employee',title='Former '||$3 WHERE id=$1 AND user_id=$2",[e.contact_id,user.id,e.job_title]);
  const cancelled=await q("UPDATE business_tasks SET status='cancelled',completed_at=now(),outcome='Employment ended; requires reassignment' WHERE user_id=$1 AND assignee_id=$2 AND status='assigned' RETURNING id",[user.id,e.contact_id]);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),user.id,e.world_id,e.contact_id,'employee-terminated','Employment ended',e.job_title+' · '+reason+'. '+cancelled.length+' assigned tasks cancelled; contact retained.']);
  return row;
 });
}
const openingSalary=Object.freeze({'Chief of Staff':'220000','Group CFO':'350000','Chief Operating Officer':'300000','General Counsel':'280000','Group Strategy Director':'240000','Group Human Resources Director':'220000','Chief Security Officer':'210000','Internal Audit Director':'230000','Chief Commercial Officer':'250000'});
const openingLeaders=[
 ['Grace Okafor','Group Human Resources Director','Empathetic, observant and firm','Build a capable workforce and protect fair employment practices'],
 ['Maya Okoye','Chief Security Officer','Alert, disciplined and discreet','Protect people, information and company assets'],
 ['Rafael Chen','Internal Audit Director','Methodical, independent and evidence-led','Identify control weaknesses and investigate irregularities'],
 ['Tunde Adebayo','Chief Commercial Officer','Persuasive, commercially minded and competitive','Grow customer relationships and improve deal quality']
];
export async function employmentSnapshot(userId){
 // Add the expanded founding leadership to older worlds without duplicating existing contacts.
 // Backfill founding executives as explicit opening simulation assumptions. The Board Chair
 // is a non-employee governance role and is intentionally excluded from payroll.
 await transaction(async q=>{
  const world=(await q('SELECT id FROM worlds WHERE user_id=$1 FOR UPDATE',[userId]))[0];
  if(!world)return;
  const company=(await q('SELECT id,world_id FROM companies WHERE user_id=$1 AND disposed_at IS NULL ORDER BY created_at LIMIT 1 FOR SHARE',[userId]))[0];
  if(!company)return;
  for(const [name,title,temperament,agenda] of openingLeaders){
   const exists=(await q('SELECT id FROM contacts WHERE user_id=$1 AND world_id=$2 AND title=$3 UNION ALL SELECT contact_id AS id FROM employment_records WHERE user_id=$1 AND world_id=$2 AND job_title=$3 LIMIT 1',[userId,company.world_id,title]))[0];
   if(!exists){
    const contactId=uid();
    await q("INSERT INTO contacts(id,user_id,world_id,name,title,company,kind,relationship,temperament,agenda) VALUES($1,$2,$3,$4,$5,$6,'internal','executive',$7,$8)",[contactId,userId,company.world_id,name,title,'Group Executive Office',temperament,agenda]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,company.world_id,contactId,'executive-appointed','Founding executive appointed',name+' joined the founding leadership roster as '+title+'.']);
   }
  }
  const staff=await q("SELECT c.id,c.title FROM contacts c WHERE c.user_id=$1 AND c.world_id=$2 AND c.kind='internal' AND c.title<>'Board Chair' AND NOT EXISTS(SELECT 1 FROM employment_records e WHERE e.user_id=c.user_id AND e.contact_id=c.id)",[userId,company.world_id]);
  for(const person of staff){
   const salary=openingSalary[person.title]||'90000';
   const [employee]=await q("INSERT INTO employment_records(id,user_id,world_id,company_id,contact_id,job_title,annual_salary,operation_key,salary_basis) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'opening-assumption') ON CONFLICT(user_id,operation_key) DO NOTHING RETURNING id",[uid(),userId,company.world_id,company.id,person.id,person.title,salary,'opening-employment:'+person.id]);
   if(!employee)continue;
   await q("INSERT INTO employment_terms(id,user_id,employment_id,effective_on,job_title,annual_salary,reason) VALUES($1,$2,$3,(now() AT TIME ZONE 'UTC')::date,$4,$5,'Starting salary')",[uid(),userId,employee.id,person.title,salary]);
   await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,company.world_id,person.id,'employment-opened','Founding executive employment record',person.title+' employment started on the agreed starting salary.']);
  }
 });
 return sql('SELECT e.*,p.name,c.name AS company_name,c.disposed_at FROM employment_records e JOIN contacts p ON p.id=e.contact_id AND p.user_id=e.user_id JOIN companies c ON c.id=e.company_id AND c.user_id=e.user_id WHERE e.user_id=$1 ORDER BY e.hired_at DESC',[userId]);
}

// A raise, a pay cut or a new title, decided by the Chairman himself, as a real Chairman
// can (HR proposals remain for promotions HR recommends). The person is told (they
// remember it) and it bears on their loyalty, a little, as such news does.

/** Loyalty points a change moves, bounded: a raise or promotion lifts it, a pay cut lowers it. */
export const LOYALTY_RAISE = 3, LOYALTY_PAY_CUT = -5;

/** How the change reads, and its loyalty effect. Pure. */
export function describeEmployeeChange({oldTitle, newTitle, oldSalary, newSalary}) {
  const parts = [], before = Number(oldSalary), after = Number(newSalary);
  let loyalty = 0;
  if (newTitle && newTitle !== oldTitle) { parts.push('new role: ' + newTitle + ' (was ' + oldTitle + ')'); loyalty = LOYALTY_RAISE; }
  if (Number.isFinite(after) && after !== before) {
    const pct = before > 0 ? Math.round((after - before) / before * 1000) / 10 : 0;
    parts.push((after > before ? 'pay rise' : 'pay cut') + ' to USD ' + after.toLocaleString('en-US', {minimumFractionDigits: 2}) + ' a year (' + (pct > 0 ? '+' : '') + pct + '%)');
    loyalty = after > before ? Math.max(loyalty, LOYALTY_RAISE) : LOYALTY_PAY_CUT;
  }
  return {summary: parts.join('; '), loyalty};
}

/** Changes an active employee's title and/or pay on the Chairman's decision. */
export async function changeEmployee(user, id, body) {
  const reason = String(body.reason || '').trim().slice(0, 500);
  if (!reason) throw new EconomyError('Give a reason for the change.');
  const newTitle = body.title ? String(body.title).trim().slice(0, 100) : null;
  const newSalary = body.salary ? amountString(body.salary) : null;
  if (!newTitle && !newSalary) throw new EconomyError('Enter a new role or a new salary.');
  return transaction(async q => {
    const [e] = await q("SELECT * FROM employment_records WHERE id=$1 AND user_id=$2 AND status='active' FOR UPDATE", [id, user.id]);
    if (!e) throw new EconomyError('Employee unavailable.', 404);
    const change = describeEmployeeChange({oldTitle: e.job_title, newTitle, oldSalary: e.annual_salary, newSalary: newSalary ?? e.annual_salary});
    if (!change.summary) throw new EconomyError('That is the same role and salary as now.');
    const [row] = await q("UPDATE employment_records SET job_title=$3,annual_salary=$4,salary_basis='chairman-decision' WHERE id=$1 AND user_id=$2 RETURNING *",
      [id, user.id, newTitle || e.job_title, newSalary ?? e.annual_salary]);
    await q('UPDATE contacts SET title=$3,loyalty=least(100,greatest(0,loyalty+$4)) WHERE id=$1 AND user_id=$2', [e.contact_id, user.id, newTitle || e.job_title, change.loyalty]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [uid(), user.id, e.world_id, e.contact_id, 'employee-changed', 'Role or pay changed', change.summary + ' · ' + reason]);
    const {enqueueCharacterMemory} = await import('./character-intelligence.mjs');
    await enqueueCharacterMemory(q, {userId: user.id, worldId: e.world_id, contactId: e.contact_id, sourceType: 'employment-change', sourceId: id + ':' + Date.now(),
      context: {chairmanDecision: 'The Chairman changed your employment: ' + change.summary + '. His reason: ' + reason}});
    return row;
  });
}
