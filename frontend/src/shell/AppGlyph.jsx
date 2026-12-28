import {appDefinition} from '../apps/registry.js';
import styles from './shell.module.css';

// One app's coloured icon tile, in the sizes the shell uses. Sizes live in
// shell.module.css so every surface (home, notifications, recent apps) stays in step.
const SIZES=Object.freeze({
  home:{className:'',iconSize:26,strokeWidth:2.1},
  notification:{className:styles.glyphNotification,iconSize:17,strokeWidth:2.2},
  recent:{className:styles.glyphRecent,iconSize:14,strokeWidth:2}
});

export function AppGlyph({id,size='home'}){
  const app=appDefinition(id);
  const Icon=app.icon;
  const {className,iconSize,strokeWidth}=SIZES[size]||SIZES.home;
  return <span className={styles.appIcon+(className?' '+className:'')} style={{background:app.color,color:app.glyph||'var(--text-on-dark)'}} aria-hidden="true">
    <Icon size={iconSize} strokeWidth={strokeWidth}/>
  </span>;
}
