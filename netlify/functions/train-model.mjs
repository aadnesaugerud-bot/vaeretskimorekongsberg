import {getStore} from '@netlify/blobs';
import {DAY,policy,makeSamples,train,forward} from '../lib/model-learning.mjs';
export const config={schedule:'50 2 * * *'};
const date=t=>new Date(t).toISOString().slice(0,10);
export default async function(){
 const input=getStore({name:'skivaer-skill-v1',consistency:'strong'}),output=getStore({name:'skivaer-learning-v1',consistency:'strong'});
 const now=Date.now(),end=Math.floor(now/DAY)*DAY,day=date(now);
 let status={at:new Date(now).toISOString(),mode:'shadow',saved:false,report:null,error:null};
 try{
 const key='report/'+day,existing=await output.get(key,{type:'json'});
 if(existing){status.saved=true;status.report=key;status.eligible=Object.values(existing.groups||{}).filter(g=>g.state==='passed_shadow_gate').length;status.reused=true}
 else{
 const dates=Array.from({length:policy.lookbackDays},(_,i)=>date(end-(i+1)*DAY));
 const blocks=[];for(let i=0;i<dates.length;i+=8)blocks.push(...await Promise.all(dates.slice(i,i+8).map(d=>input.get('day/'+d,{type:'json'}))));
 const prior=await Promise.all(Array.from({length:5},(_,i)=>output.get('report/'+date(end-(i+1)*DAY),{type:'json'})));
 const samples=makeSamples(blocks.flatMap(b=>Object.values(b?.hours||{}).flat()));
 const groups=train(samples,now),prospective=forward(samples,prior,end-DAY);
 const created=Date.now(),report={schema:1,mode:'shadow',created,asOf:now,policy,groups,prospective:{day:date(end-DAY),groups:prospective},sampleCount:samples.length,daysPresent:blocks.filter(Boolean).length};
 const result=await output.setJSON(key,report,{onlyIfNew:true});if(!result.modified)throw Error('Concurrent report creation; no overwrite');
 status.saved=true;status.report=key;status.eligible=Object.values(groups).filter(g=>g.state==='passed_shadow_gate').length;status.sampleCount=samples.length;
 }
 }catch(e){status.error=String(e.message).slice(0,200)}
 await output.setJSON('status',status);console.log(JSON.stringify(status));return new Response(null,{status:204});
}