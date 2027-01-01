import {ChevronLeft} from 'lucide-react';
import {hapticTick} from './native-feel.js';
import styles from './shell.module.css';

/**
 * Android's three buttons: Recent apps, Home, Back. Always drawn, because some
 * phones (iPhone in particular) give an installed web app no back button of its own.
 * Each press gives a light haptic tick where the phone supports it.
 */
export function NavigationBar({onWallpaper,onRecents,onHome,onBack}){
  return <nav className={styles.navigationBar+' '+(onWallpaper?styles.navigationOnWallpaper:styles.navigationOnApp)} aria-label="Phone navigation">
    <button type="button" className={styles.navButton} onClick={()=>{hapticTick();onRecents();}} aria-label="Recent apps">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M8 6v12M12 6v12M16 6v12"/></svg>
    </button>
    <button type="button" className={styles.navButton} onClick={()=>{hapticTick();onHome();}} aria-label="Home"><span className={styles.homeGlyph}/></button>
    <button type="button" className={styles.navButton} onClick={()=>{hapticTick();onBack();}} aria-label="Back"><ChevronLeft size={24}/></button>
  </nav>;
}
