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
export function renderParagraphs(root,text,{color=true,labels=true}={}) {
  root.replaceChildren();
  const paragraphs=splitParagraphs(text);
  paragraphs.forEach((part,index)=>{
    const section=document.createElement('section');
    section.className='wg-paragraph'+(color&&paragraphs.length>1?' wg-tone-'+(index===0?0:index===paragraphs.length-1?4:1+(index-1)%3):'');
    if(labels&&paragraphs.length>1){const label=document.createElement('small');label.className='wg-paragraph-label';label.textContent=paragraphLabel(index,paragraphs.length);section.append(label);}
    const p=document.createElement('p');p.textContent=part;section.append(p);root.append(section);
  });
}
