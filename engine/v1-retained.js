// SPDX-License-Identifier: GPL-3.0-or-later
// I file _retained_ della v1: dopo aver cancellato una notte, del file condiviso restano solo le parti già interpretate.
// La migrazione le riunisce in un documento per originale, che il lettore riconosce dal contenuto (ADR 0008).
const MARK='{"sleepGuardianV1":1,"parts":';

export const isRetained=buffer=>new TextDecoder().decode(new Uint8Array(buffer,0,Math.min(MARK.length,buffer.byteLength)))===MARK;
// parts: i documenti JSON della v1, così come sono.
export const retainedDocument=parts=>MARK+'['+parts.join(',')+']}';

// I vettori come li scrive la v1: null vale "nessun valore".
const vectors=(key,value)=>{
 if(value?.__float)return Float64Array.from(value.__float,v=>v??NaN);
 if(value?.__int8!==undefined)return typeof value.__int8==='string'
  ?new Int8Array(Uint8Array.from(atob(value.__int8),c=>c.charCodeAt(0)).buffer):Int8Array.from(value.__int8);
 return value;
};

export const decodeVectors=value=>JSON.parse(JSON.stringify(value),vectors);

export function readRetained(buffer){
 const {parts}=JSON.parse(new TextDecoder().decode(buffer),vectors);
 const sorted=[...parts].sort((a,b)=>a.start-b.start),[first]=sorted;
 const events=sorted.flatMap(p=>p.events);
 if(first.summary){
  // Un record per giorno: i giorni tolti restano vuoti, senza Duration non fanno notte.
  const step=first.recordDuration*1000,at=p=>Math.round((p.start-first.start)/step);
  const records=Math.max(...sorted.map(p=>at(p)+p.records));
  const signals=new Map();
  for(const part of sorted)for(const s of part.signals){
   if(!signals.has(s.label))signals.set(s.label,{...s,start:first.start,values:new Float64Array(records*s.samplesPerRecord).fill(NaN)});
   signals.get(s.label).values.set(s.values,at(part)*s.samplesPerRecord);
  }
  return {...first,records,duration:records*first.recordDuration,signals:[...signals.values()],events};
 }
 const finish=Math.max(...sorted.map(p=>p.start+p.duration*1000));
 return {...first,duration:(finish-first.start)/1000,signals:sorted.flatMap(p=>p.signals),events,
  ...(first.vendor==='Philips'&&{sessions:sorted.flatMap(p=>p.sessions??[]),eventCoverage:sorted.flatMap(p=>p.eventCoverage??[])})};
}
