export function invitationExpiry(invite){const due=new Date(invite.due_at).getTime();return Number.isFinite(due)?due+(invite.kind==='welcome'?3600000:900000):0;}
export function invitationPush(invite,now=Date.now()){const expiresAt=invitationExpiry(invite);const ttl=Math.min(300,Math.floor((expiresAt-now)/1000));if(ttl<=0||invite.status!=='pending'||new Date(invite.due_at).getTime()>now)return null;// Like a phone: the caller on top, "Incoming call" and what it is about under it.
 const caller=String(invite.contact_name||'').trim().slice(0,60);
 const about=[invite.preview,invite.subject].map(v=>String(v||'').replace(/\s+/g,' ').trim()).find(v=>v&&v.toLowerCase()!=='incoming call')?.slice(0,100)||'';
 return {payload:{title:caller||'Incoming call',body:'Incoming call'+(about?' · '+about:''),inviteId:invite.id,target:'phone',expiresAt},ttl};}
export function pushTargetEligible(event,subscription){return event.user_id===subscription.user_id&&(!['notification-test','notification-device-test'].includes(event.kind)||!!event.push_target_subscription_id)&&(!event.push_target_subscription_id||event.push_target_subscription_id===subscription.id);}
