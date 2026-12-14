export function decodeStation(data,eventId='',now=Date.now()/1000){
 let j;try{j=JSON.parse(data)}catch{return null}
 if(!j||!['Bunn','Topp'].includes(j.stationId)||!([1,16,17].includes(j.usUnits)))return null;
 if(['Bunn','Topp'].includes(eventId)&&eventId!==j.stationId)return null;
 const n=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b?v:null;
 const time=n(j.dateTime,1,now+300);
 if(time===null||now-time>900||!Number.isInteger(time))return null;
 const temp=v=>!Number.isFinite(v)?null:n(j.usUnits===1?(v-32)*5/9:v,-70,60);
 const rain=v=>!Number.isFinite(v)?null:n(v*(j.usUnits===1?25.4:j.usUnits===16?10:1),0,2000);
 const t=temp(j.outTemp),rh=n(j.outHumidity,0,100);
 if(t===null&&rh===null)return null;
 return {p:j.stationId==='Bunn'?0:2,station:j.stationId,time,t,rh,rain:rain(j.rain),dayRain:rain(j.dayRain),rainRate:rain(j.rainRate),fetched:Math.round(now*1000)};
}
export function parseEvent(block,now=Date.now()/1000){
 const data=[],id=[];for(const line of block.split(/\r?\n/)){
 if(line.startsWith('data:'))data.push(line.slice(5).replace(/^ /,''));
 if(line.startsWith('id:'))id.push(line.slice(3).replace(/^ /,''));
 }return data.length?decodeStation(data.join('\n'),id.at(-1)||'',now):null;
}
export async function capture(){
 const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),4500);
 const result=new Map();let error=null;
 try{
 const r=await fetch('https://sse.skudsvik.no/kongsberg?getcache=1',{headers:{Accept:'text/event-stream'},signal:ctrl.signal,redirect:'error'});
 if(!r.ok||!r.body||!r.headers.get('content-type')?.includes('text/event-stream'))throw Error('Ugyldig SSE-respons: HTTP '+r.status);
 const reader=r.body.getReader(),decoder=new TextDecoder();let buf='';
 while(result.size<2){const {done,value}=await reader.read();if(done)break;
 buf+=decoder.decode(value,{stream:true});
 if(buf.length>262144)throw Error('SSE-pakke for stor');
 let m;while((m=/\r?\n\r?\n/.exec(buf))){const block=buf.slice(0,m.index);buf=buf.slice(m.index+m[0].length);
 const o=parseEvent(block);if(o&&(!result.has(o.p)||result.get(o.p).time<o.time))result.set(o.p,o)}
 }
 }catch(e){error=result.size===2?null:ctrl.signal.aborted?'Tidsgrense nådd':String(e.message).slice(0,160)}
 finally{clearTimeout(timer);ctrl.abort()}
 return {rows:[...result.values()],error:result.size===2?null:error||'Mangler ferske målinger fra én eller begge stasjoner'};
}
export function mergeRows(oldRows,rows){
 const map=new Map(oldRows.map(o=>[o.p+':'+o.time,o]));
 let added=0;for(const o of rows){const key=o.p+':'+o.time;if(!map.has(key)){map.set(key,o);added++}}
 return {rows:[...map.values()].sort((a,b)=>a.time-b.time||a.p-b.p),added};
}