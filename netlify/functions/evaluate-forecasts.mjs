import {getStore} from '@netlify/blobs';
import {leads,matchHour} from '../lib/forecast-skill.mjs';
export const config={schedule:'35 * * * *'};
const H=3600000;
const day=t=>new Date(t).toISOString().slice(0,10);
export default async function(){
 const scores=getStore({name:'skivaer-skill-v1',consistency:'strong'}),forecast=getStore('skivaer-forecast-v1'),obs=getStore('skudsvik-history-v1');
 const now=Date.now(),targetMs=Math.floor(now/H)*H,target=targetMs/1000;
 let status={at:new Date(now).toISOString(),target,matched:0,snapshots:0,error:null,saved:false};
 try{
 const hours=[...new Set(leads.flatMap(h=>[targetMs-h*H-H,targetMs-h*H]))];
 const [lists,days]=await Promise.all([Promise.all(hours.map(t=>forecast.list({prefix:'snapshot/'+new Date(t).toISOString().slice(0,13)}))),Promise.all([...new Set([day(targetMs-600000),day(targetMs+600000)])].map(d=>obs.get('day/'+d,{type:'json'})))]);
 const keys=[...new Set(lists.flatMap(l=>l.blobs.map(b=>b.key)))].filter(k=>{const at=Date.parse(k.slice(9));return Number.isFinite(at)&&leads.some(h=>Math.abs((targetMs-at)/H-h)<=.5)});
 const snapshots=(await Promise.all(keys.map(k=>forecast.get(k,{type:'json'})))).filter(s=>s&&s.schema===1&&Number.isFinite(s.archived));
 const observations=days.flatMap(d=>Array.isArray(d)?d:[]);
 const rows=matchHour(target,observations,snapshots);
 status.snapshots=snapshots.length;status.matched=rows.length;
 const key='day/'+day(targetMs);
 for(let tries=0;tries<3;tries++){
 const old=await scores.getWithMetadata(key,{type:'json'}),hours=old?.data?.hours||{};
 if(!hours[target]||rows.length>=hours[target].length)hours[target]=rows;
 const result=await scores.setJSON(key,{hours},old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
 if(result.modified){status.saved=true;break}
 }
 if(!status.saved)throw Error('Concurrent archive write');
 }catch(e){status.error=String(e.message).slice(0,200)}
 await scores.setJSON('status',status);console.log(JSON.stringify(status));return new Response(null,{status:204});
}