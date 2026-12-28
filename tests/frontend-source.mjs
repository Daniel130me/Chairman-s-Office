// Helper for source-level tests: the phone UI is split across many modules under
// frontend/src, so checks that used to read App.jsx read every frontend module instead.
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const FRONTEND_ROOT=fileURLToPath(new URL('../frontend/src/',import.meta.url));
const SOURCE_FILE=/\.(jsx?|mjs)$/;

function listSources(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const path=join(dir,entry.name);
    if(entry.isDirectory())return listSources(path);
    return SOURCE_FILE.test(entry.name)?[path]:[];
  });
}

/** Every frontend source file joined in a stable (sorted) order. */
export function readFrontendSource(){
  return listSources(FRONTEND_ROOT).sort().map(path=>readFileSync(path,'utf8')).join('\n');
}

/**
 * Source with formatting whitespace removed around code punctuation, so a structure
 * check such as /page==='calendar-event'/ matches however the file is formatted.
 * Spaces between words (UI text, identifiers) are kept.
 */
export function compactCode(source){
  return source.replace(/\s*(===|!==|=>|&&|\|\||[=:{}()[\],;?<>+])\s*/g,'$1');
}
