/* Sherpa-ONNX browser streaming adapter. Runtime and model from the official
 * English WASM demo, pinned to an immutable upstream revision. */
const ROOT='https://huggingface.co/spaces/k2-fsa/web-assembly-asr-sherpa-onnx-en/resolve/6d17dc0b01eda25aaf0da49286edc9d1abe16305/';
let recognizer, stream, last='', failed=false;
function fail(error){if(failed)return;failed=true;postMessage({type:'error',message:String(error?.message||error).slice(0,200)});}
var Module={
 locateFile:(path)=>ROOT+path.split('/').pop(),
 setStatus:(status)=>postMessage({type:'status',message:String(status).slice(0,160)}),
 onAbort:fail,
 onRuntimeInitialized(){
  try{recognizer=createOnlineRecognizer(Module);stream=recognizer.createStream();postMessage({type:'ready'});}
  catch(e){fail(e);}
 }
};
self.onmessage=({data})=>{
 if(failed)return;
 try{
  if(data.type==='reset'&&stream){recognizer.reset(stream);last='';return;}
  if(data.type!=='audio'||!stream)return;
  stream.acceptWaveform(data.rate,new Float32Array(data.samples));
  while(recognizer.isReady(stream))recognizer.decode(stream);
  const text=String(recognizer.getResult(stream).text||'').trim();
  if(text!==last){last=text;postMessage({type:'partial',text,generation:data.generation});}
  if(recognizer.isEndpoint(stream)){
   if(text)postMessage({type:'final',text,generation:data.generation});
   recognizer.reset(stream);last='';
  }
  postMessage({type:'ack'});
 }catch(e){fail(e);}
};
try{importScripts(ROOT+'sherpa-onnx-asr.js',ROOT+'sherpa-onnx-wasm-main-asr.js');}catch(e){fail(e);}
