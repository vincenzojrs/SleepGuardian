// SPDX-License-Identifier: GPL-3.0-or-later
// I giorni di calendario del grafico del Recap e la loro media mobile (SG-51).
const DAY=86400000,SPAN=14;

// rows: le notti in ordine di data. excluded: le date escluse. -> [{key,row|null,excluded,short}]
export function calendar(rows,excluded,hideShort=false){
 const byKey=new Map(rows.map(row=>[row.key,row])),out=new Set(excluded),keys=[...byKey.keys(),...out].sort();
 if(!keys.length)return [];
 const first=Date.parse(keys[0]);
 return Array.from({length:(Date.parse(keys.at(-1))-first)/DAY+1},(_,i)=>{
  const key=new Date(first+i*DAY).toISOString().slice(0,10),found=byKey.get(key)??null,short=hideShort&&found!==null&&found.usage<4;
  return {key,row:short?null:found,excluded:out.has(key),short};
 });
}

// Media dei 14 giorni fino a quello, null dove il giorno non ha valore. ratio(row) -> [sopra,sotto]: totale su totale.
export function rolling(days,value,ratio){
 const parts=days.map(({row})=>{
  const found=row&&value(row);
  return Number.isFinite(found)?ratio?ratio(row):[found,1]:null;
 });
 return parts.map((part,i)=>{
  if(!part)return null;
  let top=0,bottom=0;
  for(let j=Math.max(0,i-SPAN+1);j<=i;j++)if(parts[j]){top+=parts[j][0];bottom+=parts[j][1];}
  return top/bottom;
 });
}
