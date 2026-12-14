import {getStore} from '@netlify/blobs';
const DAY=86400000;
export default async function(req){
 if(req.method!=='GET')return new Response('Method not allowed',{status:405});
 try{
 const u=new URL(req.url), days=Math.max(1,Math.min(7,Math.floor(Number(u.searchParams.get('days'))||7)));
 const raw=u.searchParams.get('before'),now=Date.now(),end=raw?Date.parse(raw):now+1;
 if(!Number.isFinite(end)||end>now+300000||end<946684800000)return new Response('Invalid before',{status:400});
 const start=end-days*DAY;
 const store=getStore('skudsvik-history-v1');
 const keys=[];for(let t=Math.floor((end-1)/DAY)*DAY;t>=Math.floor(start/DAY)*DAY;t-=DAY)keys.push('day/'+new Date(t).toISOString().slice(0,10));
 const [status,listing,...blocks]=await Promise.all([store.get('status',{type:'json'}),store.list({prefix:'day/'}),...keys.map(key=>store.get(key,{type:'json'}))]);
 const rows=blocks.flatMap(b=>Array.isArray(b)?b:[]).filter(o=>o.time*1000>=start&&o.time*1000<end).sort((a,b)=>a.time-b.time||a.p-b.p);
 const earliest=listing.blobs.map(b=>Date.parse(b.key.slice(4)+'T00:00:00Z')).filter(Number.isFinite).sort((a,b)=>a-b)[0];
 const done=!Number.isFinite(earliest)||start<=earliest;
 return Response.json({source:'Skudsvik',rows,status,nextBefore:done?null:new Date(start).toISOString(),done},{headers:{'Cache-Control':'public, max-age=120','Netlify-CDN-Cache-Control':'public, s-maxage=120','Netlify-Vary':'query=days|before'}});
 }catch(e){console.error('history API',e);return Response.json({error:'Arkivet kunne ikke leses'},{status:503})}
}