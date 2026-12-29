// SPDX-License-Identifier: GPL-3.0-or-later
// Dati di un sensore esterno: anteprima, mappatura di colonne e unità, conferma dei canali e import.
import {clock,duration,number,dateLong,datePrep,shiftText} from './format.js';
import {alignmentFields,offsetText,droppedText,changeText} from './alignment.js';
import {timeAxis} from './axes.js';

const $=id=>document.getElementById(id);
const KINDS={manifest:'Registrazione con manifest',logger:'CSV del logger',plain:'CSV'};
const item=text=>{const li=document.createElement('li');li.textContent=text;return li;};

// run(worker, messaggio, avanzamento) -> risultato. busy(): inizia una scrittura. done(testo): finita; failed(testo): non riuscita.
export function createSensorImport({run,status,busy,done,failed,intervals}){
 // current: ciò che si vede corrisponde a ciò che si salverebbe.
 let files=[],found=null,turn=0,current=false,edits=new Map();
 const inputs=[$('sensor-files'),$('sensor-folder')];
 const ask=(method,options,progress)=>run('polar-worker.js',{method,files,options},progress);
 // La pagina del sensore prende il posto delle viste. Cambiando vista resta in cima, con le scelte fatte.
 const page=$('sensor-preview').parentElement,linking=value=>page.classList.toggle('linking',value);
 addEventListener('popstate',()=>linking(false));
 const close=()=>{turn++;files=[];found=null;$('sensor-preview').hidden=true;linking(false);};
 // Chi ha aperto la pagina: chiudendola il fuoco torna lì.
 let opener=null;
 const back=()=>(opener?.isConnected&&opener.checkVisibility()&&!opener.disabled?opener:$('add')).focus();
 // Durante l'import la scelta è fatta: non si annulla e non si cambia.
 const lock=value=>{$('sensor-preview').disabled=value;};
 const show=(id,value)=>{$(id+'-field').hidden=!value;};

 // Ciò che si è scritto: vale dalla seconda anteprima.
 function options(){
  if(!found){const zone=$('sensor-zone').value.trim();return {...(zone&&{zone}),...fields.options()};}
  const zone=$('sensor-zone').value.trim(),start=$('sensor-start').value,rate=$('sensor-rate').value;
  return {zone,...fields.options(),...(start&&{start:Date.parse(start+'Z')}),...(found.kind!=='manifest'&&{rate:Number(rate)>0?Number(rate):null}),
   ...(found.kind==='plain'&&{time:{column:$('sensor-time').value,unit:$('sensor-time-unit').value}})};
 }
 const fields=alignmentFields('sensor',()=>look());
 async function look(){
  const mine=++turn,asked=options();
  current=false;
  $('sensor-confirm').disabled=true;status('Lettura dei dati del sensore.');
  try{
   const read=await ask('previewSensor',asked);
   if(mine!==turn)return;
   found=read;current=true;render();status('');
  }catch(e){if(mine===turn)status(e.message);}
 }
 function channelRow(c){
  const edit=edits.get(c.column)??{checked:!c.error,name:c.name,unit:c.unit};
  edits.set(c.column,edit);
  const tr=document.createElement('tr'),cells=[0,1,2,3].map(()=>tr.appendChild(document.createElement('td')));
  const check=document.createElement('input'),label=document.createElement('label'),name=document.createElement('input'),unit=document.createElement('input');
  check.type='checkbox';check.checked=edit.checked&&!c.error;check.disabled=!!c.error;check.onchange=()=>{edit.checked=check.checked;ready();};
  label.className='ap-casella';label.append(check,c.column);cells[0].append(label);
  for(const [input,key,text,cell] of [[name,'name','Nome',cells[1]],[unit,'unit','Unità',cells[2]]]){
   input.value=edit[key];input.ariaLabel=`${text} del canale ${c.column}`;input.disabled=!!c.error;input.oninput=()=>{edit[key]=input.value;ready();};cell.append(input);
  }
  const {count,excluded,absent,min,max}=c.summary;
  cells[3].append(c.error??`${number(count)} campioni da ${number(min)} a ${number(max)}`+(excluded?`, ${number(excluded)} esclusi`:'')+(absent?`, ${number(absent)} assenti`:''));
  if(c.problemCount){
   const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');list.className='warning ap-avviso';
   summary.textContent=c.problemCount===1?'1 riga scartata':`${number(c.problemCount)} righe scartate`;
   list.append(...c.problems.map(p=>item(`${p.file?p.file+', ':''}riga ${number(p.line)}: ${p.message}`)));
   if(c.problemCount>c.problems.length)list.append(item(`Altri ${number(c.problemCount-c.problems.length)} problemi.`));
   details.append(summary,list);cells[3].append(details);
  }
  return tr;
 }
 const selected=()=>(found?.channels??[]).filter(c=>!c.error&&edits.get(c.column).checked)
  .map(c=>({column:c.column,name:edits.get(c.column).name.trim()||c.column,unit:edits.get(c.column).unit.trim()}));
 const open=()=>!!found.change&&!found.change.choice;
 // Perché non si può collegare, o niente.
 const why=()=>found.needsStart?'Per collegare, scrivi quando è iniziata la registrazione.':!found.nights.length?'Nessuna notte si sovrappone: non si può collegare.'
  :open()?'Per collegare, scegli come si è comportato l\'orologio al cambio d\'ora.':!selected().length?'Scegli almeno un canale.':'';
 function ready(){
  const count=selected().length,reason=why();
  $('sensor-why').textContent=reason;
  $('sensor-confirm').textContent=count?`Collega ${count===1?'1 canale':number(count)+' canali'}`:'Collega';
  $('sensor-confirm').disabled=!current||!!reason;
 }
 // Ventilatore e sensore della notte scelta, sullo stesso asse.
 function timeline(){
  const box=$('sensor-timeline'),night=found?.nights.find(n=>n.key===$('sensor-night').value),pap=night?intervals(night.key):[];
  const {start,end}=found??{};
  box.hidden=!pap.length||!(end>start);
  $('sensor-overlap').textContent=box.hidden?'':`Sensore dalle ${clock(start).slice(0,5)} alle ${clock(end).slice(0,5)}, in comune con il ventilatore ${duration(night.overlapSeconds/3600)}.`;
  if(box.hidden)return box.replaceChildren();
  const from=Math.min(start,pap[0][0]),to=Math.max(end,pap.at(-1)[1]),at=t=>(t-from)/(to-from)*100;
  const make=(tag,className,...content)=>{const e=document.createElement(tag);e.className=className;e.append(...content);return e;};
  const span=(className,a,b)=>{const e=make('span',className);e.style.left=at(a)+'%';e.style.width=at(b)-at(a)+'%';return e;};
  const line=(label,...marks)=>make('div','strip-row',make('span','strip-label',label),make('div','strip-track',...marks));
  const ticks=timeAxis(from,to,600).ticks.filter(t=>at(t)>3&&at(t)<97).map(t=>{const e=make('span','strip-time',clock(t).slice(0,5));e.style.left=at(t)+'%';return e;});
  box.replaceChildren(line('Ventilatore',...pap.map(([a,b])=>span('strip-interval',a,b))),line('Sensore',span('strip-interval sensor-span',start,end)),line('',...ticks));
 }
 function render(){
  const {kind,zone,start,end,shift,anchor,needsStart,warnings,events,pauses,channels,nights,night,known,columns,time,change,offset,dropped}=found;
  const manual=anchor.kind==='manual';
  $('sensor-times').textContent=[KINDS[kind],
   needsStart?'manca l\'ora: scrivi quando è iniziata la registrazione':start===null?'nessun campione leggibile':`orologio del ventilatore: dalle ${clock(start)} alle ${clock(end)}`,
   shiftText(shift),offsetText(offset),droppedText(dropped),open()?changeText(change):'',
   !needsStart&&manual?'ora inserita a mano':'',
   anchor.deviationMs?`le due ore del logger differiscono di ${number(anchor.deviationMs)} ms: vale la prima`:'',
   events?`eventi: ${number(events)}`:'',
   pauses.count?`pause: ${number(pauses.count)}`:'',
   known?`già collegata alla notte ${datePrep('del',known.night)}: si aggiorna`:''].filter(Boolean).join(' · ');
  fields.show(found);
  $('sensor-warnings').replaceChildren(...warnings.map(item));
  show('sensor-zone',!manual);show('sensor-start',manual);show('sensor-rate',kind!=='manifest');show('sensor-time',kind==='plain');show('sensor-unit',kind==='plain');
  $('sensor-zone').value=zone;
  if(kind!=='manifest')$('sensor-rate').value=channels[0]?.rate??'';
  if(kind==='plain'){$('sensor-time').replaceChildren(...columns.map(c=>new Option(c,c,false,c===time.column)));$('sensor-time-unit').value=time.unit;}
  $('sensor-channels').tBodies[0].replaceChildren(...channels.map(channelRow));
  const chosen=nights.some(n=>n.key===known?.night)?known.night:night;
  $('sensor-night').replaceChildren(...nights.length?nights.map(n=>new Option(`${dateLong(n.key)} · in comune circa ${duration(n.overlapSeconds/3600)}`,n.key,n.key===chosen,n.key===chosen))
   :[new Option(needsStart?'scrivi prima l\'ora di inizio':'nessuna notte si sovrappone','')]);
  timeline();
  ready();
 }
 for(const input of inputs)input.onchange=()=>{
  if(!input.files.length)return;
  if(!$('polar-preview').hidden)$('polar-cancel').click();
  if($('sensor-preview').hidden)opener=document.activeElement;
  files=[...input.files];input.value='';found=null;current=false;edits=new Map();lock(false);
  for(const id of ['sensor-zone','sensor-start','sensor-rate'])$(id).value='';
  $('sensor-times').textContent='';$('sensor-warnings').replaceChildren();$('sensor-channels').tBodies[0].replaceChildren();$('sensor-night').replaceChildren();
  $('sensor-timeline').replaceChildren();$('sensor-timeline').hidden=true;$('sensor-overlap').textContent=$('sensor-why').textContent='';$('sensor-confirm').textContent='Collega';
  $('sensor-preview').hidden=false;linking(true);show('sensor-zone',true);fields.reset();
  $('sensor-title').focus();
  look();
 };
 for(const id of ['sensor-zone','sensor-start','sensor-rate','sensor-time','sensor-time-unit'])$(id).onchange=look;
 $('sensor-night').onchange=timeline;
 $('sensor-other').onclick=()=>inputs[0].click();
 $('sensor-cancel').onclick=()=>{close();status('');back();};
 $('sensor-confirm').onclick=async()=>{
  const night=$('sensor-night').value,chosen={...options(),night,channels:selected()};
  busy();lock(true);
  try{
   await ask('importSensor',chosen,({done,total})=>status(`Import del sensore: file ${number(done+1)} di ${number(total)}. Tieni aperta la pagina.`));
   close();
   await done(`Dati del sensore collegati alla notte ${datePrep('del',night)}.`);
   if(document.activeElement===document.body)back();
  }catch(e){lock(false);failed(e.message);}
 };
 return {disabled(value){for(const input of inputs)input.disabled=value;}};
}
