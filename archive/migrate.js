// SPDX-License-Identifier: GPL-3.0-or-later
// Migrazione dalla v1 (ADR 0008): la pubblicazione si converte in un archivio di prova con le stesse operazioni
// dell'import, poi passa tutta insieme nell'archivio vero con la transazione del ripristino.
import {fill} from './folder.js';
import {fail,logicalPath} from './archive.js';
import {refs,pause} from './v1.js';
import {hex} from '../engine/polar-blocks.js';
import {isProperties} from '../engine/philips.js';
import {decodeVectors,retainedDocument} from '../engine/v1-retained.js';
import {isPhilips} from './reader.js';

export const V1='V1/';
const SHA=/^([0-9a-f]{64}):/;
const BATCH_FILES=16;
const BATCH_BYTES=32*1024*1024;
const logical=file=>file.logicalPath||file.path||file.name;
const json=value=>new Blob([JSON.stringify(value)],{type:'application/json'});

// Gli originali per percorso, ognuno con le sue versioni in ordine di import; i derivati riuniti per originale.
export async function originals(publication){
 const found=[],derived=new Map();
 for(const record of publication.records.files){
  if(record.derived){
   const blob=await publication.blob(record.blob);
   const name=record.name.replace(/(_retained_\d+\.json)+$/i,''),key=logical(record)+'|'+record.imported+'|'+name;
   if(!derived.has(key))derived.set(key,{path:logical(record),name:/\.\d{3}$|\.b\d\d$/i.test(name)?name:name+'.edf',imported:record.imported,parts:[]});
   derived.get(key).parts.push(await blob.text());
  }else{
   const expected=SHA.exec(record.id)?.[1];
   const ref=record.blob;
   const single=!ref?.__blobChunks&&!ref?.__deflateChunks&&typeof ref?.__ref==='string'&&!publication.unverified&&publication.verifiedBlobs?.has(ref.__ref);
   if(single&&expected&&expected!==ref.__ref)throw fail('DAMAGED',`Un originale della v1 non corrisponde alla sua impronta (${record.name}): non si migra niente.`);
   const blob=await publication.blob(ref);
   const sha256=single?ref.__ref:await hex(await blob.arrayBuffer());
   if(!single&&expected&&sha256!==expected)throw fail('DAMAGED',`Un originale della v1 non corrisponde alla sua impronta (${record.name}): non si migra niente.`);
   found.push({path:logical(record),name:record.name,imported:record.imported,sha256,file:new File([blob],record.name)});
  }
 }
 for(const {parts,...entry} of derived.values())found.push({...entry,file:new File([retainedDocument(parts)],entry.name)});
 return found.sort((a,b)=>a.imported-b.imported||(a.path<b.path?-1:1));
}

// La v1 salva solo il nome se si sceglie la cartella che contiene il file, il percorso intero se si sceglie la scheda.
// Se il nome ha un solo percorso intero, è lo stesso file: due versioni, e vale l'ultima importata.
function placed(entries){
 const full=new Map(),base=path=>path.split('/').at(-1).toUpperCase();
 for(const {path} of entries)if(path.includes('/'))full.set(base(path),(full.get(base(path))??new Map()).set(path.toUpperCase(),path));
 return entries.map(entry=>{
  const found=!entry.path.includes('/')&&full.get(base(entry.path));
  return found&&found.size===1?{...entry,path:[...found.values()][0]}:entry;
 });
}

// La scheda: un import per ogni versione in più di uno stesso percorso, come la v1 li ha ricevuti.
async function card(scratch,entries,onProgress){
 const rounds=[],seen=new Map(),shared=[];
 for(const entry of entries){
  if(!/\.(edf|tgt)$/i.test(entry.file.name)&&!isPhilips(entry.file.name))continue;
  // Senza PROP un file Philips non dice di quale apparecchio è: va in ogni import.
  if(isProperties(entry.file.name)){shared.push(entry);continue;}
  // Lo stesso percorso che userà l'import. Per Philips è quello intero, dentro la cartella dell'apparecchio.
  const path=isPhilips(entry.file.name)?entry.path.toUpperCase():logicalPath(entry.path),round=seen.get(path)??0;
  seen.set(path,round+1);
  (rounds[round]??=[]).push(entry);
 }
 const split=list=>{
  const batches=[];
  let batch=[],bytes=0;
  for(const entry of list){
   if(batch.length&&(batch.length>=BATCH_FILES||bytes+entry.file.size>BATCH_BYTES)){
    batches.push(batch);batch=[];bytes=0;
   }
   batch.push(entry);bytes+=entry.file.size;
  }
  if(batch.length)batches.push(batch);
  return batches;
 };
 const reasons=new Map();
 // L'import riporta il percorso da DATALOG o dalla cartella dell'apparecchio in giù.
 const tailOf=path=>[...reasons].find(([tail])=>('/'+path.toUpperCase()).endsWith('/'+tail))?.[1];
 const grouped=rounds.map(split),total=grouped.reduce((sum,b)=>sum+b.length,0);
 let done=0;
 for(const batches of grouped){
  // La v1 tiene un solo PROP anche se la scheda è stata scelta da cartelle diverse: vale pure alla radice.
  const loose=shared.map(entry=>({...entry,path:entry.file.name}));
  let carry=[];
  for(const batch of batches){
   await onProgress?.({phase:'import',done:done++,total});
   const current=[...carry,...batch];
   try{
    const result=await scratch.importSources([...current,...shared,...loose].map(({path,file})=>({path,file})));
    for(const {path,message} of result.errors)reasons.set(path.toUpperCase(),message);
    carry=[];
   }catch(e){
    if(e.code!=='NO_NIGHTS')throw e;
    for(const {path,message} of e.errors??[])reasons.set(path.toUpperCase(),message);
    carry=current.filter(entry=>!tailOf(entry.path));
   }
   await pause();
  }
 }
 return tailOf;
}

async function notes(scratch,publication,unconverted,keep){
 let notes=0,attachments=0;
 for(const marker of publication.records.markers){
  const media=[];
  for(const item of marker.media??[]){
   const blob=await publication.blob(item.blob);
   media.push(new File([blob],item.name,{type:blob.type}));
  }
  try{
   // Il server accetta solo identificativi UUID: un record ritoccato a mano ne riceve uno.
   const id=/^[0-9a-f-]{36}$/.test(marker.id)?marker.id:crypto.randomUUID();
   await scratch.saveAnnotation({id,night:marker.night,start:marker.time,end:marker.time,title:marker.title??'',text:marker.note??'',media},0);
   notes++;attachments+=media.length;
  }catch(e){
   unconverted.push({what:`Nota del ${marker.night}: ${marker.title||'senza titolo'}`,message:e.message});
   await keep(marker);
  }
  if(media.length)await pause();
 }
 return {notes,attachments};
}

async function recordings(scratch,publication,unconverted,keep){
 let polar=0,sensors=0;
 const linked=new Set(),channels=new Set();
 for(const record of publication.records.external){
  if(record.polar){
   const files=[new File([json(record.session)],'session.json')];
   for(const [name,ref] of Object.entries(record.blobs))files.push(new File([await publication.blob(ref)],name));
   try{
    // Qui la registrazione non dipende dalla notte: la seconda prenderebbe il posto della prima.
    const same=JSON.stringify([record.session.device_id||record.session.device_name,record.shift?.originalStartNs]);
    if(linked.has(same))throw Error('È la stessa registrazione di un\'altra notte: ne resta collegata una sola.');
    await scratch.importPolar(files,{zone:record.zone,clock:'follow',night:record.night});
    linked.add(same);polar++;
   }catch(e){
    unconverted.push({what:`Registrazione Polar del ${record.night}`,message:e.message});
    await keep(record);
   }
   await pause();
   continue;
  }
  try{
   const {channel,offset=0,ppm=0}=record;
   if(!channel?.segments?.length)throw Error('Il canale non ha dati.');
   const segments=decodeVectors(channel.segments);
   // Scarto e deriva applicati ai tempi, con la formula della v1 (alignChannel).
   const base=segments[0].start,scale=1+ppm/1e6,same=segments.every(s=>s.dt===segments[0].dt),rows=['timestamp_ms,value'];
   if(!(scale>0))throw Error('Deriva non valida.');
   for(const s of segments){
    const start=base+offset*1000+(s.start-base)*scale,step=s.dt*scale*1000;
    s.values.forEach((v,i)=>rows.push(`${start+i*step},${Number.isFinite(v)?v:''}`));
    // Senza frequenza la linea unirebbe due tratti: un valore assente li separa.
    if(!same)rows.push(`${start+s.values.length*step},`);
   }
   const text=rows.join('\n')+'\n';
   const digest=await hex(new TextEncoder().encode(text));
   // Il sensore si riconosce dal contenuto: il secondo prenderebbe il posto del primo.
   if(channels.has(digest))throw Error('È uguale al canale di un\'altra notte: ne resta collegato uno solo.');
   await scratch.importSensor([new File([text],record.id.replace(/[^\w.-]/g,'_')+'.csv')],
    {zone:'+00:00',rate:same?1/(segments[0].dt*scale):null,time:{column:'timestamp_ms',unit:'ms'},channels:[{column:'value',name:channel.label,unit:channel.unit??''}],night:record.night});
   channels.add(digest);sensors++;
  }catch(e){
   unconverted.push({what:`Canale esterno del ${record.night}`,message:e.message});
   await keep(record);
  }
  await pause();
 }
 return {polar,sensors};
}

// Glasgow e medie ricalcolati, contro quelli che la v1 aveva salvato. Si parte dai suoi: così si vede anche ciò che manca.
async function compare(scratch,publication){
 const differences=[],compared=new Set(),erased=new Set(publication.records.tombstones.map(t=>t.id));
 const nights=await scratch.listNights(),present=new Set(nights.map(n=>n.key));
 const labels=[...new Set(nights.flatMap(n=>n.channels))];
 const {rows}=await scratch.getTrend(undefined,labels.map(l=>'mean:'+l));
 await scratch.analyzeGlasgow(()=>{});
 const glasgow=new Map((await scratch.getGlasgow()).map(r=>[r.key,r]));
 const differ=(night,what,v1,now)=>{
  compared.add(night);
  if(!(typeof now==='number'&&Math.abs(v1-now)<=1e-6*Math.max(1,Math.abs(v1))))differences.push({night,what,v1,now:now??null});
 };
 for(const record of publication.records.analysis){
  const trend=record.id.startsWith('trend:'),night=trend?record.id.slice(6):record.id;
  if(!/^\d{4}-\d\d-\d\d$/.test(night)||erased.has(night))continue;
  if(!present.has(night)){
   if(!differences.some(d=>d.night===night&&d.v1===null))differences.push({night,what:'Notte mancante',v1:null,now:null});
   continue;
  }
  if(trend){
   for(const [label,values] of Object.entries(record.values??{}))
    if(Number.isFinite(values.all?.mean))differ(night,'Media '+label,values.all.mean,rows.find(r=>r.key===night)?.['mean:'+label]);
  }else if(record.result?.status==='ok')differ(night,'Glasgow',record.result.overall,glasgow.get(night)?.overall);
 }
 return {differences,compared:compared.size};
}

// scratch: un archivio vuoto, usa e getta. -> {report, extras:[{path,name,blob}], excluded:[chiavi]}
export async function convert(scratch,publication,{onProgress}={}){
 const unconverted=[],extras=new Map();
 const add=(path,blob)=>{
  let free=V1+path;
  for(let n=2;extras.has(free);n++)free=V1+path+'.'+n;
  extras.set(free,{path:free,name:free.split('/').at(-1),blob});
 };
 // Gli allegati di un record non convertito, come sono nella cartella: il record li cita per impronta.
 const keep=async record=>{
  for(const key of refs(record,new Set()))if(!extras.has(V1+'blobs/'+key))add('blobs/'+key,await publication.blob({__ref:key}));
 };

 const entries=placed(await originals(publication));
 const reason=await card(scratch,entries,onProgress);
 // Ciò che non è diventato un originale resta com'è, qualunque sia il motivo.
 const stored=new Set((await scratch.backend.sources()).map(s=>s.sha256));
 let kept=0;
 for(const entry of entries){
  const sha256=entry.sha256??await hex(await entry.file.arrayBuffer());
  if(stored.has(sha256)){kept++;continue;}
  add('files/'+entry.path,entry.file);
  // Un file della scheda che non è entrato si dice sempre, anche senza un motivo.
  if(/\.(edf|tgt)$/i.test(entry.file.name)||isPhilips(entry.file.name))unconverted.push({what:entry.path,message:reason(entry.path)??'Non importato.'});
 }
 await onProgress?.({phase:'records'});
 const written=await notes(scratch,publication,unconverted,keep);
 const linked=await recordings(scratch,publication,unconverted,keep);
 await onProgress?.({phase:'compare'});
 const {differences,compared}=await compare(scratch,publication);

 for(const store of ['analysis','preferences','tombstones','markers','external'])
  if(publication.records[store].length)add(store+'.json',json(publication.records[store]));
 const excluded=publication.records.tombstones.map(t=>t.id).sort(),out=new Set(excluded);
 return {extras:[...extras.values()],excluded,report:{
  nights:(await scratch.listNights()).map(n=>n.key).filter(k=>!out.has(k)),originals:kept,unverified:!!publication.unverified,...written,...linked,excluded,
  sleep:publication.records.analysis.filter(r=>r.id.startsWith('sleep:')).length,unconverted,differences,compared}};
}

// Passa tutto nell'archivio vero, che deve essere vuoto. Tutto o niente.
export async function transfer(backend,scratch,{extras,excluded},options){
 if((await backend.state()).revision)throw fail('NOT_EMPTY','Su questo dispositivo ci sono già dei dati: la migrazione vale solo per un archivio vuoto.');
 const state=await scratch.state(),held=new Map(extras.map(e=>[e.path,e.blob])),sources=await scratch.sources();
 const operation=crypto.randomUUID(),imported=Date.now();
 for(const [i,{path,name,blob}] of extras.entries())
  sources.push({operation,path,name,size:blob.size,sha256:await hex(await blob.arrayBuffer()),reader:'v1',imported:imported+i,revision:state.revision,keys:[]});
 // chunks: per fill, "il file c'è".
 const present=file=>({...file,chunks:[]});
 const annotations=(await scratch.annotations()).map(n=>({...n,media:n.media.map(present)}));
 const version={
  manifest:{state},
  load:(op,path,signal)=>held.has(path)?held.get(path).arrayBuffer():scratch.load(op,path,signal),
  media:sha256=>scratch.media(sha256)
 };
 const tables={catalog:await scratch.catalog(),sources:sources.map(present),glasgow:await scratch.glasgow(),polar:await scratch.polar(),annotations,excluded};
 const header=await backend.keys();
 await fill(backend,{version,tables,media:annotations.flatMap(n=>n.media)},{have:{sources:[],media:[]},media:backend.restore.media,
  adopt:(op,request)=>backend.restore.adopt(op,{...request,header,base:null,changes:0,blocks:[]})},0,
  {...options,extra:backend.restore.twice?tables.sources.reduce((sum,s)=>sum+s.size,0):0});
}
