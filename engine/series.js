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

// Il contributo di un giorno alla media: [sopra,sotto], o null se non ha valore.
function part(day,value,ratio){
 const found=day?.row&&value(day.row);
 return Number.isFinite(found)?ratio?ratio(day.row):[found,1]:null;
}
function total(parts){
 let top=0,bottom=0;
 for(const found of parts)if(found){top+=found[0];bottom+=found[1];}
 return bottom?top/bottom:null;
}

// Media dei giorni dati che hanno il valore. ratio(row) -> [sopra,sotto]: totale su totale.
export const mean=(days,value,ratio)=>total(days.map(day=>part(day,value,ratio)));

// Media dei 14 giorni fino a quello, null dove il giorno non ha valore.
export function rolling(days,value,ratio){
 const parts=days.map(day=>part(day,value,ratio));
 return parts.map((found,i)=>found&&total(parts.slice(Math.max(0,i-SPAN+1),i+1)));
}

// Le settimane da lunedì a domenica che toccano i giorni dati: fuori dall'archivio il giorno è null.
export function weeks(days){
 if(!days.length)return [];
 const before=(new Date(days[0].key).getUTCDay()+6)%7,all=[...Array(before).fill(null),...days];
 return Array.from({length:Math.ceil(all.length/7)},(_,i)=>Array.from({length:7},(_,d)=>all[i*7+d]??null));
}
