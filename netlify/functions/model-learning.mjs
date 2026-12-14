import {getStore} from '@netlify/blobs';
import {policy} from '../lib/model-learning.mjs';
export default async function(req){if(req.method!=='GET')return new Response(null,{status:405});try{
 const store=getStore({name:'skivaer-learning-v1',consistency:'strong'}),date=new URL(req.url).searchParams.get('date'),status=await store.get('status',{type:'json'});
 if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return new Response(null,{status:400});
 const key=date?'report/'+date:status?.report;const report=key?await store.get(key,{type:'json'}):null;
 if(date&&!report)return Response.json({error:'Report not found'},{status:404});
 return Response.json({schema:1,mode:'shadow',policy,status,report},{headers:{'Cache-Control':'public,max-age=300','Netlify-Vary':'query=date'}});
 }catch(e){return Response.json({error:'Model learning archive unavailable'},{status:503})}}