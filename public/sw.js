const CACHE='chairmans-office-v9';
const PUBLIC_SHELL=['/offline.html','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/manifest.webmanifest'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeId=value=>typeof value==='string'&&UUID.test(value)?value:null;
const safeTarget=value=>['activity','phone','messages','calendar','board','finance','documents','deals','intelligence','news','employees','operations','investigations','approvals','security','family','travel','giving','inventory','loans','acquisitions','mail','contacts','companies','assistant','settings'].includes(value)?value:'activity';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_SHELL)));});
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE_UPDATE'&&event.source?.url&&new URL(event.source.url).origin===self.location.origin)event.waitUntil(self.skipWaiting());});
self.addEventListener('activate',event=>{event.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('chairmans-office-')).map(k=>caches.delete(k))))]));});
const offline=async()=>{const cache=await caches.open(CACHE);return await cache.match('/offline.html')||new Response('Your office is temporarily unreachable. Private records are not stored in this offline page. Reconnect to see the latest activity.',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});};
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
 // HTML and private endpoints are network-only. Reuse the original navigation Request so
 // Chromium/Next receive the browser's real navigation headers and document semantics.
 if(event.request.mode==='navigate'){
  event.respondWith((async()=>{
   try{
    const response=await fetch(event.request,{cache:'no-store'});
    return [502,503,504].includes(response.status)?offline():response;
   }catch{return offline();}
  })());return;
 }
 if(!url.pathname.startsWith('/_next/static/')&&(!PUBLIC_SHELL.includes(url.pathname)||url.search))return;
 event.respondWith(caches.open(CACHE).then(async cache=>{const cached=await cache.match(event.request);if(cached)return cached;const response=await fetch(event.request);if(response.ok&&response.type==='basic'&&!/private|no-store/i.test(response.headers.get('Cache-Control')||''))try{await cache.put(event.request,response.clone());}catch{}return response;}).catch(()=>fetch(event.request)));
});
self.addEventListener('push',event=>{
 let data={};try{const parsed=event.data?.json();if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))data=parsed;}catch{}
 const inviteId=safeId(data.inviteId),eventId=safeId(data.eventId),target=safeTarget(data.target);
 const expiresAt=Number.isFinite(data.expiresAt)?data.expiresAt:null;
 const expired=!!inviteId&&(!expiresAt||Date.now()>=expiresAt);
 // Like a normal phone: who it is from on top, what they said underneath. The server
 // sends both (lib/event-notifications.mjs, lib/push-rules.mjs); the fixed wording is
 // only for an older server or an empty payload. A call that expired reads as missed.
 const text=(value,max)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
 const sentTitle=text(data.title,80),sentBody=text(data.body,200);
 const title=sentTitle||(inviteId?'Incoming call':"Chairman's Office");
 const body=expired?'Missed call':sentBody||(inviteId?'Incoming call':'Open your office to see what has arrived.');
 event.waitUntil(self.registration.showNotification(title,{body,icon:'/icon-192.png',badge:'/icon-192.png',tag:inviteId||eventId||'executive',renotify:!!inviteId&&!expired,requireInteraction:!!inviteId&&!expired,silent:false,...(inviteId&&!expired?{vibrate:[300,150,300,150,500]}:{}),actions:[{action:'open',title:inviteId&&!expired?'Answer':'Open'}],data:{inviteId:expired?null:inviteId,eventId,target:expired?'activity':target,expiresAt}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const data=event.notification.data||{},rawInvite=safeId(data.inviteId),expired=!!rawInvite&&(!Number.isFinite(data.expiresAt)||Date.now()>=data.expiresAt),inviteId=expired?null:rawInvite,eventId=safeId(data.eventId),target=expired?'activity':safeTarget(data.target);
 const url=new URL('/',self.location.origin);if(inviteId)url.searchParams.set('invite',inviteId);else{if(eventId)url.searchParams.set('event',eventId);url.searchParams.set('app',target);}
 event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const client=clients.find(c=>{try{return new URL(c.url).origin===self.location.origin&&new URL(c.url).pathname==='/';}catch{return false;}});
 if(client){try{
  await client.focus();
  const acknowledged=await new Promise(resolve=>{
   const channel=new MessageChannel();let done=false;
   const finish=value=>{if(done)return;done=true;clearTimeout(timer);channel.port1.close();resolve(value);};
   const timer=setTimeout(()=>finish(false),1200);
   channel.port1.onmessage=e=>finish(e.data?.type==='EXECUTIVE_REFRESH_ACK');
   try{client.postMessage({type:'EXECUTIVE_REFRESH',inviteId,eventId,target},[channel.port2]);}catch{finish(false);}
  });
  if(acknowledged)return;
 }catch{}}
 await self.clients.openWindow(url.href);})());
});
