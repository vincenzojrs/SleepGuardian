// SPDX-License-Identifier: GPL-3.0-or-later
// Tacche tonde per gli assi dei grafici.

// Passo nella famiglia 1, 2, 2,5, 5 per una potenza di dieci, con al massimo maxTicks tacche.
export function niceScale(lo,hi,maxTicks=5){
 // Un segnale fermo a zero non ha valori negativi da mostrare.
 if(lo===0&&hi===0)hi=1;
 if(lo===hi){lo-=1;hi+=1;}
 // Senza i residui della virgola mobile: 0,30000000000000004 è 0,3.
 const clean=v=>Number(v.toPrecision(12));
 for(let power=10**Math.floor(Math.log10((hi-lo)/maxTicks));;power*=10){
  for(const factor of [1,2,2.5,5]){
   const step=factor*power,first=Math.floor(clean(lo/step)),last=Math.ceil(clean(hi/step));
   if(last-first+1>maxTicks)continue;
   const ticks=Array.from({length:last-first+1},(_,i)=>clean((first+i)*step));
   return {min:ticks[0],max:ticks.at(-1),step,ticks};
  }
 }
}

const TIME_STEPS=[50,100,200,500,1000,2000,5000,10000,15000,30000,60000,120000,300000,600000,900000,1800000,3600000,7200000,10800000,21600000];
// Con i millesimi le etichette sono lunghe: se ne mettono quante ne stanno.
export function timeAxis(start,end,width){
 const most=width<400?3:6,found=niceTimeTicks(start,end,most);
 return found.step<1000?niceTimeTicks(start,end,Math.max(2,Math.min(most,Math.floor(width/110)))):found;
}
export function niceTimeTicks(start,end,maxTicks=6){
 const count=step=>Math.floor(end/step)-Math.ceil(start/step)+1;
 const step=TIME_STEPS.find(s=>count(s)<=maxTicks)??TIME_STEPS.at(-1);
 const ticks=Array.from({length:Math.max(0,count(step))},(_,i)=>(Math.ceil(start/step)+i)*step);
 return {step,ticks:ticks.length?ticks:[start,end]};
}
