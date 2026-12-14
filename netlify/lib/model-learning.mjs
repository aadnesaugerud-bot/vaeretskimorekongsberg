import {leads,stations} from './forecast-skill.mjs';
export const DAY=86400000,HOUR=3600000;
export const standard={metno_nordic:.55,ecmwf_ifs:.25,icon_seamless:.12,gfs_seamless:.08};
export const policy={lookbackDays:30,trainDays:14,trainMin:168,testDays:7,testMin:84,minImprovement:.05,mode:'shadow'};
const finite=Number.isFinite, clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
export function modelIds(lead){return Object.keys(standard).filter(id=>lead<48||id!=='metno_nordic')}
export function makeSamples(rows){
 const groups=new Map();
 for(const r of rows){
 if(!stations.includes(r.p)||!leads.includes(r.lead)||!['t','rh'].includes(r.metric)||!modelIds(r.lead).includes(r.source)||![r.target,r.obsTime,r.issued,r.observed,r.predicted].every(finite))continue;
 if(!Number.isInteger(r.target)||Math.abs(r.obsTime-r.target)>600||r.issued>=r.obsTime*1000||Math.abs((r.target*1000-r.issued)/HOUR-r.lead)>.5)continue;
 if(r.metric==='rh'&&(r.observed<0||r.observed>100||r.predicted<0||r.predicted>100))continue;
 const group=[r.p,r.metric,r.lead].join(':'),k=[group,r.target,r.issued,r.obsTime,r.observed].join('|');
 if(!groups.has(k))groups.set(k,{group,target:r.target*1000,issued:r.issued,observedAt:r.obsTime*1000,observed:r.observed,metric:r.metric,lead:r.lead,values:{},bad:false});
 const s=groups.get(k);if(Object.hasOwn(s.values,r.source)&&s.values[r.source]!==r.predicted)s.bad=true;s.values[r.source]=r.predicted;
 }
 const unique=new Map();
 for(const s of groups.values()){if(s.bad||!modelIds(s.lead).every(id=>finite(s.values[id])))continue;const k=s.group+'|'+s.target,old=unique.get(k),distance=Math.abs(s.target-s.issued-s.lead*HOUR);if(!old||distance<Math.abs(old.target-old.issued-old.lead*HOUR)||(distance===Math.abs(old.target-old.issued-old.lead*HOUR)&&s.issued<old.issued))unique.set(k,s)}
 return [...unique.values()].sort((a,b)=>a.target-b.target);
}
export function defaults(ids){const total=ids.reduce((s,id)=>s+standard[id],0);return Object.fromEntries(ids.map(id=>[id,standard[id]/total]))}
export function predict(sample,weights,bias={}){const n=Object.keys(weights).reduce((s,id)=>s+weights[id]*(sample.values[id]+(bias[id]||0)),0);return sample.metric==='rh'?clamp(n,0,100):n}
export function metrics(samples,weights,bias={}){if(!samples.length)return {n:0,mae:null,rmse:null,bias:null};const e=samples.map(s=>predict(s,weights,bias)-s.observed);return {n:e.length,mae:avg(e.map(Math.abs)),rmse:Math.sqrt(avg(e.map(x=>x*x))),bias:avg(e)}}
function spanDays(a){return a.length?(a.at(-1).target-a[0].target)/DAY:0}
export function train(samples,asOf){
 const groups={};const end=Math.floor(asOf/DAY)*DAY,start=end-policy.lookbackDays*DAY,testStart=end-policy.testDays*DAY;
 for(const p of stations)for(const metric of ['t','rh'])for(const lead of leads){
 const key=[p,metric,lead].join(':'),ids=modelIds(lead),base=defaults(ids),trainEnd=testStart-lead*HOUR-.5*HOUR;
 const all=samples.filter(s=>s.group===key&&s.target>=start&&s.target<end&&s.observedAt<asOf);
 const training=all.filter(s=>s.target<trainEnd&&s.observedAt<trainEnd),testing=all.filter(s=>s.target>=testStart&&s.issued>=trainEnd);
 const info={p,metric,lead,ids,standard:base,trainN:training.length,testN:testing.length,trainSpanDays:spanDays(training),testSpanDays:spanDays(testing),trainEnd,testStart,testEnd:end,state:'insufficient',candidate:null,baseline:null,validation:null,improvement:null};
 if(training.length<policy.trainMin||spanDays(training)<policy.trainDays-1||testing.length<policy.testMin||spanDays(testing)<policy.testDays-1){groups[key]=info;continue}
 const limit=metric==='t'?3:10,eps=metric==='t'?.25:2;
 const bias=Object.fromEntries(ids.map(id=>[id,clamp(-avg(training.map(s=>s.values[id]-s.observed))*.5,-limit,limit)]));
 const raw=Object.fromEntries(ids.map(id=>[id,1/Math.max(eps,avg(training.map(s=>Math.abs(s.values[id]+bias[id]-s.observed))))]));
 const total=Object.values(raw).reduce((a,b)=>a+b,0),weights=Object.fromEntries(ids.map(id=>[id,.5*base[id]+.5*raw[id]/total]));
 const baseline=metrics(testing,base),validation=metrics(testing,weights,bias),improvement=baseline.mae>0?(baseline.mae-validation.mae)/baseline.mae:null;
 const pass=finite(improvement)&&improvement>=policy.minImprovement&&baseline.mae-validation.mae>=(metric==='t'?.05:.5)&&validation.rmse<=baseline.rmse;
 groups[key]={...info,state:pass?'passed_shadow_gate':'not_improved',candidate:{weights,bias},baseline,validation,improvement};
 }
 return groups;
}
export function forward(samples,reports,dayStart){
 const by={};for(const s of samples){if(s.target<dayStart||s.target>=dayStart+DAY)continue;
 const eligible=reports.filter(r=>r&&r.mode==='shadow'&&finite(r.created)&&r.created<=s.issued).sort((a,b)=>b.created-a.created)[0];
 const g=eligible?.groups?.[s.group];if(g?.state!=='passed_shadow_gate'||!g.candidate)continue;
 const e0=predict(s,g.standard)-s.observed,e1=predict(s,g.candidate.weights,g.candidate.bias)-s.observed;
 if(!by[s.group])by[s.group]=[];by[s.group].push({e0,e1});
 }
 return Object.fromEntries(Object.entries(by).map(([k,a])=>[k,{n:a.length,baselineMAE:avg(a.map(x=>Math.abs(x.e0))),candidateMAE:avg(a.map(x=>Math.abs(x.e1))),baselineRMSE:Math.sqrt(avg(a.map(x=>x.e0*x.e0))),candidateRMSE:Math.sqrt(avg(a.map(x=>x.e1*x.e1)))}]));
}