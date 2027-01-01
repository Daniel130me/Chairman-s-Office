import {useState} from 'react';
import {useDialogFocus} from '../useDialogFocus.js';
import {collectValues,initialValues,invalidFields,invalidMessage,missingRequired} from './sheet-fields.js';
import styles from './sheet.module.css';

function Field({field,value,onChange,autoFocus,invalid}){
  const common={id:'sheet-'+field.name,value,onChange:e=>onChange(field.name,e.target.value),autoFocus,required:!!field.required,'aria-invalid':invalid||undefined,'aria-describedby':invalid?'sheet-'+field.name+'-error':undefined};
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
  const invalid=invalidFields(fields,values);
  const blocked=missing.length>0||invalid.length>0;
  const change=(name,value)=>setValues(v=>({...v,[name]:value}));
  return <form className={styles.body} onSubmit={e=>{e.preventDefault();if(!blocked)onSubmit(collectValues(fields,values));}}>
    {request.message&&<p className={styles.message}>{request.message}</p>}
    {fields.map((field,i)=>{
      const isInvalid=invalid.includes(field.name);
      return <div key={field.name} className={styles.field}>
        <label className={styles.label} htmlFor={'sheet-'+field.name}>{field.label}{field.required?'':' (optional)'}</label>
        <Field field={field} value={values[field.name]} onChange={change} autoFocus={i===0} invalid={isInvalid}/>
        {isInvalid?<span id={'sheet-'+field.name+'-error'} className={styles.error} role="alert">{invalidMessage(field)}</span>:field.hint&&<span className={styles.hint}>{field.hint}</span>}
      </div>;
    })}
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
      <button type="submit" className={styles.primary} disabled={blocked}>{request.confirmLabel||'Save'}</button>
    </div>
  </form>;
}

function ConfirmSheet({request,onSubmit,onCancel}){
  return <div className={styles.body}>
    {request.message&&<p className={styles.message}>{request.message}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} onClick={onCancel}>{request.cancelLabel||'Cancel'}</button>
      <button type="button" className={request.danger?styles.danger:styles.primary} onClick={()=>onSubmit(true)} autoFocus>{request.confirmLabel||'Continue'}</button>
    </div>
  </div>;
}

/** One open sheet. Mounted per request, so focus moves in and back out each time. */
function SheetPanel({request,submit,cancel}){
  const panel=useDialogFocus(cancel);
  const Body=request.kind==='confirm'?ConfirmSheet:FormSheet;
  return <div className={styles.scrim} onClick={e=>{if(e.target===e.currentTarget)cancel();}}>
    <div ref={panel} tabIndex={-1} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <span className={styles.handle} aria-hidden="true"/>
      <h2 id="sheet-title" className={styles.title}>{request.title}</h2>
      <Body request={request} onSubmit={submit} onCancel={cancel}/>
    </div>
  </div>;
}

/** Renders the open sheet, if any, over the bottom of the phone screen. */
export function SheetHost({controller}){
  const {request,submit,cancel}=controller;
  if(!request)return null;
  return <SheetPanel key={request.id} request={request} submit={submit} cancel={cancel}/>;
}
