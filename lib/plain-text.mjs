// Converts Markdown-styled text into plain prose, the way a person would type it.
// Shared by the server (before character text is saved) and the PWA (when older
// records that already contain Markdown are displayed). Pure and dependency-free.

const FENCE=/^\s*(`{3,}|~{3,})[\w+-]*\s*$/;
const HEADING=/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const BULLET=/^(\s*)[-+*•]\s+(.+)$/;
const QUOTE=/^\s*>\s?/;
const RULE=/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE_ROW=/^\s*\|.*\|\s*$/;
const TABLE_SEPARATOR=/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;

// Inline emphasis patterns mirror the PWA rich-text tokenizer so the two never
// disagree about what counts as formatting. Single "*" or "_" only count when
// they wrap a word, so arithmetic such as "5 * 3" and snake_case survive.
function stripInline(line){
  return line
    .replace(/\[([^\]\n]+)\]\((?:[^)\n]+)\)/g,'$1')
    .replace(/`([^`\n]+)`/g,'$1')
    .replace(/\*\*([^*\n]+?)\*\*/g,'$1')
    .replace(/__([^_\n]+?)__/g,'$1')
    .replace(/~~([^~\n]+?)~~/g,'$1')
    .replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s).,;:!?]|$)/g,'$1$2')
    .replace(/(^|[\s(])_(?!\s)([^_\n]+?)_(?=[\s).,;:!?]|$)/g,'$1$2');
}

function tableRow(line){
  return line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim()).filter(Boolean).join(', ');
}

export function toPlainText(value){
  const lines=String(value??'').replace(/\r\n?/g,'\n').split('\n');
  const out=[];
  for(const raw of lines){
    if(FENCE.test(raw)||RULE.test(raw)||TABLE_SEPARATOR.test(raw))continue;
    let line=raw;
    const heading=HEADING.exec(line);
    if(heading)line=heading[1];
    else if(TABLE_ROW.test(line))line=tableRow(line);
    else{
      line=line.replace(QUOTE,'');
      const bullet=BULLET.exec(line);
      if(bullet)line=bullet[1]+bullet[2];
    }
    // Simple HTML formatting tags some providers emit; content is kept.
    line=line.replace(/<\/?(?:b|strong|i|em|u|br|p|span|h[1-6])\s*\/?>/gi,'');
    out.push(stripInline(line).replace(/[ \t]+$/,''));
  }
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
