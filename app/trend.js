// SPDX-License-Identifier: GPL-3.0-or-later
// Il grafico del Recap: metriche, periodo ed episodi calcolati su richiesta.
import {calendar,rolling} from '../engine/series.js';
import {createCharts,noteCount} from './chart.js';
import {createOverview} from './overview.js';
import {createCalendar} from './calendar.js';
import {createTrendMenu,SPANS} from './trend-menu.js';
import {number,duration,dateLong,datePrep,unitName,NAMES} from './format.js';
import {createSelector} from './ui.js';

const $=id=>document.getElementById(id);
const EPISODES=[
 {metric:'snore',label:'Episodi di russamento',unit:'episodi',channel:'Snore.2s',field:'count',input:'snore-threshold'},
 {metric:'snoreMinutes',label:'Russamento sopra soglia',unit:'min',channel:'Snore.2s',field:'minutes',input:'snore-threshold'},
 {metric:'flowLim',label:'Episodi di limitazione di flusso',unit:'episodi',channel:'FlowLim.2s',field:'count',input:'flow-threshold'},
 {metric:'flowLimMinutes',label:'Limitazione di flusso sopra soglia',unit:'min',channel:'FlowLim.2s',field:'minutes',input:'flow-threshold'}];
// Dalle righe delle registrazioni: ci sono solo se qualche notte ha il valore.
const POLAR=[{metric:'polar:hr',label:'Frequenza cardiaca',unit:'bpm'},{metric:'polar:rmssd',label:'HRV',unit:'ms'}];
// Le principali che sono medie di un canale: il primo nome è ResMed, il secondo Philips. needs: l'opzione che le riguarda.
const MEANS={leak:{channels:['Leak.2s','PRS1.TotalLeak'],label:'Perdite',standard:true},pressure:{channels:['Press.2s','PRS1.Pressure'],label:'Pressione'},
 rate:{channels:['RespRate.2s'],label:'Frequenza del respiro',needs:'zeros'},volume:{channels:['TidVol.2s'],label:'Volume',needs:'zeros'},
 ventilation:{channels:['MinVent.2s'],label:'Ventilazione',needs:'zeros'},snore:{channels:['Snore.2s'],label:'Russamento'},flow:{channels:['FlowLim.2s'],label:'Limitazione di flusso'}};
const DAY=86400000;

const cap=text=>text[0].toUpperCase()+text.slice(1);
const channelsOf=nights=>[...new Set(nights.flatMap(n=>n.channels))];
// Le metriche che si leggono dal catalogo.
export const catalogMetrics=nights=>['usage','apnea','hypopnea','polar:hr','polar:rmssd',...channelsOf(nights).map(c=>'mean:'+c)];

// onPick(): la notte scelta o quelle mostrate possono essere cambiate. glasgow(key): il risultato di una notte, come in glasgow.js.
export function createTrend({glasgow,onPick}){
 const counted=new Map();
 // from: il primo giorno del periodo, per data. null: si guarda la fine e la si segue.
 let archive,nights=[],rows=[],units={},definitions=[],days=[],active=[],excluded=[],notes={},noteTurn=0,from=null,mode='chart',sources={},hovered=null,selected=null,job=null,timer=0,failure='',turn=0,withoutZeros=false;
 const chart=createCharts({host:$('chart'),onHover:key=>{hovered=key;readout();},onSelect:key=>{selected=key;month.select(key);readout();onPick();},
  onMove:move,onOrder:(metric,what)=>{menu.move(metric,what);if(!chart.focus(metric))$('metrics-choose').focus();}});
 const month=createCalendar({host:$('calendar'),onSelect:key=>chart.select(key)});
 const overview=createOverview({host:$('overview'),onMove:move});
 const menu=createTrendMenu({onChange:refresh});
 // I colori stanno nel foglio di stile: i canvas li prendono da lì.
 matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(archive)show();});
 const threshold=d=>Math.max(0,$(d.input).valueAsNumber||0);
 const id=(key,channel,limit)=>`${key}|${channel}|${limit}`;
 const text=(d,v)=>d.metric==='usage'?duration(v):[number(v),d.unit].filter(Boolean).join(' ');
 const start=()=>Math.max(0,days.length-menu.span);
 const first=()=>{const at=from===null?-1:days.findIndex(day=>day.key>=from);return at<0?start():Math.min(at,start());};
 function move(at){from=at>=start()?null:days[at].key;show();}

 function define(){
  const channels=channelsOf(nights),unit=c=>units['mean:'+c]==='index'?'(indice)':unitName(units['mean:'+c]),main=new Set();
  const mean=({channels:names,...rest})=>{
   const c=names.find(name=>channels.includes(name));
   if(!c)return [];
   main.add(c);
   return [{...rest,metric:'mean:'+c,label:c==='PRS1.TotalLeak'?'Perdite totali':rest.label,unit:units['mean:'+c]==='index'?'':unit(c),main:true}];
  };
  const events=rows.some(row=>row.apnea!==null&&row.hypopnea!==null);
  const top=[...events?[{metric:'events',label:'Eventi per ora',unit:'',main:true,standard:true}]:[],
   ...mean(MEANS.leak),{metric:'usage',label:'Uso',unit:'h',main:true,standard:true},
   ...['pressure','rate','volume','ventilation','snore','flow'].flatMap(name=>mean(MEANS[name])),
   ...channels.includes('Flow.40ms')?[{metric:'glasgow',label:'Glasgow',unit:'su 9',main:true}]:[],
   ...POLAR.filter(d=>rows.some(row=>row[d.metric]!==null)).map(d=>({...d,main:true}))];
  definitions=[...top,{metric:'apnea',label:'Apnee',unit:'eventi'},{metric:'hypopnea',label:'Ipopnee',unit:'eventi'},
   ...EPISODES.filter(d=>channels.includes(d.channel)).map(d=>({...d,needs:d.input==='snore-threshold'?'snore':'flow'})),
   ...channels.filter(c=>!main.has(c)).map(c=>({metric:'mean:'+c,label:`${NAMES[c]??c} - media`,unit:unit(c)}))];
  menu.define(definitions);
 }
 // undefined: ancora da calcolare. null: non disponibile.
 function value(d,row,night){
  if(d.metric==='events')return row.usage>0&&row.apnea!==null&&row.hypopnea!==null?(row.apnea+row.hypopnea)/row.usage:null;
  if(d.metric==='glasgow'){const found=glasgow(row.key);return found&&(found.status==='ok'?found.overall:null);}
  if(!d.channel)return row[d.metric];
  if(!night.channels.includes(d.channel))return null;
  const found=counted.get(id(row.key,d.channel,threshold(d)));
  return found?found[d.field]??null:found;
 }

 function render(){
  days=calendar(rows,excluded,$('hide-short').checked);
  const byKey=new Map(nights.map(night=>[night.key,night])),on=menu.chosen();
  const kept=days.filter(day=>day.row).map(day=>({night:byKey.get(day.key),row:day.row}));
  const metrics=kept.length?on.map(m=>definitions.find(d=>d.metric===m)):[];
  active=metrics.map(d=>{
   const raw=days.map(({row})=>row?value(d,row,byKey.get(row.key)):null);
   const found=new Map(days.map((day,i)=>[day.key,raw[i]])),values=raw.map(v=>v??null);
   // Totale degli eventi su totale delle ore, come la scheda in cima.
   const average=rolling(days,row=>found.get(row.key),d.metric==='events'?row=>[row.apnea+row.hypopnea,row.usage]:undefined);
   return {...d,values,average,ratio:d.metric==='events'?row=>[row.apnea+row.hypopnea,row.usage]:undefined,waiting:new Set(days.filter((_,i)=>raw[i]===undefined).map(day=>day.key))};
  });
  $('empty').textContent=!kept.length?'Nessuna notte con questi filtri.':metrics.length?'':'Scegli almeno una metrica.';
  $('gap-legend').textContent=$('hide-short').checked?'Spazio vuoto: nessun dato o notte sotto 4 ore':'Spazio vuoto: nessun dato';
  show();
  compute(kept,metrics);
  onPick();
 }
 // Il periodo cambia senza rifare i calcoli.
 function show(){
  const at=first(),span=menu.span,end=Math.min(days.length,at+span)-1;
  $('period-span').value=String(span);
  $('period').textContent=end<0?'':`${cap(datePrep('dal',days[at].key))} ${datePrep('al',days[end].key)}, una barra per notte`;
  // Le ultime 14 rispetto all'ultima notte in archivio, come le schede.
  const last=rows.at(-1)?.key,recentFrom=last?new Date(Date.parse(last)-13*DAY).toISOString().slice(0,10):'';
  const series=active.map(d=>{
   const slice=d.values.slice(at,at+span);
   const state=days.slice(at,at+span).some(day=>d.waiting.has(day.key))?'in calcolo':slice.every(v=>v===null)?'nessun dato in questo periodo':'';
   return {...d,state};
  });
  chart.show({days,series,from:at,span,recentFrom,notes});
  const calendarShown=mode==='calendar'&&active.length>0,chartShown=mode==='chart'&&active.length>0;
  $('chart').hidden=$('span-row').hidden=$('chart-legend').hidden=!chartShown;
  $('calendar').hidden=$('calendar-bar').hidden=!calendarShown;
  overview.show({days:chartShown?days:[],values:active[0]?.values??[],from:at,span});
  if(calendarShown)month.show({days,series:active,recentFrom,notes,sources,selected:marked()});
  readout();
 }
 // Senza una scelta il calendario segna l'ultima notte, quella che si legge a destra.
 function marked(){return selected??days.findLast(day=>day.row)?.key;}
 function readout(){
  const key=hovered??selected,i=key===null?-1:days.findIndex(day=>day.key===key),day=days[i];
  $('readout').textContent=!day||!active.length?'':[dateLong(key),...day.excluded?['notte esclusa']:day.short?['sotto 4 ore, nascosta']:!day.row?['nessun dato']:active.map(d=>{
   const v=d.values[i],mean=d.average[i];
   return `${d.label}: ${v!==null?`${text(d,v)}${mean!==null?`, media ${text(d,mean)}`:''}`:d.waiting.has(key)?'in calcolo':'non disponibile'}`;
  }),...notes[key]?[noteCount(notes[key])]:[]].join(' · ');
 }
 // Le note cambiano nella vista della notte: si rileggono tornando al Recap.
 async function readNotes(){
  const mine=++noteTurn;
  let found={},failed='';
  try{found=await archive.getNoteNights();}catch(e){failed=`Note non lette. ${e.message}`;}
  const linked=await archive.getSourceNights().catch(()=>({}));
  if(mine!==noteTurn)return;
  $('notes-status').textContent=failed;
  if(JSON.stringify([found,linked])===JSON.stringify([notes,sources]))return;
  notes=found;sources=linked;show();
 }

 function compute(kept,metrics){
  const wanted=metrics.filter(d=>d.channel),requests=[...new Map(wanted.map(d=>[d.channel,{channel:d.channel,threshold:threshold(d)}])).values()];
  const missing=kept.filter(({night})=>requests.some(r=>night.channels.includes(r.channel)&&!counted.has(id(night.key,r.channel,r.threshold)))).map(({night})=>night.key);
  const broken=kept.filter(({night})=>requests.some(r=>counted.get(id(night.key,r.channel,r.threshold))?.error)).map(({night})=>night.key);
  $('episodes').textContent=[failure||missing.length&&`Calcolo degli episodi: mancano ${number(missing.length)} notti. Le medie mobili sono provvisorie.`,
   broken.length&&`Episodi non calcolati, originale non letto, per ${number(broken.length)} notti: ${broken.slice(-5).reverse().map(dateLong).join(', ')}${broken.length>5?' e altre':''}.`].filter(Boolean).join(' ');
  if(!missing.length||failure)return stop();
  const signature=JSON.stringify([requests,kept.map(({night})=>night.key)]);
  if(job?.signature===signature)return;
  stop();
  const worker=new Worker(new URL('episodes-worker.js',import.meta.url),{type:'module'}),mine=job={signature,worker};
  const fail=message=>{if(job!==mine)return;failure=message;stop();render();};
  worker.onerror=e=>fail(e.message||'Calcolo degli episodi non avviato.');
  worker.onmessage=({data:{night,failed}})=>{
   // Un calcolo superato non scrive più nulla.
   if(job!==mine)return;
   if(failed)return fail(failed);
   requests.forEach((r,i)=>counted.set(id(night.key,r.channel,r.threshold),night.error?{error:night.error}:night.values[i]));
   // I risultati arrivano uno per notte: si mostrano a gruppi.
   timer||=setTimeout(()=>{timer=0;render();},250);
  };
  // Dalla più recente: è quella che si vede per prima.
  worker.postMessage({keys:missing.reverse(),requests});
 }
 function stop(){job?.worker.terminate();job=null;clearTimeout(timer);timer=0;}

 // A ogni scelta si ritenta ciò che non era riuscito.
 function refresh(){
  failure='';
  // Il calcolo in corso ha già consegnato quelle notti: va rifatto partire.
  for(const [k,v] of counted)if(v?.error){counted.delete(k);stop();}
  render();
 }
 // Notti ed elenco dei valori vengono da due letture: si abbinano per data.
 function take(list,trend){
  const byKey=new Map(trend.rows.map(row=>[row.key,row]));
  nights=list.filter(n=>byKey.has(n.key));rows=nights.map(n=>byKey.get(n.key));units=trend.units;
 }
 // false: nel frattempo c'è stata una lettura più recente.
 async function reread(){
  const mine=++turn,excludeZeros=$('exclude-zeros').checked,trend=await archive.getTrend({},catalogMetrics(nights),{excludeZeros});
  if(mine!==turn)return false;
  take(nights,trend);withoutZeros=excludeZeros;
  return true;
 }
 $('span-selector').replaceWith(createSelector({id:'period-span',label:'Periodo',value:String(menu.span),options:SPANS.map(n=>[String(n),n===365?'1 anno':n+' notti']),
  // Resta fermo il bordo destro.
  onChange(chosen){
   const end=first()+menu.span;
   menu.span=Number(chosen);
   if(from!==null)move(Math.max(0,end-menu.span));else show();
  }}));
 $('view-selector').replaceWith(createSelector({id:'recap-view',label:'Vista del Recap',value:mode,options:[['chart','Grafico'],['calendar','Calendario']],
  onChange(chosen){mode=chosen;show();if(mode==='calendar')month.select(marked());}}));
 $('exclude-zeros').onchange=async()=>{
  const mine=turn+1;
  try{if(await reread())refresh();}
  // Lettura fallita: la casella torna a dire ciò che si vede.
  catch(e){if(mine===turn){$('exclude-zeros').checked=withoutZeros;$('episodes').textContent=e.message;}}
 };

 return {
  // trend: le righe di getTrend con catalogMetrics, zeri compresi. left: le date delle notti escluse.
  async load(source,list,trend,left){
   stop();counted.clear();failure='';
   turn++;archive=source;take(list,trend);excluded=left;withoutZeros=false;
   $('trend').hidden=!nights.length;define();
   if($('exclude-zeros').checked&&!await reread())return;
   render();
   // Senza aspettarle: allungherebbero l'import, e la notte che si rilegge perderebbe il fuoco.
   readNotes();
  },
  notes:()=>archive&&readNotes(),
  stop,resume:refresh,
  // La notte scelta nel grafico o nel calendario, o null.
  selected:()=>selected,
  // Passa a un'altra notte.
  select:key=>chart.reveal(key),
  // Le notti che il grafico mostra, senza quelle nascoste.
  nights:()=>days.filter(day=>day.row).map(day=>day.key),
  // Sono arrivati risultati Glasgow: si ridisegna solo se si vedono.
  update(){if(menu.chosen().includes('glasgow'))render();}
 };
}
