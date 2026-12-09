export function splitParagraphs(text) {
  const clean=String(text??'').replace(/\r\n?/g,'\n').trim();
  if(!clean)return [];
  const blocks=clean.split(/\n[\t ]*\n+/).map(s=>s.trim()).filter(Boolean);
  if(blocks.length>1)return blocks;
  const lines=clean.split('\n').map(s=>s.trim()).filter(Boolean);
  return [3,5].includes(lines.length)?lines:[clean];
}
export function wordCount(text) {
  return (String(text??'').match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]).length;
}
export function paragraphLabel(index,total) {
  if(total===3||total===5)return index===0?'Introduction':index===total-1?'Conclusion':`Body ${index}`;
  return `Paragraph ${index+1}`;
}
export function paragraphOffsets(text) {
  const raw=String(text??'').trim();
  // Map normalized paragraph boundaries back to the original UTF-16 offsets.
  const normalized=raw.replace(/\r\n?/g,'\n');
  const offsets=[];for(let i=0;i<raw.length;i++){offsets.push(i);if(raw[i]==='\r'&&raw[i+1]==='\n')i++;}
  offsets.push(raw.length);
  let cursor=0;
  return splitParagraphs(normalized).map(part=>{const at=normalized.indexOf(part,cursor);cursor=at+part.length;return {start:offsets[at],end:offsets[cursor],text:raw.slice(offsets[at],offsets[cursor])};});
}
export function renderParagraphs(root,text,{color=true,labels=true,ranges=[]}={}) {
  root.replaceChildren();
  const paragraphs=paragraphOffsets(text);
  const focus=globalThis.CopeakFocus;const marks=focus?.clean(ranges,String(text??'').trim())||[];
  paragraphs.forEach((part,index)=>{
    const section=document.createElement('section');
    section.className='wg-paragraph'+(color&&paragraphs.length>1?' wg-tone-'+(index===0?0:index===paragraphs.length-1?4:1+(index-1)%3):'');
    if(labels&&paragraphs.length>1){const label=document.createElement('small');label.className='wg-paragraph-label';label.textContent=paragraphLabel(index,paragraphs.length);section.append(label);}
    const p=document.createElement('p');let pos=part.start;for(const r of marks){const a=Math.max(part.start,r[0]),b=Math.min(part.end,r[1]);if(a>=b)continue;p.append(document.createTextNode(String(text).trim().slice(pos,a)));const span=document.createElement('span');focus.decorate(span,r);span.textContent=String(text).trim().slice(a,b);p.append(span);pos=b;}p.append(document.createTextNode(String(text).trim().slice(pos,part.end)));section.append(p);root.append(section);
  });
}
