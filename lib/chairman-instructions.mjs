import {sql,transaction} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';
import {realWorldDecisionContext} from './real-world-context.mjs';
import {enqueueAgencyDecision,processAgencyJob,agencyReply} from './character-agency.mjs';
export async function classifyBusinessAction(user,contact,body,operationKeyValue){
 if(contact.kind!=='internal'||!/\b(hire|recruit|fire|terminate|dismiss|expense|spend|pay|approve|contract|assign|delegate|investigation|investigate)\b/i.test(body))return null;
 const [existing]=await sql("SELECT * FROM character_decision_records WHERE user_id=$1 AND contact_id=$2 AND operation_key=$3",[user.id,contact.id,'chairman-message:'+operationKeyValue+':'+contact.id]);
 if(existing)return {clarification:agencyReply(await processAgencyJob(user.id,existing.id)||existing)};
 const [companies,employees,contracts,executives]=await Promise.all([
  sql('SELECT id,name,sector FROM companies WHERE user_id=$1 AND disposed_at IS NULL',[user.id]),
  sql("SELECT e.id,p.name,e.job_title,e.status FROM employment_records e JOIN contacts p ON p.id=e.contact_id AND p.user_id=e.user_id WHERE e.user_id=$1 AND e.status='active'",[user.id]),
  sql("SELECT id,title,counterparty,status,value FROM business_contracts WHERE user_id=$1 AND status='draft'",[user.id]),
  sql("SELECT id,name,title,company FROM contacts WHERE user_id=$1 AND kind='internal'",[user.id])
 ]);
 const externalContext=await realWorldDecisionContext(user.id,12);
 const parsed=await ask(
  'You are a strict business-action intent parser for a fictional company simulation. Classify only the explicit request, without judging its merits; a subsequent character decision considers external intelligence and professional or moral concerns. Return JSON only: {"actionType":"expense|hire|fire|activate-contract|assign-task|none","title":"","reason":"","payload":{},"clarification":""}. Create an action only when the Chairman clearly instructs the executive to initiate a real action now, not when discussing a hypothetical, asking a question or exploring options. Never invent identifiers, salary, amount, names, companies or terms. Use only supplied IDs. If required details are missing, set actionType to none and ask one concise clarification. Never execute anything; the result is only a candidate instruction to be considered independently by the executive in a subsequent decision. Do not decide whether they accept or refuse; classify the requested action and its explicit terms.',
  JSON.stringify({chairmanMessage:body,requestingExecutive:{name:contact.name,title:contact.title},companies,activeEmployees:employees,draftContracts:contracts,internalExecutives:executives,realWorldContext:externalContext,allowedPayloads:{
   expense:{companyId:'existing company id',amount:'positive decimal string',description:'reason'},
   hire:{companyId:'existing company id',name:'candidate name',title:'role',salary:'annual salary decimal string'},
   fire:{employmentId:'active employment record id',reason:'documented reason'},
   'activate-contract':{contractId:'draft contract id',reason:'approval reason'},
   'assign-task':{companyId:'existing company id or omitted',assigneeId:'internal contact id',title:'task title',detail:'instructions',taskType:'valid task type'}
  }}),
  {json:true,fallback:null}
 );
 if(!parsed||typeof parsed!=='object'){const error=Error('Business instruction classification unavailable');error.code='AI_INTENT_UNAVAILABLE';throw error;}
 if(typeof parsed.clarification==='string'&&parsed.clarification.trim())return {clarification:parsed.clarification.trim().slice(0,300)};
 const allowed=['expense','hire','fire','activate-contract','assign-task'];
 if(!allowed.includes(parsed.actionType))return null;
 const [world]=await sql('SELECT id FROM worlds WHERE user_id=$1',[user.id]);
 if(!world)return null;
 const record=await transaction(q=>enqueueAgencyDecision(q,{userId:user.id,worldId:world.id,contactId:contact.id,sourceType:'chairman-message',sourceId:operationKeyValue,evidence:{instruction:body,requestedAction:{actionType:parsed.actionType,title:parsed.title,reason:parsed.reason,payload:parsed.payload||{}}}}));
 if(!record)return {clarification:'I could not record that instruction. No action has been executed.'};
 const outcome=await processAgencyJob(user.id,record.id);
 return {clarification:agencyReply(outcome||record)};
}
