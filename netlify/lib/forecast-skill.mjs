export const leads=[1,6,12,24,48,72];
export const sources=['local_baseline','metno_nordic','ecmwf_ifs','icon_seamless','gfs_seamless','yr_met'];
export const stations=[0,2];
const finite=Number.isFinite;
export function matchHour(target,observations,snapshots){
 const out=[];
 for(const p of stations)for(const metric of ['t','rh']){
 const obs=observations.filter(o=>o.p===p&&finite(o[metric])&&finite(o.time)&&Math.abs(o.time-target)<=600).sort((a,b)=>Math.abs(a.time-target)-Math.abs(b.time-target)||a.time-b.time)[0];
 if(!obs)continue;
 for(const lead of leads)for(const source of sources){
 let best=null;
 for(const s of snapshots){const age=(target*1000-s.archived)/3600000;
 if(!finite(age)||age<=0||s.archived>=obs.time*1000||Math.abs(age-lead)>.5)continue;
 const row=s.sources?.[source]?.rows?.find(r=>r.p===p&&r.time===target&&finite(r[metric]));
 if(!row)continue;
 if(!best||Math.abs(age-lead)<Math.abs(best.age-lead)||(Math.abs(age-lead)===Math.abs(best.age-lead)&&s.archived<best.archived))best={age,archived:s.archived,value:row[metric]};
 }
 if(best)out.push({target,p,metric,lead,source,obsTime:obs.time,observed:obs[metric],predicted:best.value,issued:best.archived,actualLead:best.age,error:best.value-obs[metric]});
 }
 }
 return out;
}
export function summarize(rows){
 const unique=new Map();for(const r of rows){if(!sources.includes(r.source)||!stations.includes(r.p)||!leads.includes(r.lead)||!['t','rh'].includes(r.metric)||!finite(r.error)||!finite(r.target))continue;unique.set([r.target,r.p,r.metric,r.lead,r.source].join(':'),r)}
 const all=[...unique.values()],groups={};
 function stats(a){const n=a.length;if(!n)return {n:0,mae:null,rmse:null,bias:null};return {n,mae:a.reduce((s,r)=>s+Math.abs(r.error),0)/n,rmse:Math.sqrt(a.reduce((s,r)=>s+r.error*r.error,0)/n),bias:a.reduce((s,r)=>s+r.error,0)/n}}
 for(const p of stations)for(const metric of ['t','rh'])for(const lead of leads){
 const list=all.filter(r=>r.p===p&&r.metric===metric&&r.lead===lead),by=Object.fromEntries(sources.map(s=>[s,list.filter(r=>r.source===s)])),active=sources.filter(s=>by[s].length),sets=active.map(s=>new Set(by[s].map(r=>r.target)));
 const common=sets.length>=2?new Set([...sets[0]].filter(t=>sets.every(s=>s.has(t)))):new Set();
 groups[[p,metric,lead].join(':')]={individual:Object.fromEntries(sources.map(s=>[s,stats(by[s])])),commonN:common.size,commonSources:active,common:Object.fromEntries(sources.map(s=>[s,stats(by[s].filter(r=>common.has(r.target)))]))};
 }
 return groups;
}