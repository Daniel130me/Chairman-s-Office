import {one,transaction,uid} from '../backend/src/db.mjs';
import {describeSchedule,normalizeChairmanMessage} from './vapi-tool-results.mjs';
import {scheduleExecutiveCall} from './call-workflow.mjs';
import {verifyVapiActionToken} from './vapi-action-token.mjs';
import {parseCallIntent} from './executive-intents.mjs';
import {validateActionPayload} from './action-requests.mjs';
import {enqueueAgencyDecision,agencyReply} from './character-agency.mjs';
import {startColleagueCall} from './colleague-calls.mjs';
import {handoffFromCall} from './chairman-handoffs.mjs';

function objectArguments(value){
  if(typeof value==='string'){
    try{value=JSON.parse(value);}catch{return {};}
  }
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
}

function toolCalls(message){
  if(Array.isArray(message?.toolCallList)&&message.toolCallList.length)return message.toolCallList;
  if(Array.isArray(message?.toolWithToolCallList))return message.toolWithToolCallList.map(x=>x.toolCall||x);
  if(Array.isArray(message?.toolCallList))return message.toolCallList;
  return [];
}

export async function handleVapiTools(request){
  let payload;
  try{payload=await request.json();}catch{
    return Response.json({results:[]});
  }

  const message=payload?.message||payload;
  if(message?.type!=='tool-calls')return Response.json({results:[]});

  const calls=toolCalls(message);
  console.info('[Vapi tools] tool-calls received',{count:calls.length,names:calls.map(item=>item?.function?.name||item?.name||item?.toolCall?.function?.name||'unknown')});
  const results=[];
  for(const item of calls){
    const toolCallId=item?.id||item?.toolCall?.id;
    if(!toolCallId)continue;
    const fn=item?.function||item?.toolCall?.function||{};
    const name=fn.name||item?.name;
    const args={...objectArguments(fn.arguments??fn.parameters??item?.arguments),...objectArguments(item?.parameters)};

    try{
      if(name==='send_chairman_message'){
        const claims=verifyVapiActionToken(args.action_token);
        const call=await one("SELECT id,user_id,world_id,contact_id FROM calls WHERE id=$1 AND user_id=$2 AND status='active'",[claims.callId,claims.userId]);
        if(!call||call.contact_id!==claims.sourceContactId)throw new Error('This call session has ended. Please start a new call.');
        const body=normalizeChairmanMessage(args.body);
        const messageKey=call.id;
        const contact=await one('SELECT id,name,title FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3',[call.contact_id,call.user_id,call.world_id]);
        if(!contact)throw new Error('The executive contact is no longer available.');
        const saved=await transaction(async q=>{
          const [active]=await q("SELECT id FROM calls WHERE id=$1 AND user_id=$2 AND contact_id=$3 AND status='active' FOR UPDATE",[call.id,call.user_id,call.contact_id]);
          if(!active)throw new Error('The call has ended. I could not send the message.');
          const [prior]=await q('SELECT id,contact_id FROM messages WHERE user_id=$1 AND (client_message_key=$2 OR source_call_id=$2) LIMIT 1 FOR UPDATE',[call.user_id,messageKey]);
          if(prior){
            if(prior.contact_id!==call.contact_id)throw new Error('This message action key has already been used.');
            return {id:prior.id,alreadySent:true};
          }
          const [inserted]=await q("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body,source_call_id,client_message_key) VALUES($1,$2,$3,$4,'incoming','chat',$5,$6,$6) ON CONFLICT DO NOTHING RETURNING id",[uid(),call.user_id,call.world_id,call.contact_id,body,messageKey]);
          if(!inserted){
            const [existing]=await q('SELECT id,contact_id FROM messages WHERE user_id=$1 AND (client_message_key=$2 OR source_call_id=$2) LIMIT 1',[call.user_id,messageKey]);
            if(!existing||existing.contact_id!==call.contact_id)throw new Error('The message could not be saved safely. Please try again.');
            return {id:existing.id,alreadySent:true};
          }
          await q('UPDATE contacts SET last_contact_at=now() WHERE id=$1 AND user_id=$2',[call.contact_id,call.user_id]);
          await q("INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,'executive-message-sent',$5,$6)",[uid(),call.user_id,call.world_id,call.contact_id,'Message from '+contact.name,contact.name+' sent a text message to the Chairman’s Messages app.']);
          return {id:inserted.id,alreadySent:false};
        });
        results.push({toolCallId,result:saved.alreadySent
          ?'Done earlier: that text was already sent to the Chairman, so nothing new was sent. Tell him naturally that you already sent it; do not mention apps or systems.'
          :'Done: the text is now in the Chairman’s messages from you. Tell him naturally, for example that you have just texted it to him. Do not mention apps, systems or SMS.'});
        continue;
      }
      if(name==='propose_business_action'){
        const claims=verifyVapiActionToken(args.action_token);
        const call=await one("SELECT id,user_id,world_id,contact_id FROM calls WHERE id=$1 AND user_id=$2 AND status='active'",[claims.callId,claims.userId]);
        if(!call||call.contact_id!==claims.sourceContactId)throw new Error('This call session has ended. Please start a new call.');
        const user=await one('SELECT id,name FROM users WHERE id=$1',[call.user_id]);
        const actionType=String(args.action_type||''),title=String(args.title||'').trim().slice(0,140),reason=String(args.reason||'').trim().slice(0,700);
        if(!['expense','hire','fire','activate-contract','assign-task'].includes(actionType)||!title||!reason)throw Error('Provide a supported action, title and reason.');
        const record=await transaction(async q=>{
          const [active]=await q("SELECT id FROM calls WHERE id=$1 AND user_id=$2 AND world_id=$3 AND contact_id=$4 AND status='active' FOR UPDATE",[call.id,call.user_id,call.world_id,call.contact_id]);if(!active)throw Error('Call ended.');
          const [actor]=await q("SELECT id FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3 AND kind='internal'",[call.contact_id,call.user_id,call.world_id]);if(!actor)throw Error('Only an internal executive can propose this action.');
          const payload=await validateActionPayload(q,user,actionType,{...objectArguments(args.payload),...(['fire','activate-contract'].includes(actionType)?{reason}: {})});
          return enqueueAgencyDecision(q,{userId:call.user_id,worldId:call.world_id,contactId:call.contact_id,sourceType:'chairman-message',sourceId:'vapi:'+call.id+':'+toolCallId,evidence:{voiceToolProposal:true,callId:call.id,instruction:reason,requestedAction:{actionType,title,reason,payload}}});
        });
        if(!record)throw Error('The voice proposal could not be recorded.');
        results.push({toolCallId,result:record.status==='pending'||record.status==='processing'?'The proposal is recorded for independent character review. No business action or approval has been executed or submitted yet. Follow its status in Approvals.':agencyReply(record)});
        continue;
      }
      if(name==='arrange_colleague_call'){
        const claims=verifyVapiActionToken(args.action_token);
        const call=await one("SELECT id,user_id,world_id,contact_id FROM calls WHERE id=$1 AND user_id=$2 AND status='active'",[claims.callId,claims.userId]);
        if(!call||call.contact_id!==claims.sourceContactId)throw new Error('This call session has ended. Please start a new call.');
        const result=await startColleagueCall({
          userId:call.user_id,worldId:call.world_id,callerId:call.contact_id,
          recipientLabel:String(args.recipient||'').trim(),
          reason:String(args.reason||'').trim(),
          reportToChairman:args.report_back===true,
          operationKey:'vapi-colleague:'+call.id+':'+toolCallId
        });
        results.push({toolCallId,result:'A persistent in-app colleague call from '+result.caller.name+' to '+result.recipient.name+' has been queued. The call and transcript will appear in Messages. '+(args.report_back===true?'After it completes, '+result.caller.name+' will send the Chairman a report and place an incoming callback.':'No callback was requested.')+' This is not an external PSTN call.'});
        continue;
      }
      if(name==='delegate_work'){
        const claims=verifyVapiActionToken(args.action_token);
        const call=await one("SELECT id,user_id,world_id,contact_id FROM calls WHERE id=$1 AND user_id=$2 AND status='active'",[claims.callId,claims.userId]);
        if(!call||call.contact_id!==claims.sourceContactId)throw new Error('This call session has ended. Please start a new call.');
        const task=String(args.task||'').trim();
        if(task.length<3)throw new Error('Ask the Chairman what exactly he wants done.');
        const minutes=Number(args.report_in_minutes);
        const {assignee,counterpart}=await handoffFromCall({
          call,assigneeLabel:String(args.assignee||'').trim(),counterpartLabel:String(args.counterpart||'').trim(),
          task,reportBack:args.report_back!==false,reportInMinutes:Number.isInteger(minutes)?minutes:null,toolCallId
        });
        const self=assignee.id===call.contact_id;
        results.push({toolCallId,result:(self?'It is now yours to handle':'It is now with '+assignee.name+', '+assignee.title)
          +(counterpart?', who will speak with '+counterpart.name:'')
          +(args.report_back===false?'.':(self?', and you will report back to him with what you find.':', who will report back to him directly.'))
          +' Confirm it naturally in a few words. Do not say it is already done and do not promise a specific time. Do not mention apps or systems.'});
        continue;
      }
      if(name!=='arrange_internal_call')throw new Error('This executive action is not available.');
      const claims=verifyVapiActionToken(args.action_token);
      const call=await one(
        "SELECT id,user_id,world_id,contact_id FROM calls WHERE id=$1 AND user_id=$2 AND status='active'",
        [claims.callId,claims.userId]
      );
      if(!call||call.contact_id!==claims.sourceContactId)throw new Error('This call session has ended. Please start a new call.');

      const recipient=typeof args.recipient==='string'?args.recipient.trim().slice(0,100):'';
      const reason=typeof args.reason==='string'?args.reason.slice(0,240):'';
      const detected=parseCallIntent(reason);
      if(detected?.clarification){
        results.push({toolCallId,result:detected.clarification});
        continue;
      }

      let delaySeconds;
      if(args.delaySeconds===undefined||args.delaySeconds===null){
        if(detected&&Number.isInteger(detected.delaySeconds))delaySeconds=detected.delaySeconds;
        else if(!recipient&&!/\b(now|immediately|right away|as soon as (?:this call )?ends)\b/i.test(reason)){
          results.push({toolCallId,result:'Please ask the Chairman when he would like you to call him back. No callback has been scheduled yet.'});
          continue;
        }else if(recipient&&/\b(later|soon|in a while|after lunch|this afternoon|tonight|tomorrow|at\s+\d)\b/i.test(reason)){
          results.push({toolCallId,result:'Please ask the Chairman for a precise time. No call has been scheduled yet.'});
          continue;
        }else delaySeconds=0;
      }else delaySeconds=Number(args.delaySeconds);

      if(!Number.isInteger(delaySeconds)||delaySeconds<0||delaySeconds>86400){
        throw new Error('Choose a callback time between now and 24 hours from now.');
      }

      const action=await scheduleExecutiveCall({
        userId:call.user_id,
        worldId:call.world_id,
        recipient:recipient||null,
        defaultContactId:claims.sourceContactId,
        delaySeconds,
        kind:recipient?'delegated-call':'assistant-callback',
        actionKey:claims.callId+':'+(recipient.toLowerCase()||'current-executive')+':'+delaySeconds,
        reason
      });
      results.push({toolCallId,result:describeSchedule(action,{selfCallback:!recipient})});
    }catch(error){
      console.error('[Vapi tools] tool execution failed',{name,toolCallId,error:String(error?.message||error).slice(0,240)});
      results.push({
        toolCallId,
        error:'I could not complete that action. '+String(error?.message||'Please try again.').replace(/[\r\n]+/g,' ').slice(0,350)
      });
    }
  }

  return Response.json({results});
}
