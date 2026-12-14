import {getStore} from '@netlify/blobs';
import {summarize,leads} from '../lib/forecast-skill.mjs';
export default async function(req){if(req.method!=='GET')return new Response(null,{status:405});try{
 const days=Number(new URL(req.url).searchParams.get('days'))===30?30:7;
 const store=getStore('skivaer-skill-v1'),forecast=getStore('skivaer-forecast-v1'),now=Date.now(),start=now-days*86400000;
 const keys=[];for(let t=Math.floor(now/86400000)*86400000;t>=Math.floor(start/86400000)*86400000;t-=86400000)keys.push('day/'+new Date(t).toISOString().slice(0,10));
 const [status,forecastStatus,...blocks]=await Promise.all([store.get('status',{type:'json'}),forecast.get('status',{type:'json'}),...keys.map(k=>store.get(k,{type:'json'}))]);
 const rows=blocks.flatMap(b=>Object.values(b?.hours||{}).flat()).filter(r=>r.target*1000>=start&&r.target*1000<=now);
 return Response.json({schema:1,days,status,forecastStatus,leads,groups:summarize(rows),from:new Date(start).toISOString(),to:new Date(now).toISOString()},{headers:{'Cache-Control':'public,max-age=300','Netlify-CDN-Cache-Control':'public,s-maxage=600','Netlify-Vary':'query=days'}});
 }catch(e){console.error(e);return Response.json({error:'Treffsikkerhetsarkiv utilgjengelig'},{status:503})}}