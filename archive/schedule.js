// SPDX-License-Identifier: GPL-3.0-or-later
// Quando un backup scade e quali copie restano (ADR 0012).

export function plusMonths(time,months){
 const date=new Date(time),day=date.getDate();
 date.setDate(1);date.setMonth(date.getMonth()+months);
 // Il 31 gennaio più un mese è l'ultimo giorno di febbraio.
 date.setDate(Math.min(day,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()));
 return date.getTime();
}

// Una data mancante o nel futuro vale come scaduta.
export function due(last,now,months){
 const time=Date.parse(last);
 return !(time<=now)||now>=plusMonths(time,months);
}

// versions: [{name, created, whole}]. Torna i nomi da conservare.
export function retained(versions,latest,copies=12){
 const month=v=>{const d=new Date(v.created);return d.getFullYear()*12+d.getMonth();};
 const newest=new Map();
 for(const v of [...versions].sort((a,b)=>a.created<b.created?1:-1))if(v.whole&&!newest.has(month(v)))newest.set(month(v),v.name);
 return new Set([...[...newest.values()].slice(0,copies),...versions.filter(v=>!v.whole||v.name===latest).map(v=>v.name)]);
}
