import {useState} from 'react';
import {useDialogFocus} from '../ui/useDialogFocus.js';
import {Search,X} from 'lucide-react';
import {APPS} from '../apps/registry.js';
import {AppIcon} from './AppIcon.jsx';
import styles from './shell.module.css';

/** Every app, searchable by name. */
export function AppDrawer({badges,chiefName,chiefLabel,onOpenApp,onClose}){
  const dialog=useDialogFocus(onClose);
  const [query,setQuery]=useState('');
  const needle=query.trim().toLowerCase();
  // The assistant's icon shows the chief of staff's name, so that name finds it too.
  const searchNames=app=>[app.name,app.short,app.id==='assistant'?chiefName:null].filter(Boolean);
  const visible=APPS.filter(app=>!needle||searchNames(app).some(name=>name.toLowerCase().includes(needle)));
  return <div ref={dialog} tabIndex={-1} className={styles.drawer} role="dialog" aria-modal="true" aria-label="All apps">
    <div className={styles.drawerHeader}>
      <h2 className={styles.drawerTitle}>Apps</h2>
      <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close apps"><X size={22}/></button>
    </div>
    <label className={styles.drawerSearch}><Search size={18} aria-hidden="true"/><span className={styles.srOnly}>Search apps</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search apps"/></label>
    <div className={styles.drawerGrid}>
      {visible.map(app=><AppIcon key={app.id} id={app.id} badge={badges[app.id]||0} label={app.id==='assistant'?chiefLabel:undefined} onOpen={onOpenApp}/>)}
    </div>
  </div>;
}
