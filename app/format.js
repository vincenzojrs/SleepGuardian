// SPDX-License-Identifier: GPL-3.0-or-later
// Numeri, durate, orari e nomi come li mostra la pagina.
export const number=(v,maxFractionDigits=2,minFractionDigits=0)=>Number.isFinite(v)?v.toLocaleString('it-IT',{useGrouping:'always',minimumFractionDigits:minFractionDigits,maximumFractionDigits:maxFractionDigits,signDisplay:'negative'}):'-';
export function duration(hours){const minutes=Math.round(hours*60);return `${Math.floor(minutes/60)} h ${String(minutes%60).padStart(2,'0')}`;}
// Ora dell'apparecchio, senza conversioni di fuso.
export const clock=(time,thousandths=false)=>new Date(time).toISOString().slice(11,thousandths?23:19).replace('.',',');
export function clockAxis(time,stepMs){
 if(stepMs>=60000&&time%60000===0)return clock(time).slice(0,5);
 return clock(time,stepMs<1000);
}
const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;
const DAY_TITLE=new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const DAY_LONG=new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const DAY_SHORT=new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',timeZone:'UTC'});
const DAY_SHORT_YEAR=new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function dayUtc(key){
 if(typeof key!=='string'||!ISO_DAY.test(key))return null;
 const ms=Date.parse(key+'T00:00:00Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===key?ms:null;
}
export function dateTitle(key){
 const ms=dayUtc(key);
 if(ms===null)return String(key);
 const text=DAY_TITLE.format(ms);
 return text[0].toUpperCase()+text.slice(1);
}
export function dateLong(key){const ms=dayUtc(key);return ms===null?String(key):DAY_LONG.format(ms);}
// "dell'8", "all'11": davanti a otto e undici la preposizione si apostrofa.
export function datePrep(prep,key){
 const day=Number(String(key).slice(8));
 return (day===8||day===11?{del:"dell'",dal:"dall'",al:"all'"}[prep]:prep+' ')+dateLong(key);
}
export function dateShort(key,withYear=false){const ms=dayUtc(key);return ms===null?String(key):(withYear?DAY_SHORT_YEAR:DAY_SHORT).format(ms).replace(/\./g,'');}
export const NAMES={'Flow.40ms':'Flusso','Press.40ms':'Pressione ad alta risoluzione','MaskPress.2s':'Pressione in maschera','Press.2s':'Pressione IPAP','EprPress.2s':'Pressione EPAP','Leak.2s':'Perdite','RespRate.2s':'Frequenza respiratoria','TidVol.2s':'Volume corrente','MinVent.2s':'Ventilazione al minuto','TgtVent.2s':'Ventilazione obiettivo','Snore.2s':'Russamento','FlowLim.2s':'Limitazione di flusso',
 'PRS1.Flow':'Flusso','PRS1.Pressure':'Pressione impostata','PRS1.EPAP':'EPAP impostata','PRS1.IPAP':'IPAP impostata','PRS1.MaskPressure':'Pressione in maschera','PRS1.TotalLeak':'Perdite totali, sfiato compreso','PRS1.SnoreCount':'Russamenti','PRS1.FlexPressure':'Pressione Flex media','PRS1.AveragePressure':'Pressione media',
 'glasgow':'Glasgow','polar:ecg':'ECG','polar:hr':'Frequenza cardiaca','polar:rr':'Intervalli R-R','polar:hrv':'HRV (RMSSD, candidato)'};
// I canali dei sensori si chiamano sensor:<unità>:<nome>.
export const sensorName=label=>label.split(':').slice(2).join(':');
const UNITS={index:'indice','count/interval':'per intervallo'};
export const unitName=unit=>UNITS[unit]??unit;
// Motivi e avvisi di Glasgow, scritti in inglese nel motore come nella v1.
const GLASGOW={'High-resolution flow unavailable. Import BRP EDF data.':'manca il flusso ad alta risoluzione (file BRP).',
 'No analyzable 25 Hz flow with complete inspirations.':'nessun flusso a 25 Hz con inspirazioni complete.',
 'Skipped flow segment: expected 25 Hz.':'Escluso un tratto di flusso non a 25 Hz.',
 'No complete inspirations in a flow run; its duration is excluded.':'Un tratto senza inspirazioni complete non è contato.',
 'Flow run shorter than 51 samples excluded.':'Escluso un tratto di flusso più corto di 51 campioni.',
 'Manca una parte del flusso.':'manca una parte del flusso.',
 'Less than five minutes analyzed; interpret short runs cautiously.':'Meno di cinque minuti analizzati: leggere con cautela.'};
export const glasgowText=text=>GLASGOW[text]??text.replace('Unsupported flow unit:','unità del flusso non supportata:');
// Lo scarto che l'esportatore ha già messo negli orari.
export const shiftText=({applied,offsetNs})=>applied?`scarto di ${number(Number(BigInt(offsetNs))/1e9)} s già applicato`:'nessuno scarto applicato dall\'esportatore';
// Errori del lettore PolarPAP, scritti in inglese nel motore come nella v1.
const POLAR=[[/session\.json not found/,'manca session.json: scegli una cartella di sessione completa o il suo ZIP.'],[/^Missing (\w+) CSV/,'manca il file $1.'],
 [/^Duplicate file name.*: /,'file ripetuto: '],[/^Invalid time zone/,'fuso non valido.'],[/not monotonic/,'gli orari tornano indietro sull\'orologio del ventilatore: la registrazione va divisa al cambio d\'ora.'],
 [/^Unsupported PolarPAP session schema/,'versione di PolarPAP non supportata.']];
export function polarText(message){
 const found=POLAR.find(([pattern])=>pattern.test(message));
 return found?'Registrazione Polar: '+message.match(found[0])[0].replace(found[0],found[1])+(found[0].source.endsWith(': ')?message.replace(found[0],''):''):message;
}
const EVENTS={'Obstructive apnea':'Apnea ostruttiva','Central apnea':'Apnea centrale','Apnea':'Apnea','Hypopnea':'Ipopnea',
 'RERA':'RERA','Clear airway apnea':'Apnea a vie aperte','Flow limitation':'Limitazione di flusso','Vibratory snore':'Russamento vibratorio','Variable breathing':'Respiro variabile','Periodic breathing':'Respiro periodico','Large leak':'Perdita elevata','Pressure pulse':'Impulso di pressione'};
export const eventName=text=>Object.hasOwn(EVENTS,text)?EVENTS[text]:text;
export const timeSpan=({start,end})=>end>start?`${clock(start)} - ${clock(end)}`:clock(start);
// Che cosa c'è allegato a una nota, senza ripetizioni.
const MEDIA={image:'foto',audio:'audio',video:'video'};
export const mediaKinds=media=>[...new Set(media.map(m=>MEDIA[m.type.split('/')[0]]??'file'))];
// Ciò che si legge passando sopra una nota o un evento.
export function noteTip(note){
 const kinds=[...note.text?['testo']:[],...mediaKinds(note.media)];
 return [timeSpan(note),kinds.join(', ')||'testo',note.title].filter(Boolean).join(' · ');
}
const SENSOR_EVENTS={marcatore:'Marcatore',wifi_spento:'Wi-Fi spento',contrazione:'Contrazione',difetto:'Difetto',nota:'Nota',punta:'Contrazione punta',breve:'Contrazione breve',lunga:'Contrazione lunga'};
const sensorEventName=type=>Object.hasOwn(SENSOR_EVENTS,type)?SENSOR_EVENTS[type]:type;
// Gli eventi dell'apparecchio hanno text e durata in secondi, quelli di un sensore type e, a volte, end.
// value di un sensore: si legge solo se è un testo, un numero non dice che cosa misura.
export function eventTip({time,end,text,type,duration,value}){
 const seconds=duration||(end-time)/1000;
 return [clock(time),text===undefined?sensorEventName(type):eventName(text),seconds>0&&`${number(seconds)} s`,Number.isNaN(Number(value))&&value].filter(Boolean).join(' · ');
}
// Le annotazioni di PolarPAP; un tipo nuovo si mostra con il suo nome.
const ANNOTATIONS={awakening:'Risveglio',movement:'Movimento',manual:'Annotazione',noise:'Rumore (automatico)',
 anomaly_hr:'Anomalia battito (confermata)',anomaly_rr:'Anomalia R-R (confermata)',anomaly_rmssd:'Anomalia HRV (confermata)'};
export const annotationName=type=>Object.hasOwn(ANNOTATIONS,type)?ANNOTATIONS[type]:type;
const COUNTS=['','un','due','tre','quattro','cinque','sei','sette','otto','nove'];
// La riga sotto la data della notte.
export function nightSummary({usage,estimated,origin,end,intervals,polar,sensors}){
 const n=intervals.length,hm=time=>clock(time).slice(0,5);
 const used=`${duration(usage)} ${estimated?'registrate, riepilogo assente':'di uso'}`+(n?` in ${COUNTS[n]??number(n)} ${n===1?'tratto':'tratti'}`:'');
 const data=['PAP',...polar.length?['Polar']:[],...sensors.length?['sensori']:[]].join(', ');
 return `${n?`Dalle ${hm(origin)} alle ${hm(end)}, `:''}${used}. Dati: ${data}.`;
}
