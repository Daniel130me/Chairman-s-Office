import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';

// In-app sheets that slide up from the bottom of the phone, replacing the browser's
// prompt() and confirm() boxes. Callers await an answer, just as they did before:
//   const answer = await ask({title, fields:[...]});   // object of values, or null if cancelled
//   const ok = await confirm({title, message});          // true or false
//   confirm({..., danger: true}) shows the confirm button in red, for destructive acts.
// Only one sheet is open at a time; opening another cancels the first.

const SheetContext=createContext(null);
export const SheetProvider=SheetContext.Provider;

export function useSheetController(){
  const [request,setRequest]=useState(null);
  const pending=useRef(null);

  const settle=useCallback(value=>{
    const current=pending.current;
    pending.current=null;
    setRequest(null);
    current?.resolve(value);
  },[]);

  const open=useCallback((kind,options,cancelValue)=>new Promise(resolve=>{
    pending.current?.resolve(pending.current.cancelValue);
    pending.current={resolve,cancelValue};
    setRequest({kind,...options,id:Date.now()+Math.random()});
  }),[]);

  const ask=useCallback(options=>open('form',options,null),[open]);
  const confirm=useCallback(options=>open('confirm',options,false),[open]);
  const cancel=useCallback(()=>settle(pending.current?.cancelValue??null),[settle]);

  // A sheet left open when the phone unmounts resolves as cancelled, so no caller waits forever.
  useEffect(()=>()=>{pending.current?.resolve(pending.current.cancelValue);pending.current=null;},[]);

  return {request,ask,confirm,submit:settle,cancel};
}

export function useSheet(){
  const sheet=useContext(SheetContext);
  if(!sheet)throw new Error('useSheet must be used inside the phone (SheetProvider missing)');
  return sheet;
}

/**
 * A one-field sheet that answers like window.prompt did: the entered text, or null
 * when cancelled. Lets single-question call sites keep their existing checks.
 */
export async function askText(ask,{title,label,defaultValue='',type='text',required=true,hint,confirmLabel}){
  const answer=await ask({title,fields:[{name:'value',label,type,defaultValue,required,hint}],confirmLabel});
  return answer?answer.value:null;
}
