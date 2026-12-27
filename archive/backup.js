// SPDX-License-Identifier: GPL-3.0-or-later
// Il backup indipendente (ADR 0007): la copia cifrata in una destinazione a parte.
// io: {read(percorso) -> byte oppure null, write(percorso, byte), empty()}.
import {publish} from './published.js';
import {openSeal,BLOCK} from './seal.js';
import {summary,contents,fill} from './folder.js';
import {retained} from './schedule.js';
import {hex} from '../engine/polar-blocks.js';
import {zipEntries} from '../engine/zip.js';
import {fail} from './archive.js';

const text=bytes=>new TextDecoder().decode(bytes);

// La cartella di destinazione. Un blocco vale solo se si rilegge e si autentica: un disco si rovina senza dirlo.
export async function folderTarget(io,{header,master}){
 const seal=await openSeal(header,master),good=new Set();
 // Un blocco o una versione che il disco non restituisce si riscrive. Intestazione e puntatore no: lì ci si ferma.
 const read=path=>io.read(path).catch(e=>{if(e.code==='SERVER'&&/^(blocks|revisions)\//.test(path))return null;throw e;});
 return {
  read,empty:io.empty,write:io.write,list:io.list,remove:io.remove,
  async has(path){
   if(good.has(path))return true;
   const found=await read(path);
   if(!found)return false;
   try{await seal.open(BLOCK,path.split('/').at(-1),found);}
   catch(e){if(e.code!=='DAMAGED')throw e;return false;}
   good.add(path);
   return true;
  }
 };
}

// Uno ZIP nuovo: ci si scrive soltanto, e un blocco ripetuto entra una volta.
export function zipTarget(writer){
 const written=new Set();
 return {
  read:async()=>null,empty:async()=>true,
  has:async path=>written.has(path),
  async write(path,bytes){await writer.add(path,bytes);written.add(path);}
 };
}

// I soli file del formato (ADR 0005): il resto di una cartella o di uno ZIP non si guarda.
const FORMAT=/(^|\/)(archive\.json|latest|revisions\/[0-9a-f]{64}|blocks\/[0-9a-f]{2}\/[0-9a-f]{64})$/;

// Ciò che si ripristina: uno ZIP, oppure i file di una cartella. files: [{path, file}].
export async function openSource(files){
 if(files.length===1&&/\.zip$/i.test(files[0].path)){
  try{files=(await zipEntries(files[0].file,{include:()=>true,maxFile:2**32,maxTotal:2**32})).map(e=>({path:e._path,file:e}));}
  catch(e){throw fail('DAMAGED','Il file ZIP non si legge: '+e.message);}
 }
 // Anche dentro una cartella, per esempio uno ZIP estratto.
 const header=files.map(f=>f.path).filter(path=>/(^|\/)archive\.json$/.test(path)).sort((a,b)=>a.length-b.length)[0];
 if(header===undefined)throw fail('MISSING','Qui non c\'è un backup di Sleep Guardian.');
 const prefix=header.slice(0,-'archive.json'.length);
 const held=new Map(files.filter(f=>f.path.startsWith(prefix)).map(f=>[f.path.slice(prefix.length),f.file]).filter(([path])=>FORMAT.test(path)));
 return {
  has:path=>held.has(path),
  names:()=>[...held.keys()].filter(path=>path.startsWith('revisions/')).map(path=>path.slice(10)),
  async read(path){
   if(!held.has(path))return null;
   // Ogni errore di lettura, del disco o dello ZIP, vale come file guasto: ferma solo ciò che lo usa.
   try{return new Uint8Array(await held.get(path).arrayBuffer());}
   catch{throw fail('DAMAGED','Un file del backup non si legge.');}
  }
 };
}

const blockPath=name=>`blocks/${name.slice(0,2)}/${name}`;
const size=files=>[...new Map(files.map(f=>[f.sha256,f.size])).values()].reduce((a,b)=>a+b,0);

// Le versioni di un backup, dalla più recente. Una incompleta o illeggibile si vede ma non si sceglie.
export async function versions(source,master){
 const found=[];
 for(const name of source.names()){
  try{
   const {tables,media,blocks}=await contents(source,master,name);
   const {created,nights,notes}=await summary(source,master,name);
   found.push({name,created,nights,notes:notes.length,size:size([...tables.sources,...media]),originals:size(tables.sources),broken:!blocks.every(block=>source.has(blockPath(block)))});
  }catch(e){
   if(!['MISSING','DAMAGED'].includes(e.code))throw e;
   found.push({name,broken:true});
  }
 }
 return found.sort((a,b)=>(b.created??'')<(a.created??'')?-1:1);
}

// Solo in un archivio vuoto. L'ultimo controllo è nella transazione che rende visibile la versione.
export async function restore(backend,{header,master},source,name,options){
 if((await backend.state()).revision)throw fail('NOT_EMPTY','Su questo dispositivo ci sono già dei dati: il ripristino vale solo per un archivio vuoto.');
 const found=await contents(source,master,name);
 if(!found.blocks.every(block=>source.has(blockPath(block))))throw fail('MISSING','Nel backup manca un file di questa versione: non si ripristina niente.');
 await fill(backend,found,{have:{sources:[],media:[]},media:backend.restore.media,
  adopt:(operation,request)=>backend.restore.adopt(operation,{...request,header,base:null,changes:0,blocks:[]})},0,
  {...options,extra:backend.restore.twice?size(found.tables.sources):0});
}

// Scrive una versione in più nella destinazione. Torna il suo nome, quando è stata fatta, le notti e i file già persi.
export async function createBackup(backend,keys,target,options={}){
 if(!await target.read('archive.json')&&!await target.empty())
  throw fail('OTHER_ARCHIVE','La destinazione non è vuota e non contiene un backup: non viene toccata.');
 const latest=await target.read('latest'),previous=latest&&text(latest).trim();
 const base=/^[0-9a-f]{64}$/.test(previous)?previous:undefined,missing=[];
 const name=await publish(backend,keys,target,base?[base]:[],{...options,base,missing});
 // Su cartella "valido" vuol dire riletto: ogni blocco della versione (ADR 0012). Uno ZIP si controlla dopo lo scarico.
 let created;
 if(target.list){
  const {version,blocks}=await contents(target,keys.master,name);
  for(const block of new Set(blocks)){
   options.signal?.throwIfAborted();
   if(!await target.has(blockPath(block)))throw fail('DAMAGED','La copia scritta non si rilegge: controlla il disco e ripeti il backup.');
  }
  if(text(await target.read('latest')??new Uint8Array()).trim()!==name)throw fail('DAMAGED','La copia scritta non si rilegge: controlla il disco e ripeti il backup.');
  created=version.manifest.created;
 }
 const out=new Set(await backend.excluded());
 return {name,created,missing,nights:(await backend.catalog()).filter(n=>!out.has(n.key)).length};
}

// Rilegge ogni file di una versione, l'ultima se non si dice quale: non scrive niente.
export async function verify(source,master,{name,onProgress,signal}={}){
 signal?.throwIfAborted();
 name??=text(await source.read('latest')??new Uint8Array()).trim();
 if(!/^[0-9a-f]{64}$/.test(name))throw fail('MISSING','Qui non c\'è una versione da controllare.');
 const {version,tables,media,blocks}=await contents(source,master,name);
 const wanted=new Map();
 for(const row of tables.sources)if(row.chunks)wanted.set(row.sha256,{row,kind:'source'});
 for(const item of media)if(item.chunks)wanted.set('m'+item.sha256,{row:item,kind:'media'});
 let done=0;
 for(const {row,kind} of wanted.values()){
  await onProgress?.({phase:'files',done:done++,total:wanted.size});
  signal?.throwIfAborted();
  const bytes=kind==='source'?await version.load(row.operation,row.path,signal):await (await version.media(row.sha256,signal)).arrayBuffer();
  if(bytes.byteLength!==row.size||await hex(bytes)!==row.sha256)throw fail('DAMAGED','Un file della copia è alterato.');
 }
 // I blocchi delle tabelle li ha già letti contents: qui bastano i file.
 return {name,created:version.manifest.created,files:wanted.size};
}

// Cosa toglierebbe la pulizia (ADR 0012). Nel dubbio non toglie niente. target: folderTarget.
export async function cleanupPreview(target,{header,master},{signal}={}){
 const found=await target.read('archive.json');
 let other;
 try{other=found&&JSON.parse(text(found));}catch{}
 if(!other||other.id!==header.id||other.key!==header.key)
  throw fail('OTHER_ARCHIVE','Qui non c\'è il backup di questo archivio: non viene toccato niente.');
 const {revisions,blocks}=await target.list();
 // Il puntatore dice che cosa ci deve essere: se manca, l'elenco non è completo e tutto sembrerebbe inutilizzato.
 const latest=text(await target.read('latest')??new Uint8Array()).trim();
 if(!revisions.some(r=>r.name===latest))
  throw fail('UNSAFE','Nel backup manca l\'ultima versione, o il suo elenco non si legge: non si toglie niente.');
 const versions=[];
 for(const {name,size} of revisions){
  signal?.throwIfAborted();
  let version,used,tables,media;
  try{({version,tables,media,blocks:used}=await contents(target,master,name));}
  catch(e){
   if(!['MISSING','DAMAGED'].includes(e.code))throw e;
   throw fail('UNSAFE','Di una versione non si legge l\'elenco dei file: senza, non si può sapere cosa usa. Non si toglie niente.');
  }
  let whole=true;
  for(const block of new Set(used)){
   signal?.throwIfAborted();
   if(!await target.has(blockPath(block))){whole=false;break;}
  }
  versions.push({name,size,used,whole,files:[...tables.sources,...media],created:version.manifest.created});
 }
 const kept=retained(versions,latest),recent=(a,b)=>a.created<b.created?1:-1;
 // Un file che una copia conservata elenca ma non contiene più: la copia che lo ha ancora resta.
 const holds=v=>v.files.filter(f=>f.chunks).map(f=>f.sha256),only=new Set();
 // Si ripete: la copia appena trattenuta può a sua volta elencare un file che non contiene.
 for(;;){
  const stay=versions.filter(v=>kept.has(v.name)),safe=new Set(stay.filter(v=>v.whole).flatMap(holds));
  const lost=new Set(stay.flatMap(v=>v.files.map(f=>f.sha256)).filter(sha=>!safe.has(sha)));
  const found=versions.filter(v=>!kept.has(v.name)).sort(recent).find(v=>holds(v).some(sha=>lost.has(sha)));
  if(!found)break;
  kept.add(found.name);only.add(found.name);
 }
 const used=new Set(versions.filter(v=>kept.has(v.name)).flatMap(v=>v.used));
 const unused=blocks.filter(b=>!used.has(b.name));
 const row=({name,created,whole})=>({name,created,whole,...(only.has(name)&&{only:true})});
 const remove=versions.filter(v=>!kept.has(v.name)).sort(recent);
 return {keep:versions.filter(v=>kept.has(v.name)).sort(recent).map(row),remove:remove.map(row),
  blocks:unused.map(b=>b.name).sort(),bytes:[...unused,...remove].reduce((sum,f)=>sum+f.size,0)};
}

// Toglie ciò che l'anteprima ha mostrato, solo se nel frattempo non è cambiato niente. Prima i manifesti, poi i blocchi.
export async function cleanup(target,keys,shown,options){
 const now=await cleanupPreview(target,keys,options);
 const same=p=>JSON.stringify([p.keep.map(v=>v.name),p.remove.map(v=>v.name),p.blocks]);
 if(same(now)!==same(shown))throw fail('CONFLICT','Il backup è cambiato dopo l\'anteprima: ricontrollala.');
 for(const {name} of now.remove)await target.remove('revisions/'+name);
 for(const name of now.blocks)await target.remove(blockPath(name));
 return {removed:now.remove.length,blocks:now.blocks.length,bytes:now.bytes};
}

// Lo spazio che serve al massimo: ogni file una volta, prima della compressione, e le righe.
export async function estimate(backend){
 const sources=await backend.sources(),notes=await backend.annotations();
 const files=new Map([...sources,...notes.flatMap(n=>n.media)].map(f=>[f.sha256,f.size]));
 const rows=[await backend.catalog(),sources,notes,await backend.glasgow(),await backend.polar()];
 return [...files.values()].reduce((sum,size)=>sum+size,0)+rows.reduce((sum,found)=>sum+JSON.stringify(found).length,0);
}
