import {useEffect,useRef,useState} from 'react';
import {collectValues,initialValues,missingRequired} from './sheet-fields.js';
import styles from './sheet.module.css';

function Field({field,value,onChange,autoFocus}){
  const common={id:'sheet-'+field.name,value,onChange:e=>onChange(field.name,e.target.value),autoFocus,required:!!field.required};
  if(field.type==='textarea')return <textarea {...common} rows={3} className={styles.input}/>;
  if(field.type==='select')return <select {...common} className={styles.input}>{field.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>;
  if(field.type==='datetime')return <input {...common} type="datetime-local" className={styles.input}/>;
  if(field.type==='money'||field.type==='number')return <input {...common} type="text" inputMode="decimal" className={styles.input}/>;
  return <input {...common} type="text" className={styles.input}/>;
}

function FormSheet({request,onSubmit,onCancel}){
  const fields=request.fields||[];
  const [values,setValues]=useState(()=>initialValues(fields));
  const missing=missingRequired(fields,values);
  const change=(name,value)=>setValues(v=>({...v,[name]:value}));
  return <form className={styles.body} onSubmit={e=>{e.preventDefault();if(!missing.length)onSubmit(collectValues(fields,values));}}>
    {request.message&&<p className={styles.message}>{request.message}</p>}
    {fields.map((field,i)=><label key={field.name} className={styles.field} htmlFor={'sheet-'+field.name}>
      <span className={styles.label}>{field.label}{field.required?'':' (optional)'}</span>
      <Field field={field} value={values[field.name]} onChange={change} autoFocus={i===0}/>
      {field.hint&&<span className={styles.hint}>{field.hint}</span>}
    </label>)}
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
      <button type="submit" className={styles.primary} disabled={missing.length>0}>{request.confirmLabel||'Save'}</button>
    </div>
  </form>;
}

function ConfirmSheet({request,onSubmit,onCancel}){
  return <div className={styles.body}>
    {request.message&&<p className={styles.message}>{request.message}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} onClick={onCancel}>{request.cancelLabel||'Cancel'}</button>
      <button type="button" className={styles.primary} onClick={()=>onSubmit(true)} autoFocus>{request.confirmLabel||'Continue'}</button>
    </div>
  </div>;
}

/** Renders the open sheet, if any, over the bottom of the phone screen. */
export function SheetHost({controller}){
  const {request,submit,cancel}=controller;
  const panel=useRef(null);
  useEffect(()=>{
    if(!request)return undefined;
    const onKey=e=>{if(e.key==='Escape'){e.stopPropagation();cancel();}};
    const node=panel.current;
    node?.addEventListener('keydown',onKey);
    return()=>node?.removeEventListener('keydown',onKey);
  },[request,cancel]);
  if(!request)return null;
  const Body=request.kind==='confirm'?ConfirmSheet:FormSheet;
  return <div className={styles.scrim} onClick={e=>{if(e.target===e.currentTarget)cancel();}}>
    <div ref={panel} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <span className={styles.handle} aria-hidden="true"/>
      <h2 id="sheet-title" className={styles.title}>{request.title}</h2>
      <Body key={request.id} request={request} onSubmit={submit} onCancel={cancel}/>
    </div>
  </div>;
}
