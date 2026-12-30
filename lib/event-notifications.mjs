import {chairmanPushKinds} from './chairman-visibility.mjs';
const notifications=Object.freeze({
 'dispute-installment-overdue':{title:'Settlement installment overdue',body:'Review the recorded payment agreement in Operations.',target:'operations'},
 'supplier-rfq-response':{title:'Supplier quotation response',body:'Review the supplier offer in Inventory.',target:'inventory'},
 'travel-rebooking-proposed':{title:'Replacement itinerary proposal',body:'Review the proposed replacement booking and fee in Travel.',target:'travel'},
 'mail-received':{title:'New mail',body:'A report has arrived in your inbox.',target:'mail'},
 'notification-test':{title:'Executive notification test',body:'Your office has sent a test alert.',target:'activity'},
 'notification-device-test':{title:'Executive notification test',body:'Your office has sent a test alert to this device.',target:'activity'},
 'call-recovered':{title:'Interrupted call recovered',body:'Saved call history is available in the Phone app.',target:'phone'},
 'travel-disruption':{title:'Travel itinerary needs attention',body:'Review a recorded itinerary issue in Travel.',target:'travel'},
 'travel-concierge-ready':{title:'Concierge brief ready',body:'Your travel options are available for review.',target:'travel'},
 'travel-disruption-resolved':{title:'Travel disruption resolved',body:'Review the recorded resolution in Travel.',target:'travel'},
 'supplier-delivery-overdue':{title:'Supplier delivery overdue',body:'Review the outstanding purchase order.',target:'inventory'},
 'contract-obligation-breached':{title:'Contract deadline missed',body:'Review outstanding obligations in Operations.',target:'operations'},
 'commercial-dispute-opened':{title:'Commercial dispute',body:'A commercial dispute requires review.',target:'operations'},
 'loan-covenant-breached':{title:'Financing covenant breached',body:'Review the recorded loan conditions.',target:'loans'},
  'colleague-message':{title:'New business message',body:'A colleague sent you a business update. Open Chairman’s Office to reply.',target:'messages'},
 'chairman-group-message':{title:'Internal conversation updated',body:'A colleague has responded in one of your group conversations.',target:'messages'},
 'colleague-call-requested':{title:'Executive call arranged',body:'An executive has started arranging a colleague-to-colleague call.',target:'messages'},
 'colleague-call-missed':{title:'Colleague call missed',body:'A requested executive call was not answered. Review the transcript or follow-up in Messages.',target:'messages'},
 'colleague-call-failed':{title:'Colleague call could not be completed',body:'An executive call could not be completed. Review Messages for the report.',target:'messages'},
 'executive-message-received':{title:'New executive message',body:'An executive has replied in your Messages app.',target:'messages'},
 'executive-email-received':{title:'New executive email',body:'An executive has sent business correspondence. Open Mail to review it.',target:'mail'},
 'meeting-proposal-received':{title:'Meeting proposal needs your attention',body:'An executive has proposed a meeting. Open Calendar to coordinate it.',target:'calendar'},
 'calendar-invitation-created':{title:'Calendar invitation confirmed',body:'A meeting has been added to your executive calendar.',target:'calendar'},
 'calendar-hold-created':{title:'Tentative calendar hold',body:'A proposed meeting time is being coordinated.',target:'calendar'},
 'colleague-call-reported':{title:'Executive call report ready',body:'A colleague has completed a call and reported back to you.',target:'messages'},
 'colleague-call-completed':{title:'Colleague call completed',body:'Review the recorded conversation in Messages.',target:'messages'},
 'colleague-call-declined':{title:'Colleague call declined',body:'A colleague could not complete the requested call. Review Messages.',target:'messages'},
 'news-digest':{title:'Market news update',body:'New external business reporting is available in your News app.',target:'news'},
 'real-world-signals-updated':{title:'External indicators updated',body:'New sourced economic, currency or weather indicators are available in Intelligence.',target:'intelligence'},
 'missed-call-message':{title:'New missed-call message',body:'Someone left you a message after an unanswered call.',target:'messages'},
 'character-consequence':{title:'Character performance development',body:'Review the evidence-backed outcome in Employees.',target:'employees'},
 'character-decision':{title:'Independent character decision',body:'Review the recorded decision and its execution status in Approvals.',target:'approvals'},
 'approval-requested':{title:'Executive approval requested',body:'An executive is waiting for your decision.',target:'approvals'},
 'investigation-opened':{title:'Security or compliance alert',body:'A new investigation needs your attention.',target:'investigations'},
 'competitor-move':{title:'Competitor activity',body:'A competitor has made a move in your market.',target:'intelligence'},
 'task-completed':{title:'Executive task completed',body:'An assigned business task has been completed.',target:'activity'},
 'invoice-issued':{title:'Accounts update',body:'A company invoice has been issued.',target:'finance'},
 'contract-drafted':{title:'Contract ready for review',body:'A new commercial agreement is awaiting review.',target:'deals'},
 'meeting-reminder':{title:'Board meeting soon',body:'Your board meeting starts shortly. Open the Boardroom when you are ready.',target:'board'},
 'meeting-starting':{title:'Board meeting starting',body:'Your board is assembled in the Boardroom.',target:'board'},
 'board-vote-closed':{title:'Board vote concluded',body:'Review the recommendation and record your decision in the Boardroom.',target:'board'},
 'stakeholder-contact':{title:'Business network update',body:'A stakeholder has been in touch. Review your Messages or Activity.',target:'messages'},
 'supplier-quote':{title:'Supplier response',body:'A procurement supplier has responded to a reorder proposal.',target:'inventory'},
 'hr-proposal':{title:'HR proposal awaiting decision',body:'Review an employment proposal in your Employees app.',target:'employees'},
 'hr-review-completed':{title:'Employee review ready',body:'An evidence-based employee review is available.',target:'employees'},
 'employee-resignation-notice':{title:'Employee resignation notice',body:'An employee has submitted notice. Review the employment record.',target:'employees'},
 'employee-resigned':{title:'Employee departure',body:'An employee has completed their notice period.',target:'employees'},
 'employee-promoted':{title:'Employee promotion',body:'An approved promotion is now effective.',target:'employees'},
 'employee-hired':{title:'People update',body:'A new employee has joined one of your companies.',target:'employees'},
 'employee-terminated':{title:'People update',body:'An employment change has been recorded.',target:'employees'},
 'loan-disbursed':{title:'Financing update',body:'Company financing has been disbursed and recorded.',target:'loans'},
 'acquisition-completed':{title:'Acquisition update',body:'A company acquisition has been completed.',target:'acquisitions'},
 'grant-proposed':{title:'Foundation proposal',body:'A grant proposal needs your review and verification.',target:'giving'},
 'travel-refund':{title:'Travel refund recorded',body:'A confirmed travel refund has been posted.',target:'travel'},
 'travel-itinerary-changed':{title:'Itinerary changed',body:'Review your revised itinerary in Travel.',target:'travel'},
 'travel-booking-confirmed':{title:'Travel booking confirmed',body:'A travel booking has been confirmed in your office.',target:'travel'},
 'security-scenario-reported':{title:'Unverified security lead',body:'An unverified security lead needs review.',target:'security'},
 'security-review-ready':{title:'Security review ready',body:'An investigator has prepared evidence-based next steps.',target:'security'},
 'security-interview-completed':{title:'Security interview recorded',body:'An unverified witness statement is available for review.',target:'security'},
 'security-work-completed':{title:'Security review task completed',body:'A recorded investigation step is ready for review.',target:'security'},
 'security-evidence-corroborated':{title:'Evidence corroborated',body:'The Chairman recorded why an evidence item is considered corroborated.',target:'security'},
 'security-evidence-disputed':{title:'Evidence disputed',body:'The Chairman recorded why an evidence item is disputed.',target:'security'},
 'character-goal-created':{title:'Character agenda update',body:'A member of your world has developed an independent objective.',target:'intelligence'},
 'character-initiative-opened':{title:'Independent character initiative',body:'A character has started a conversation to pursue an independent objective.',target:'messages'},
 'character-goal-progress':{title:'Character goal progress',body:'A character has advanced an objective using recorded work.',target:'intelligence'},
 'character-goal-completed':{title:'Character goal completed',body:'A character completed an objective supported by recorded work.',target:'intelligence'},
 'security-incident-reported':{title:'Security incident reported',body:'A new incident report needs your review.',target:'security'},
 'security-incident-investigating':{title:'Investigation update',body:'A security investigation has been updated.',target:'security'},
 'security-incident-resolved':{title:'Incident resolved',body:'A security incident has been marked resolved.',target:'security'},
 'security-incident-false-alarm':{title:'Incident review completed',body:'An incident has been classified as a false alarm.',target:'security'},
 'purchase-order-drafted':{title:'Purchase proposal awaiting approval',body:'Review a recorded procurement proposal in your Inventory app.',target:'inventory'},
 'purchase-order-received':{title:'Inventory delivery recorded',body:'Goods have been received against a company purchase order.',target:'inventory'},
 'purchase-order-approved':{title:'Procurement approval',body:'A company purchase order has been approved.',target:'inventory'},
 'purchase-order-paid':{title:'Supplier payment recorded',body:'A purchase order payment has been recorded.',target:'inventory'},
 'payroll-paid':{title:'Payroll completed',body:'A company payroll run has been recorded.',target:'employees'},
 'loan-approved':{title:'Financing approved',body:'A company financing proposal has been approved.',target:'loans'},
 'loan-overdue':{title:'Overdue company financing',body:'An unpaid financing installment requires your attention.',target:'loans'},
  'loan-repayment':{title:'Loan repayment recorded',body:'A company loan repayment has been recorded.',target:'loans'},
 'acquisition-approved':{title:'Acquisition approved',body:'A proposed company acquisition has been approved.',target:'acquisitions'},
 'contract-active':{title:'Contract activated',body:'A commercial contract has become active.',target:'deals'},
 'contract-suspended':{title:'Contract performance suspended',body:'Review the documented commercial standstill in Operations.',target:'operations'},
 'contract-suspension-expired':{title:'Standstill review overdue',body:'A contract remains suspended. Record a supported decision in Operations.',target:'operations'},
 'contract-suspension-lifted':{title:'Contract performance resumed',body:'Review the revised deadlines and outstanding dispute in Operations.',target:'operations'}
});
// Updates the Chairman checks for himself: shown in the virtual phone's notification
// shade, never pushed to his real phone (frontend/src/shell/home-data.js).
export const IN_APP_ONLY_KINDS=Object.freeze(['news-digest','real-world-signals-updated']);
// Characters' private activity among themselves never notifies the Chairman.
export const pushEventKinds=Object.freeze(chairmanPushKinds(Object.keys(notifications)).filter(kind=>!IN_APP_ONLY_KINDS.includes(kind)));
export function notificationForEvent(kind){return notifications[kind]||null;}

// ---- What a notification says on the phone ----------------------------------------
// Like a normal phone: the person's name on top and what they actually said under it,
// or the update's own title and details. The fixed wording above is only the fallback
// for an update that carries no details of its own.

/** Updates that come from one person: shown under that person's name. */
const PERSON_KINDS=new Set(['executive-message-received','executive-email-received','stakeholder-contact','missed-call-message',
 'colleague-message','meeting-proposal-received','approval-requested']);
/** Lengths a phone shows before cutting a notification off. */
export const PUSH_TITLE_MAX=60,PUSH_BODY_MAX=160;

/** Plain one-line text: no markdown, no line breaks, no runs of spaces. */
function plain(value){
 return String(value??'').replace(/[*_`#>]+/g,'').replace(/\s+/g,' ').trim();
}
/** Cut at a word boundary with an ellipsis, so a notification never ends mid-word. */
export function clipText(value,max){
 const text=plain(value);
 if(text.length<=max)return text;
 const cut=text.slice(0,max-1),space=cut.lastIndexOf(' ');
 return (space>max*0.6?cut.slice(0,space):cut).replace(/[\s,.;:–-]+$/,'')+'…';
}
/** "Victor Sloane: Sure, 10am works" under Victor's name reads "Sure, 10am works". */
function withoutSpeaker(body,name){
 const prefix=name+':';
 return body.toLowerCase().startsWith(prefix.toLowerCase())?body.slice(prefix.length).trim():body;
}

/**
 * Title and text for one update's phone notification. Pure.
 * @param {{kind:string,title?:string,body?:string,contact_name?:string}} event
 * @returns {{title:string,body:string,target:string}|null} null for kinds that never notify
 */
export function pushNotification(event){
 const base=notifications[event?.kind];
 if(!base)return null;
 const name=plain(event.contact_name),title=plain(event.title),body=plain(event.body);
 let heading,text;
 if(name&&PERSON_KINDS.has(event.kind)){
  heading=name;
  text=withoutSpeaker(body,name)||title;
 }else if(name&&event.kind==='task-completed'&&title){
  // "Daniel Mercer · Finished: Payroll report" says more than "a report was filed".
  heading=name;
  text='Finished: '+title;
 }else if(event.kind==='mail-received'){
  // Mail: the sender on top, the subject under it.
  heading=title.replace(/^New mail\s*·\s*/i,'');
  text=body;
 }else{
  heading=title;
  text=body;
 }
 return {title:clipText(heading||base.title,PUSH_TITLE_MAX),body:clipText(text||base.body,PUSH_BODY_MAX),target:base.target};
}
