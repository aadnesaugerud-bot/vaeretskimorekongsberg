import {getStore} from '@netlify/blobs';
import {historicalTargets,chooseSnapshots,historicalModelRows} from '../lib/trend-history.mjs';
const D=86400;
const day=t=>new Date(t*1000).toISOString().slice(0,10);
export default async function(req){
 if(req.method!=='GET')return new Response(null,{status:405});
 const now=Date.now()/1000,targets=historicalTargets(now),start=targets[0]-5400,errors={};let observations=[],modeled=[];
 const obs=getStore('skudsvik-history-v1'),forecast=getStore('skivaer-forecast-v1');
 const days=[...new Set([day(start),day(now)])];
 await Promise.all([
 (async()=>{try{const blocks=await Promise.all(days.map(d=>obs.get('day/'+d,{type:'json'})));observations=blocks.flatMap(b=>Array.isArray(b)?b:[]).filter(r=>[0,2].includes(r.p)&&Number.isFinite(r.time)&&r.time>=now-13*3600&&r.time<=now)}catch(e){errors.observations=String(e.message).slice(0,160)}})(),
 (async()=>{try{const lists=await Promise.all(days.map(d=>forecast.list({prefix:'snapshot/'+d})));const choices=chooseSnapshots(targets,lists.flatMap(l=>l.blobs.map(b=>b.key))),keys=[...new Set(choices.map(c=>c.key).filter(Boolean))];const values=await Promise.all(keys.map(k=>forecast.get(k,{type:'json'})));modeled=historicalModelRows(choices,Object.fromEntries(keys.map((k,i)=>[k,values[i]])))}catch(e){errors.models=String(e.message).slice(0,160)}})()
 ]);
 return Response.json({schema:1,at:now,observations,modeled,errors},{headers:{'Cache-Control':'public,max-age=300','Netlify-CDN-Cache-Control':'public,s-maxage=900'}});
}