import {getStore} from '@netlify/blobs';
import {capture,mergeRows} from '../lib/skudsvik.mjs';
export const config={schedule:'*/5 * * * *'};
export default async function(){
 const store=getStore({name:'skudsvik-history-v1',consistency:'strong'});
 const at=new Date().toISOString();let received=0,added=0,error=null;
 try{
 const result=await capture();received=result.rows.length;error=result.error;
 const groups=new Map();
 for(const o of result.rows){const key='day/'+new Date(o.time*1000).toISOString().slice(0,10);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o)}
 for(const [key,rows] of groups){
 let saved=false;
 for(let tries=0;tries<3;tries++){
 const old=await store.getWithMetadata(key,{type:'json'});
 const next=mergeRows(old?.data||[],rows);
 if(!next.added){saved=true;break}
 const write=await store.setJSON(key,next.rows,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
 if(write.modified){added+=next.added;saved=true;break}
 }
 if(!saved)throw Error('Samtidig arkivskriving; avbrutt uten overskriving');
 }
 }catch(e){error=String(e.message).slice(0,160)}
 const status={at,received,added,error};
 await store.setJSON('status',status);
 console.log(JSON.stringify(status));
 return new Response(null,{status:204});
}