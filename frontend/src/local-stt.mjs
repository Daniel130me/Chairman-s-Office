export const LOCAL_STT_KEY='co:speech-recognition:v1';
export function localSttPreference(storage){try{return storage?.getItem(LOCAL_STT_KEY)==='sherpa'?'sherpa':'vapi';}catch{return 'vapi';}}
export function setLocalSttPreference(storage,value){storage.setItem(LOCAL_STT_KEY,value==='sherpa'?'sherpa':'vapi');}
export function createLocalStt({onStatus=()=>{},onPartial=()=>{},onFinal=()=>{},onError=()=>{}}={}){
 let worker,context,media,source,node,gain,closed=false,ready=false,paused=true,pending=0,generation=0,loadTimer,resolveReady,rejectReady;
 const stop=()=>{if(closed)return;closed=true;clearTimeout(loadTimer);rejectReady?.(Error('Local recognition stopped'));worker?.terminate();if(node){node.onaudioprocess=null;node.disconnect();}source?.disconnect();gain?.disconnect();media?.getTracks().forEach(t=>t.stop());if(context)void context.close().catch(()=>{});};
 function fail(error){if(closed)return;const e=error instanceof Error?error:Error(String(error));rejectReady?.(e);stop();onError(e.message);}
 function prepare(){
  if(closed)return Promise.reject(Error('Local recognition stopped'));
  if(ready)return Promise.resolve();
  return new Promise((resolve,reject)=>{
   resolveReady=resolve;rejectReady=reject;
   try{
    worker=new Worker('/local-stt-worker.js');
    worker.onmessage=({data})=>{
     if(closed)return;
     if(data.type==='ready'){ready=true;clearTimeout(loadTimer);resolve();}
     else if(data.type==='status')onStatus(data.message);
     else if(data.type==='error')fail(Error(data.message));
     else if(data.type==='ack')pending=Math.max(0,pending-1);
     else if(!paused&&data.generation===generation&&data.type==='partial')onPartial(data.text);
     else if(!paused&&data.generation===generation&&data.type==='final')onFinal(data.text);
    };
    worker.onerror=()=>fail(Error('Local model could not load or decode audio'));
    loadTimer=setTimeout(()=>fail(Error('Model loading timed out. Check your connection and retry on Wi-Fi.')),180000);
   }catch(e){fail(e);}
  });
 }
 async function listen(){
  if(!ready||closed)throw Error('Local model is not ready');
  try{
   media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(closed){media.getTracks().forEach(t=>t.stop());return;}
   context=new AudioContext({sampleRate:16000});await context.resume();
   if(closed)return;
   source=context.createMediaStreamSource(media);node=context.createScriptProcessor(4096,1,1);gain=context.createGain();gain.gain.value=0;
   node.onaudioprocess=e=>{
    if(closed||paused)return;
    if(pending>=8){fail(Error('This device cannot transcribe fast enough. Switch to Vapi.'));return;}
    const samples=new Float32Array(e.inputBuffer.getChannelData(0));pending++;
    worker.postMessage({type:'audio',rate:context.sampleRate,generation,samples:samples.buffer},[samples.buffer]);
   };
   source.connect(node);node.connect(gain);gain.connect(context.destination);
   for(const t of media.getAudioTracks())t.addEventListener('ended',()=>fail(Error('Microphone disconnected')),{once:true});
  }catch(e){fail(e);throw e;}
 }
 function setPaused(value){if(closed||paused===!!value)return;paused=!!value;if(paused){generation++;worker?.postMessage({type:'reset'});onPartial('');}}
 return {prepare,listen,setPaused,stop};
}
