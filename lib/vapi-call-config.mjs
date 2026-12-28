// Builds the Vapi web-call settings for one call. Shared by the PWA and by
// scripts/validate-vapi-call.mjs, so the exact request the phone sends can be
// checked against Vapi's validation before release. Pure: no browser APIs.
//
// Two modes:
//  - voiceEngine 'own': Vapi carries audio only. Its model is replaced by our
//    custom-llm endpoint (/api/voice-llm/<call token>), which holds the prompt.
//    A different provider replaces Vapi's whole model object, so tools go here too.
//  - otherwise: the saved Vapi assistant carries the voice; our tools are appended
//    and the character prompt is always the system prompt. (Injecting it after the
//    call started let the dashboard assistant's own prompt speak first, so every
//    character opened as Amara with the dashboard's briefing.)
//    NON-STANDARD: Vapi only accepts a model override with provider and model, so
//    when NEXT_PUBLIC_VAPI_MODEL_PROVIDER / NEXT_PUBLIC_VAPI_MODEL are not set,
//    DEFAULT_VAPI_MODEL is used. Set them to the dashboard's model to keep it exact.

// Explicit per-character voices prevent the shared assistant voice leaking across identities.
const voiceProfiles={'Amara Okafor':'nova','Daniel Mercer':'onyx','Nadia Mensah':'shimmer','Julian Hart':'echo','Sophia Vale':'coral','Marcus Reid':'fable','Grace Okafor':'sage','Maya Okoye':'shimmer','Rafael Chen':'ash','Tunde Adebayo':'echo'};
const supportedVoices=new Set(['alloy','ash','ballad','coral','echo','fable','nova','onyx','sage','shimmer']);
export function characterVoice(contact){
 const configured=String(contact.voice_id||'').trim().toLowerCase();
 const fallback=voiceProfiles[contact.name]||['alloy','echo','fable','nova','onyx','shimmer'][Array.from(String(contact.name||'')).reduce((n,c)=>n+c.charCodeAt(0),0)%6];
 return {provider:'openai',voiceId:supportedVoices.has(configured)?configured:fallback};
}
// Used when the deployment does not name the dashboard model (see header note).
export const DEFAULT_VAPI_MODEL=Object.freeze({provider:'openai',model:'gpt-4o'});

const firstName=name=>String(name||'').replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i,'').split(/\s+/)[0];

export function voiceTools(origin){
  const toolUrl=origin+'/api/vapi/tools';
  const callTool={
    type:'function',async:false,
    function:{
      name:'arrange_internal_call',
      description:'Arrange an incoming in-app call from an executive to the Chairman, either immediately or after a requested delay. Use this when the Chairman asks a colleague to call him or asks you to call him back. This does not place a real-world phone call.',
      parameters:{type:'object',properties:{
        recipient:{type:'string',description:'The executive’s name or job title. Omit this for a callback from the current speaker.'},
        delaySeconds:{type:'integer',minimum:0,maximum:86400,description:'0 for an immediate call; otherwise the exact delay in seconds, for example 30 for 30 seconds.'},
        reason:{type:'string',maxLength:240,description:'What the call is about and the Chairman’s request, for example: The Chairman wants to discuss the Northstar Freight offer, call him now. Preserve timing words such as now, later, or in 30 seconds. The caller reads this to know why they are calling.'}
      },required:['reason'],additionalProperties:false}
    },
    server:{url:toolUrl},
    parameters:[{key:'action_token',value:'{{ actionToken }}'}],
    messages:[{type:'request-start',content:'Let me arrange that.'}]
  };
  const sendMessageTool={
    type:'function',async:false,
    function:{
      name:'send_chairman_message',
      description:'MANDATORY action: save a debrief, recap, summary, call notes or requested text from the current call into the Chairman’s Messages app. Invoke this immediately when the Chairman asks you to send or text something. Compose the complete message from verified facts. Do not read out the debrief instead of using this tool. Do not claim delivery unless this tool succeeds. This is an in-app message, not an SMS.',
      parameters:{type:'object',properties:{
        body:{type:'string',minLength:1,maxLength:3500,description:'The complete, polished message to save in the Chairman’s Office Messages app. Include only verified facts and clearly label any open questions or pending decisions.'}
      },required:['body'],additionalProperties:false}
    },
    server:{url:toolUrl},
    parameters:[{key:'action_token',value:'{{ actionToken }}'}],
    messages:[
      {type:'request-start',content:'Okay, sending that over to you now.'},
      {type:'request-complete',content:'Done, you should have it.'},
      {type:'request-failed',content:'Hmm, that didn’t go through. It hasn’t been sent.'}
    ]
  };
  const colleagueCallTool={
    type:'function',async:false,
    function:{
      name:'arrange_colleague_call',
      description:'Queue a persistent in-app call from you to another named executive or stakeholder in the Chairman’s Office directory. Use this when the Chairman asks you to call or speak with another person. If he asks you to report back or call him afterwards, set report_back=true.',
      parameters:{type:'object',properties:{
        recipient:{type:'string',minLength:1,maxLength:200,description:'Exact contact name or unique role from the executive directory.'},
        reason:{type:'string',minLength:3,maxLength:500,description:'What you must discuss, explain, confirm or negotiate with the recipient.'},
        report_back:{type:'boolean',description:'Set true if the Chairman wants a written report and an incoming callback from you after the colleague call.'}
      },required:['recipient','reason','report_back'],additionalProperties:false}
    },
    server:{url:toolUrl},
    parameters:[{key:'action_token',value:'{{ actionToken }}'}],
    messages:[
      {type:'request-start',content:'Okay, let me set that up.'},
      {type:'request-complete',content:'Right, I’ll give them a call.'},
      {type:'request-failed',content:'I couldn’t set that call up, so it hasn’t happened.'}
    ]
  };
  const businessTool={
          type:'function',async:false,function:{
            name:'propose_business_action',
            description:'Submit a consequential company action for the Chairman’s approval. Never execute it yourself. Supported action types are expense, hire, fire, activate-contract and assign-task.',
            parameters:{type:'object',properties:{
              action_type:{type:'string',enum:['expense','hire','fire','activate-contract','assign-task']},
              title:{type:'string'},reason:{type:'string'},
              payload:{type:'object',properties:{
                companyId:{type:'string'},amount:{type:'string'},description:{type:'string'},
                name:{type:'string'},title:{type:'string'},salary:{type:'string'},
                employmentId:{type:'string'},contractId:{type:'string'},
                assigneeId:{type:'string'},detail:{type:'string'},taskType:{type:'string'}
              },additionalProperties:false}
            },required:['action_type','title','reason','payload'],additionalProperties:false}
          },
          server:{url:toolUrl},
          parameters:[{key:'action_token',value:'{{ actionToken }}'}],
          messages:[{type:'request-start',content:'Okay, I’ll put that forward for your sign-off.'}]
        };
  const delegateTool={
    type:'function',async:false,
    function:{
      name:'delegate_work',
      description:'Hand work to someone so they own it and report back to the Chairman themselves. Use when the Chairman says things like: have the CFO look into this and get back to me; handle this and update me (assignee is you); tell Daniel to talk to the Helix people about their offer (counterpart is the outside person). Use arrange_internal_call instead when he only wants someone to phone him.',
      parameters:{type:'object',properties:{
        assignee:{type:'string',maxLength:200,description:'Name or job title of the person who will own it, from the directory. Omit it if the work is yours.'},
        task:{type:'string',minLength:3,maxLength:500,description:'What he wants done, in one plain sentence that says what the matter is.'},
        counterpart:{type:'string',maxLength:200,description:'An outside person from the directory the owner must speak with, if any.'},
        report_back:{type:'boolean',description:'False only if he says he does not need to hear back.'},
        report_in_minutes:{type:'integer',minimum:1,maximum:1440,description:'Only if he names when he wants the report, for example 10.'}
      },required:['task'],additionalProperties:false}
    },
    server:{url:toolUrl},
    parameters:[{key:'action_token',value:'{{ actionToken }}'}],
    messages:[{type:'request-start',content:'Okay.'}]
  };
  return [callTool,sendMessageTool,colleagueCallTool,businessTool,delegateTool];
}

/**
 * @param {{data:object,contact:{name:string,title:string,company:string},chairmanName?:string,
 *   origin:string,modelProvider?:string,modelName?:string}} input
 * @returns {{overrides:object,systemPrompt:string,injectSystemPrompt:boolean}}
 */
export function buildVapiCallConfig({data,contact,chairmanName,origin,modelProvider,modelName}){
  const systemPrompt=data.voicePrompt||data.context||'';
  const hasToken=Boolean(data.actionToken);
  const overrides={
    firstMessage:'Hello, '+firstName(contact.name)+' speaking.',
    ...(!contact.vapi_assistant_id?{voice:characterVoice(contact)}:{}),
    variableValues:{
      character_name:contact.name,character_title:contact.title,character_company:contact.company,
      chairman_name:chairmanName||'Chairman',executive_context:data.context||'',
      available_colleagues:(data.colleagues||[]).map(p=>p.name+' — '+p.title+' at '+p.company).join('; '),
      actionToken:data.actionToken||''
    }
  };
  const ownBrain=data.voiceEngine==='own'&&hasToken;
  if(ownBrain){
    overrides.model={provider:'custom-llm',url:origin+'/api/voice-llm/'+encodeURIComponent(data.actionToken),model:'chairmans-office-voice',
      messages:[{role:'system',content:'Instructions are supplied by the server.'}],tools:voiceTools(origin)};
    return {overrides,systemPrompt,injectSystemPrompt:false};
  }
  if(hasToken)overrides['tools:append']=voiceTools(origin);
  if(!systemPrompt)return {overrides,systemPrompt,injectSystemPrompt:false};
  // Provider and model only make sense together; half a setting falls back to the default pair.
  const chosen=modelProvider&&modelName?{provider:modelProvider,model:modelName}:DEFAULT_VAPI_MODEL;
  overrides.model={...chosen,messages:[{role:'system',content:systemPrompt}]};
  return {overrides,systemPrompt,injectSystemPrompt:false};
}
