// SPDX-License-Identifier: GPL-3.0-or-later
// Un file di backup della v1 (ADR 0008): ZIP v4, JSON v3 o quello del browser, pap-local-v2.
// Restituisce la stessa "pubblicazione" della cartella sincronizzata: la conversione non cambia.
import {zipEntries} from '../engine/zip.js';
import {hex} from '../engine/polar-blocks.js';
import {fail} from './archive.js';
import {STORES,damaged,unpack,attachments,refs} from './v1.js';

const unknown=()=>fail('UNKNOWN_FORMAT','Non è un backup della v1 che conosco: non si migra niente.');
const parse=(text,what)=>{try{return JSON.parse(text);}catch{throw damaged(what);}};
const valid=key=>/^[0-9a-f]{64}$/.test(key);

export async function readBackup(file,options={}){
 const start=new Uint8Array(await file.slice(0,2).arrayBuffer());
 return start[0]===0x50&&start[1]===0x4b?zipped(file,options):plain(file,options);
}

// Come portable_backup.py della v1: indice con la sua impronta, record e allegati nominati per impronta, niente in più.
async function zipped(file,{onProgress}){
 let entries;
 try{entries=await zipEntries(file,{include:()=>true,maxFile:Infinity,maxTotal:Infinity,maxEntry:2**32,maxDirectory:64*1024**2});}
 catch(e){throw damaged(e.message);}
 const held=new Map(entries.map(e=>[e._path,e]));
 if(held.size!==entries.length||entries.ignoredCount)throw damaged('voci ripetute o estranee');
 const read=async name=>{
  if(!held.has(name))throw damaged(name);
  try{return new Uint8Array(await held.get(name).arrayBuffer());}catch{throw damaged(name);}
 };
 const checked=async(name,sha256)=>{const bytes=await read(name);if(await hex(bytes)!==sha256)throw damaged(name);return bytes;};

 if(!held.has('manifest.json'))throw unknown();
 const raw=await checked('manifest.json',new TextDecoder().decode(await read('manifest.sha256')));
 const manifest=parse(new TextDecoder().decode(raw),'manifest.json');
 if(manifest.format!=='bpg-backup-v4'||manifest.schema!==4||![2,3].includes(manifest.archiveSchema)||!manifest.blobs)throw unknown();

 const expected=new Set(['manifest.json','manifest.sha256']),records=Object.fromEntries(STORES.map(s=>[s,[]]));
 const listed=STORES.flatMap(store=>{
  const rows=manifest.records?.[store];
  if(!rows)throw damaged(store);
  return Object.entries(rows).map(([id,content])=>({store,id,content}));
 });
 for(const [done,{store,id,content}] of listed.entries()){
  await onProgress?.({phase:'records',done,total:listed.length});
  if(!valid(content))throw damaged('manifest.json');
  expected.add('records/'+content);
  records[store].push(await unpack(store,id,await checked('records/'+content,content)));
 }
 const keys=Object.keys(manifest.blobs),used=refs(Object.values(records),new Set());
 if(used.size!==keys.length||keys.some(key=>!used.has(key)))throw damaged('elenco degli allegati');
 for(const [done,key] of keys.entries()){
  await onProgress?.({phase:'blobs',done,total:keys.length});
  if(!valid(key)||(await checked('blobs/'+key,key)).byteLength!==manifest.blobs[key])throw damaged('blobs/'+key);
  expected.add('blobs/'+key);
 }
 if(expected.size!==held.size||[...held.keys()].some(name=>!expected.has(name)))throw damaged('voci in più o in meno');
 return {records,blob:attachments(key=>checked('blobs/'+key,key))};
}

async function plain(file){
 // Il limite di una stringa dipende dal browser: oltre, text() fallisce o torna vuoto.
 const text=await file.text().catch(()=>'');
 if(!text&&file.size)throw fail('TOO_LARGE','Questo browser non riesce a leggere un file così grande: apri questa pagina in Firefox.');
 if(!text.trimStart().startsWith('{'))throw unknown();
 const input=parse(text,'file di backup');
 let data=input,unverified=true;
 if(input.format==='bpg-backup-v3'){
  if(input.schema!==3||input.archiveSchema!==2)throw unknown();
  if(await hex(new TextEncoder().encode(JSON.stringify(input.data)))!==input.sha256)throw damaged('impronta del backup');
  data=input.data;unverified=false;
 }else if(input.format!=='pap-local-v2')throw unknown();
 // La conversione si aspetta questi allegati: senza, è un record incompleto.
 const lacking=(rows,has)=>Array.isArray(rows)&&!rows.every(has);
 if(lacking(data?.files,r=>r?.blob))throw damaged('files');
 if(lacking(data?.markers,r=>(r?.media??[]).every(m=>m?.blob)))throw damaged('markers');
 if(lacking(data?.external,r=>!r?.polar||r.blobs))throw damaged('external');

 // Gli allegati sono dentro i record: diventano riferimenti, come nella cartella.
 const held=new Map();
 async function lift(value){
  if(!value||typeof value!=='object')return value;
  if(typeof value.__blob==='string'){
   let bytes;
   try{bytes=Uint8Array.from(atob(value.__blob),c=>c.charCodeAt(0));}catch{throw damaged('allegato');}
   const key=await hex(bytes);
   held.set(key,bytes);
   return {__ref:key,type:value.type??''};
  }
  // I vettori di soli numeri non contengono allegati.
  if(value.__float)return value;
  if(Array.isArray(value)){
   for(const [i,item] of value.entries())if(item&&typeof item==='object')value[i]=await lift(item);
  }else for(const key of Object.keys(value))value[key]=await lift(value[key]);
  return value;
 }
 const records={};
 for(const store of STORES){
  const rows=data?.[store]??(['tombstones','analysis','preferences'].includes(store)?[]:null);
  if(!Array.isArray(rows)||rows.some(r=>typeof r?.id!=='string')||new Set(rows.map(r=>r.id)).size!==rows.length)throw damaged(store);
  records[store]=[];
  for(const row of rows){
   delete row.parsed;
   records[store].push(await lift(row));
  }
 }
 return {records,unverified,blob:attachments(async key=>held.get(key)??(()=>{throw damaged(key);})())};
}
