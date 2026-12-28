// SPDX-License-Identifier: GPL-3.0-or-later
// Lettore minimo di SQLite, sola lettura: le righe di una tabella con rowid. Serve alle pubblicazioni v1 di schema 1.
const broken=()=>Error('Database SQLite illeggibile.');

// -> generatore che produce [valore, ...] nell'ordine delle colonne, una riga alla volta.
export function* iterateTable(bytes,name){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),text=new TextDecoder('utf-8',{fatal:true});
 if(bytes.length<100||text.decode(bytes.subarray(0,15))!=='SQLite format 3'||view.getUint32(56)!==1)throw broken();
 const size=view.getUint16(16)===1?65536:view.getUint16(16),usable=size-bytes[20];
 if(size<512)throw broken();
 // Ogni pagina si usa una volta sola: un database guasto non fa girare a vuoto.
 const seen=new Set();
 const page=n=>{if(!n||n*size>bytes.length||seen.has(n))throw broken();seen.add(n);return (n-1)*size;};
 function varint(at){
  let value=0;
  for(let i=0;i<8;i++){const byte=bytes[at+i];value=value*128+(byte&127);if(byte<128)return [value,at+i+1];}
  return [value*256+bytes[at+8],at+9];
 }
 function payload(at,length){
  const most=usable-35,least=Math.floor((usable-12)*32/255)-23,spill=least+(length-least)%(usable-4);
  const local=length<=most?length:spill<=most?spill:least;
  const out=new Uint8Array(length);
  out.set(bytes.subarray(at,at+local));
  let done=local,next=done<length?view.getUint32(at+local):0;
  while(done<length){
   const start=page(next),part=Math.min(usable-4,length-done);
   out.set(bytes.subarray(start+4,start+4+part),done);
   next=view.getUint32(start);done+=part;
  }
  return out;
 }
 // Il formato di un record: lunghezza dell'intestazione, un tipo per colonna, poi i valori.
 function values(data){
  const cell=new DataView(data.buffer),next=at=>{let value=0;for(let i=0;i<8;i++){const byte=data[at+i];value=value*128+(byte&127);if(byte<128)return [value,at+i+1];}throw broken();};
  let [header,at]=next(0),body=header;const out=[];
  while(at<header){
   let type;[type,at]=next(at);
   if(type>=12){const length=Math.floor((type-12)/2),part=data.subarray(body,body+length);out.push(type%2?text.decode(part):part);body+=length;}
   else if(type>=1&&type<=6){const length=[1,2,3,4,6,8][type-1];let value=0n;for(let i=0;i<length;i++)value=value<<8n|BigInt(data[body+i]);out.push(Number(BigInt.asIntN(length*8,value)));body+=length;}
   else if(type===7){out.push(cell.getFloat64(body));body+=8;}
   else out.push(type===8?0:type===9?1:null);
   if(body>data.length)throw broken();
  }
  return out;
 }
 function* walk(n){
  const start=page(n),head=start+(n===1?100:0),type=bytes[head],cells=view.getUint16(head+3);
  if(type!==5&&type!==13)throw broken();
  for(let i=0;i<cells;i++){
   let at=start+view.getUint16(head+(type===5?12:8)+i*2);
   if(type===5)yield* walk(view.getUint32(at));
   else{
    let length;[length,at]=varint(at);[,at]=varint(at);
    if(length>bytes.length)throw broken();
    yield values(payload(at,length));
   }
  }
  if(type===5)yield* walk(view.getUint32(head+8));
 }
 let table;
 for(const row of walk(1))if(row[0]==='table'&&row[1]===name){table=row;break;}
 if(!table)throw broken();
 seen.clear();
 yield* walk(table[3]);
}

// -> [[valore, ...], ...] nell'ordine delle colonne.
export const readTable=(bytes,name)=>[...iterateTable(bytes,name)];
