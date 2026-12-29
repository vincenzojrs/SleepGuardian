// SPDX-License-Identifier: GPL-3.0-or-later
// Riquadro della migrazione dalla v1: cartella sincronizzata o file di backup, anteprima, conferma. Solo su un archivio vuoto (ADR 0008).
import {button} from './keys.js';
import {number,dateLong,datePrep} from './format.js';

const $=id=>document.getElementById(id);
// Un archivio di prova per volta, in una sola scheda. Contiene dati sanitari: se è rimasto, si toglie.
const LOCK='sleep-guardian:migrazione';
const drop=()=>indexedDB.deleteDatabase('sleep-guardian-migrazione');
const PHASES={records:'Lettura dei dati della v1',blobs:'Controllo dei file',import:'Import della scheda',files:'Copia dei file',nights:'Preparazione delle notti',compare:'Confronto con la v1'};

function lines(report){
 const {unverified,nights,originals,notes,attachments,polar,sensors,excluded,sleep,unconverted,differences,compared}=report;
 const value=v=>v===null?'assente':number(v,3);
 return [
  ...(unverified?[['Questo backup del browser non ha un\'impronta: si controllano gli originali della scheda, non note e registrazioni. Verifica che non manchi niente.','warning']]:[]),
  [nights.length?`Notti: ${number(nights.length)}, ${datePrep('dal',nights[0])} ${datePrep('al',nights.at(-1))}.`:'Notti: nessuna.'],
  [`File originali della scheda: ${number(originals)}.`],
  [`Note: ${number(notes)}, con ${number(attachments)} allegati.`],
  [`Registrazioni Polar: ${number(polar)}. Canali di altri sensori: ${number(sensors)}.`],
  [excluded.length?`Notti cancellate nella v1, che restano escluse: ${excluded.map(dateLong).join(', ')}.`:'Nessuna notte cancellata nella v1.'],
  ...(sleep?[[`Risultati della stima del sonno: ${number(sleep)}, conservati nell'archivio e non mostrati.`]]:[]),
  ...unconverted.map(u=>[`Non convertito, resta conservato nell'archivio: ${u.what}. ${u.message}`,'warning']),
  [compared?`Notti confrontate con Glasgow e medie salvate dalla v1: ${number(compared)}.`:'La v1 non aveva Glasgow o medie salvate: nessun confronto.'],
  ...differences.map(d=>[d.v1===null?`La notte ${datePrep('del',d.night)}, presente nella v1, non c'è.`:`Diverso dalla v1, notte ${datePrep('del',d.night)}: ${d.what} era ${value(d.v1)}, ora ${value(d.now)}.`,'warning']),
 ];
}

export async function createMigratePanel({archive,busy,done,failed}){
 const panel=$('migrate'),inputs=[$('migrate-folder'),$('migrate-backup')];
 let worker=null,release=null;
 const say=text=>$('migrate-status').textContent=text;
 const actions=(...list)=>$('migrate-actions').replaceChildren(...list);

 const hold=()=>new Promise(resolve=>{
  navigator.locks.request(LOCK,{ifAvailable:true},lock=>{
   if(!lock)return resolve(null);
   return new Promise(free=>resolve(free));
  });
 });
 const end=()=>{worker?.terminate();worker=null;drop();release?.();release=null;for(const input of inputs){input.disabled=false;input.value='';}actions();$('migrate-report').replaceChildren();};
 const leftover=await hold();
 if(leftover){drop();leftover();}

 // Si vede finché l'archivio è vuoto.
 const show=async()=>{panel.hidden=await archive.getRevision().then(revision=>revision>0,()=>true);};

 const call=(message,input)=>new Promise((resolve,reject)=>{
  worker.onerror=e=>reject(Error(e.message||'Operazione non avviata.'));
  worker.onmessage=({data:{progress,result,error}})=>{
   if(progress)say(`${PHASES[progress.phase]}${progress.total?`: ${number(progress.done+1)} di ${number(progress.total)}`:''}. Tieni aperta la pagina.`);
   else if(result)resolve(result);else reject(Object.assign(Error(error.message),error));
  };
  worker.postMessage(message);
  if(input)input.value='';
 });
 // Il messaggio resta nel riquadro; la cartella si può scegliere di nuovo.
 const stop=text=>{end();say(text);failed(text);};
 const cancel=()=>stop('Annullato: niente è cambiato.');

 // source: {files} della cartella oppure {backup}.
 async function preview(input,source){
  release=await hold();
  if(!release){input.value='';return say('La migrazione è già aperta in un\'altra scheda.');}
  // Prima il worker: il proprio riquadro non si disattiva, ha "Annulla".
  worker=new Worker(new URL('migrate-worker.js',import.meta.url),{type:'module'});
  busy();
  for(const other of inputs)other.disabled=true;
  actions(button('Annulla',cancel));
  say('Lettura dei dati della v1. Tieni aperta la pagina.');
  try{
   await archive.persist();
   const pending=call(source,input);
   source=null;
   const report=await pending;
   say('Controlla l\'anteprima. Non è ancora cambiato niente; i file della v1 vengono solo letti.');
   $('migrate-report').replaceChildren(...lines(report).map(([text,kind])=>{const li=document.createElement('li');li.textContent=text;li.className=kind==='warning'?'warning ap-avviso':kind??'';return li;}));
   actions(button('Conferma la migrazione',confirm),button('Annulla',cancel));
  }catch(e){stop(e.message);}
 }
 const [folder,backup]=inputs;
 folder.onchange=()=>folder.files.length&&preview(folder,{files:[...folder.files].map(file=>({path:file.webkitRelativePath||file.name,file}))});
 backup.onchange=()=>backup.files.length&&preview(backup,{backup:backup.files[0]});

 async function confirm(){
  // Durante il passaggio "Annulla" chiede al worker di fermarsi: ciò che è già concluso resta, e lo si vede.
  actions(button('Annulla',()=>worker.postMessage({cancel:true})));
  say('Migrazione in corso. Tieni aperta la pagina.');
  try{
   await call({});
   end();say('');
   await done('Migrazione completata. I dati della v1 non sono cambiati.');
  }catch(e){stop(e.code==='STOPPED'?'Annullato: niente è cambiato.':e.message);}
 }

 await show();
 return {
  resume:show,
  // Durante il proprio lavoro il riquadro resta attivo: c'è "Annulla".
  disabled(value){panel.disabled=value&&!worker;}
 };
}
