// SPDX-License-Identifier: GPL-3.0-or-later
// Pagina: import dalla cartella della SD, grafico e tabella delle notti letti dal catalogo, vista di una notte.
import {openArchive} from '../archive/open.js';
import {createTrend,catalogMetrics} from './trend.js';
import {noteCount} from './chart.js';
import {createLatest} from './latest.js';
import {createLastNight} from './lastnight.js';
import {createNight,row} from './night.js';
import {createGlasgow} from './glasgow.js';
import {createPolarImport} from './polar.js';
import {createSensorImport} from './sensors.js';
import {createFolderPanel} from './folder.js';
import {createBackupPanel} from './backup.js';
import {createMigratePanel} from './migrate.js';
import {createViews} from './views.js';
import {beside} from './ui.js';
import {createNotesPage} from './notes-page.js';
import {showFailure,hideFailure} from './failure.js';
import {number,duration,dateLong,datePrep,unitName} from './format.js';

const $=id=>document.getElementById(id);
const status=text=>$('status').textContent=text;
const COLUMNS=[['apnea','Apnee'],['hypopnea','Ipopnee'],['mean:Press.2s','Pressione media'],['mean:Leak.2s','Perdite medie'],['mean:FlowLim.2s','Limitazione di flusso media']];
const PHILIPS=[['apnea','Apnee'],['hypopnea','Ipopnee'],['mean:PRS1.Pressure','Pressione media'],['mean:PRS1.TotalLeak','Perdite totali medie']];

const views=createViews();
beside($('add'),$('add-menu'));
const glasgow=createGlasgow({onChange(){latest.update();trend.update();night.glasgow();}});
const latest=createLatest({glasgow:glasgow.get,onChange:()=>showColumn()});
let archive,onHide,onAlign,onExclude,onRestore,excluding=false;
const night=createNight({archive:()=>archive,glasgow:glasgow.get,onClose(){$('nights-list').hidden=false;if(!excluding&&views.current()==='notti')goBack();},onHide:id=>onHide(id),onAlign:(id,options)=>onAlign(id,options),onExclude:key=>onExclude(key)});
const trend=createTrend({glasgow:glasgow.get,onPick:()=>showColumn()});
// Da dove si è aperta la notte, per tornarci: la vista, il suo nome sul pulsante e la notte scelta.
const BACK={recap:'Torna al recap',notti:'Torna alle notti',note:'Torna alle note'};
let origin={view:'recap'};
function goBack(){
 const {view,key}=origin;
 if(view!=='notti')views.go(view);
 (view==='recap'?$('open-night'):view==='notti'?document.querySelector(`#nights tr[data-night="${key}"] button`):document.querySelector('nav a[href="#note"]'))?.focus();
}
function from(value){origin=value;$('night-close').textContent=BACK[value.view];}
// note: si apre per scriverci.
async function openNight(key,note){
 const was=origin;
 from({view:views.current(),key});
 $('nights-list').hidden=true;views.go('notti');
 // false: si è tenuta la nota non salvata di un'altra notte.
 const opened=await night.open(key);
 if(opened===false)from(was);
 else if(note&&!$('note-add').hidden)$('note-add').click();
}
// La voce Notti sopra la notte aperta riporta alla tabella.
document.querySelector('nav a[href="#notti"]').addEventListener('click',e=>{
 // Solo se la notte è in vista: sotto un'altra vista o un pannello la voce fa il suo, e così Cmd+clic e il secondo di un doppio clic.
 if(!$('night').checkVisibility()||e.metaKey||e.ctrlKey||e.shiftKey||e.detail>1)return;
 e.preventDefault();
 const was=origin;
 from({view:'notti',key:was.key});
 $('night-close').click();
 // Ancora aperta: si è tenuta la nota non salvata.
 if(!$('night').hidden)from(was);
});
const column=createLastNight({archive:()=>archive,onOpen:openNight,onSelect:key=>trend.select(key)});
// Cambia quando l'archivio o le note vanno riletti.
let version=0,listed=new Map(),excludedCount=0;
function showColumn(){
 const state=latest.state();
 if(!state)return column.show(null);
 // Le frecce della colonna vanno solo sulle notti che il grafico mostra.
 const seen=new Set(trend.nights()),all=state.rows.map(r=>r.key),shown=all.filter(key=>seen.has(key)),keys=shown.length?shown:all;
 const key=keys.includes(trend.selected())?trend.selected():keys.at(-1);
 column.show({key,keys,latest:all.at(-1),night:listed.get(key),row:state.rows[all.indexOf(key)],philips:state.philips,metrics:state.metrics,chosen:state.chosen,version});
}

const allNotes=createNotesPage({archive:()=>archive,onOpen:key=>openNight(key,false)});
// Tornando al Recap le note possono essere cambiate.
// Cambiando vista l'errore si chiude: resta il messaggio in cima.
addEventListener('popstate',hideFailure);
addEventListener('hashchange',()=>{
 const view=views.current();
 if(view==='recap'){trend.notes();version++;showColumn();}
 else if(view==='note')allNotes();
 else if(view==='notti')markNights();
});

async function show(archive){
 version++;
 const nights=await archive.listNights();
 listed=new Map(nights.map(n=>[n.key,n]));
 const columns=nights.some(n=>n.channels.some(c=>c.startsWith('PRS1.')))?PHILIPS:COLUMNS;
 const read=await archive.getTrend({},[...new Set([...catalogMetrics(nights),...columns.map(([metric])=>metric)])]),{units,rows}=read;
 const heading=([metric,name])=>metric.startsWith('mean:')&&units[metric]?`${name} (${unitName(units[metric])})`:name;
 $('nights').tHead.replaceChildren(row('th',['Notte','Uso','Dati',...columns.map(heading)]));
 const left=await archive.getExcluded();
 excludedCount=left.length;
 const data=nights.map((night,i)=>{
  const signals=night.channels.length?night.channels.length+' segnali':'solo riepilogo';
  const tr=row('td',['',duration(night.usage),signals,...columns.map(([metric])=>number(rows[i][metric]))]),open=document.createElement('button');
  open.type='button';open.className='ap-btn';open.textContent=dateLong(night.key);open.onclick=()=>openNight(night.key,false);
  tr.cells[0].append(open);
  tr.dataset.night=night.key;tr.cells[2].dataset.signals=signals;
  return tr;
 });
 $('nights').tBodies[0].replaceChildren(...data.reverse());
 $('nights').hidden=!nights.length;
 // Le escluse non hanno numeri: stanno sotto, e si ripristinano da Impostazioni.
 $('nights-excluded').hidden=!left.length;
 $('nights-excluded').textContent=`Notti escluse: ${left.map(dateLong).join(', ')}. Si ripristinano da Impostazioni.`;
 excludedList(left);
 views.data(nights.length,left.length);
 await glasgow.load(archive,nights);
 latest.load(rows);
 night.load(nights.map(n=>n.key));
 await trend.load(archive,nights,read,left);
 // Senza aspettarle, come le note del grafico.
 markNights();
 if(views.current()==='note')allNotes();
 glasgow.resume();
}

// Sorgenti e note di ogni notte, accanto ai dati del ventilatore.
async function markNights(){
 const [sources,notes]=await Promise.all([archive.getSourceNights(),archive.getNoteNights()]).catch(()=>[{},{}]);
 for(const tr of $('nights').tBodies[0].rows){
  const key=tr.dataset.night,cell=tr.cells[2];
  cell.textContent=[cell.dataset.signals,...sources[key]??[],...notes[key]?[noteCount(notes[key])]:[]].join(' · ');
 }
}

function excludedList(keys){
 $('excluded').hidden=!keys.length;
 $('excluded').querySelector('legend').textContent=`Notti escluse (${number(keys.length)})`;
 $('excluded').querySelector('ul').replaceChildren(...keys.map(key=>{
  const li=document.createElement('li'),restore=document.createElement('button'),label=dateLong(key);
  restore.className='ap-btn';
  restore.type='button';restore.textContent='Ripristina';restore.ariaLabel=`Ripristina la notte del ${label}`;restore.onclick=()=>onRestore(key);
  li.append(label+' ',restore);
  return li;
 }));
}

const excluded=errors=>$('errors').replaceChildren(...errors.map(({path,message})=>{const li=document.createElement('li');li.textContent=`${path}: ${message}`;return li;}));

// Un lavoro in un worker: avanzamento e poi risultato o errore.
function run(script,message,onProgress){
 const worker=new Worker(new URL(script,import.meta.url),{type:'module'});
 const bar=$('progress'),move=({done,total})=>{
  bar.hidden=false;bar.ariaValueNow=String(Math.round(done/total*100));bar.firstElementChild.style.width=bar.ariaValueNow+'%';
 };
 return new Promise((resolve,reject)=>{
  worker.onerror=e=>reject(Error(e.message||'Import non avviato'));
  worker.onmessage=({data:{progress,result,error}})=>{
   if(progress){move(progress);onProgress(progress);}
   else if(result)resolve(result);else reject(Object.assign(Error(error.message),error));
  };
  worker.postMessage(message);
 }).finally(()=>{worker.terminate();bar.hidden=true;});
}

async function main(){
 archive=await openArchive();
 $('where').textContent=archive.where;
 await show(archive);
 $('loading').hidden=true;
 // Una scrittura per volta: i calcoli in sottofondo si fermano e ripartono dopo.
 const writable=value=>{$('folder').disabled=$('night-exclude').disabled=$('excluded').disabled=!value;polar.disabled(!value);sensors.disabled(!value);synced.disabled(!value);backup.disabled(!value);migration.disabled(!value);views.update();};
 // La cartella sincronizzata si ferma durante le altre scritture, e riprende da sé.
 const busy=()=>{writable(false);excluded([]);trend.stop();glasgow.stop();synced.stop();};
 const free=()=>{writable(true);synced.resume();backup.resume();migration.resume();};
 const failed=text=>{status(text);trend.resume();glasgow.resume();free();};
 const importing={run,status,busy,failed,async done(text){await show(archive);status(text);free();}};
 const polar=createPolarImport(importing),sensors=createSensorImport({...importing,intervals:key=>listed.get(key)?.intervals??[]});
 const synced=await createFolderPanel({archive,...importing});
 const backup=await createBackupPanel({archive,...importing});
 const migration=await createMigratePanel({archive,...importing});
 const write=async(run,done)=>{
  busy();
  try{await run();await show(archive);status(done);}
  catch(e){failed(e.message);return false;}
  free();
  return true;
 };
 // Il comando usato sparisce: il fuoco va sul primo "Ripristina" (in Impostazioni), o su "Importa dati PAP".
 const refocus=()=>($('excluded').querySelector('button')??$('import')).focus();
 onHide=id=>write(()=>archive.hidePolar(id),'Registrazione nascosta. Per ricollegarla importala di nuovo.');
 onAlign=(id,options)=>write(()=>archive.alignRecording(id,options),
  options.offset?`Scarto salvato: la registrazione è nella notte ${datePrep('del',options.night)}.`:`Tempi iniziali ripristinati: la registrazione è nella notte ${datePrep('del',options.night)}.`);
 // A notte esclusa si va in Impostazioni, se nel frattempo non si è cambiata vista.
 onExclude=async key=>{
  const from=views.current();
  excluding=true;
  const written=await write(()=>archive.excludeNight(key),`Notte ${datePrep('del',key)} esclusa.`);
  excluding=false;
  if(written&&views.current()===from){views.go('impostazioni');refocus();}
 };
 onRestore=async key=>{if(await write(()=>archive.restoreNight(key),`Notte ${datePrep('del',key)} ripristinata.`))refocus();};
 free();
 // L'avviso sta nel Recap, il backup che avvia si segue in Impostazioni.
 $('backup-reminder').querySelector('button').addEventListener('click',()=>{
  views.go('impostazioni');
  $('backup').scrollIntoView();$('backup').focus();
  // Il secondo clic di un doppio clic cadrebbe su ciò che è appena comparso, e sposterebbe il fuoco.
  const types=['mousedown','click'],swallow=e=>{
   if(e.detail>1){e.stopPropagation();e.preventDefault();}
   else for(const type of types)removeEventListener(type,swallow,true);
  };
  for(const type of types)addEventListener(type,swallow,true);
 });
 $('folder').onchange=async()=>{
  const files=[...$('folder').files].map(file=>({path:file.webkitRelativePath||file.name,file}));
  if(!files.length)return;
  // Con l'archivio vuoto, a fine import si va al Recap, se nel frattempo non si è cambiata vista.
  const from=views.empty()&&views.current(),started=views.current(),before=listed.size+excludedCount;
  // saved: l'import è concluso, e un errore dopo non lo annulla.
  let saved=false;
  hideFailure();
  busy();
  try{
   status('Import in corso: tieni aperta la pagina.');
   const persisted=await archive.persist();
   const result=await run('import-worker.js',{files},progress=>status(`${progress.phase==='files'?'Lettura file':'Preparazione notte'} ${number(progress.done+1)} di ${number(progress.total)}`));
   saved=true;
   excluded(result.errors);
   await show(archive);
   status(`Importate ${number(result.added)} notti nuove e aggiornate ${number(result.updated)}, da ${number(result.saved)} file (${number(result.replaced)} sostituiti). Già presenti ${number(result.present)} file. Ignorati ${number(result.ignored)} file estranei, ${number(result.empty)} senza registrazioni, ${number(result.errors.length)} esclusi.`
    +(result.excluded?` ${number(result.excluded)} ${result.excluded===1?'resta esclusa':'restano escluse'}.`:'')
    +(persisted?'':' Il browser non garantisce di conservare i dati.'));
   if(from===views.current()&&!views.empty())views.go('recap');
  }catch(e){
   excluded(e.errors??[]);status(e.message);trend.resume();glasgow.resume();
   // Un errore senza codice viene dal worker caduto, non dall'archivio. Chi intanto ha cambiato vista ci resta.
   if(!saved&&views.current()===started&&$('note-form').hidden)showFailure({code:e.code,message:e.message,nights:before,unsure:e.code==='SERVER_GONE'||!('code' in e),again:()=>$('folder').click(),back:()=>{document.querySelector('main').classList.remove('linking');views.go('recap');$($('import').hidden?'welcome-import':'import').focus();}});
  }
  finally{
   $('folder').value='';free();
   // Il pulsante premuto si era spento o è sparito con la schermata di partenza.
   if($('import-failed').hidden&&document.activeElement===document.body)$($('import').hidden?'welcome-import':'import').focus();
  }
 };
}

main().then(()=>{$('folder').disabled=false;},e=>{$('loading').hidden=true;status(e.message);});
