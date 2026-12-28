// SPDX-License-Identifier: GPL-3.0-or-later
// La migrazione dalla v1 lavora qui: prima la conversione nell'archivio di prova, poi, alla conferma, il passaggio.
// Il worker resta vivo tra le due. Chi lo termina lascia l'archivio di prova: lo toglie il riquadro.
import {openArchive} from '../archive/open.js';
import {openArchive as openScratch} from '../archive/browser.js';
import {readPublication} from '../archive/v1.js';
import {readBackup} from '../archive/v1-backup.js';
import {convert} from '../archive/migrate.js';

const SCRATCH='sleep-guardian-migrazione';
const PROGRESS_MS=100;
let scratch=null,converted=null,controller=null;

function progressReporter(){
 let lastPhase=null,lastSent=-Infinity;
 return progress=>{
  const now=performance.now();
  const first=progress.phase!==lastPhase||progress.done===0;
  const last=progress.total>0&&progress.done+1>=progress.total;
  if(!first&&!last&&now-lastSent<PROGRESS_MS)return;
  lastPhase=progress.phase;lastSent=now;
  postMessage({progress});
 };
}

onmessage=async({data})=>{
 let {cancel,files,backup}=data;
 if(cancel)return controller?.abort();
 controller=new AbortController();
 const onProgress=progressReporter();
 try{
  const archive=await openArchive();
  if(files||backup){
   // Un archivio di prova rimasto da un'altra volta si butta.
   await new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(SCRATCH);request.onsuccess=resolve;request.onerror=()=>reject(request.error);});
   const publication=backup?await readBackup(backup,{onProgress}):await readPublication(files,{onProgress});
   files=null;backup=null;
   scratch=await openScratch(SCRATCH);
   converted=await convert(scratch,publication,{onProgress});
   postMessage({result:converted.report});
  }else{
   await archive.migrate(scratch,converted,{onProgress,signal:controller.signal});
   scratch.close();
   postMessage({result:{}});
  }
 }catch({name,code,message}){
  if(name==='AbortError')code='STOPPED';
  if(name==='QuotaExceededError'){code='NO_SPACE';message='Spazio insufficiente nel browser per preparare la migrazione.';}
  postMessage({error:{code,message}});
 }
};
