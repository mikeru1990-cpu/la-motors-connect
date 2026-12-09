'use client';
import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import type {GarageRole} from '../../../lib/garage-os';
import type {PlannerJob} from '../../../lib/workshop-planner';
import {hoursLabel,labourMinutes,resourceSummary,type Technician,type DailyCapacity,type JobAllocation} from '../../../lib/workshop-resources';

type Props={garageId:string;role:GarageRole;date:string;jobs:PlannerJob[];onDate:(v:string)=>void};
export default function WorkshopResources({garageId,role,date,jobs,onDate}:Props){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const [techs,setTechs]=useState<Technician[]>([]),[capacity,setCapacity]=useState<DailyCapacity[]>([]),[allocations,setAllocations]=useState<JobAllocation[]>([]);
 const [state,setState]=useState<'loading'|'ready'|'unavailable'|'error'>('loading'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[filter,setFilter]=useState('all');
 const canRoster=role==='owner'||role==='manager',canPlan=canRoster||role==='service_advisor';
 const dayJobs=jobs.filter(j=>j.scheduled_date===date&&j.status!=='cancelled');
 const jobKey=dayJobs.map(j=>j.id).sort().join(',');
 useEffect(()=>{
  let cancelled=false;
  async function load(){
   if(!supabase){setState('error');return}
   setState('loading');setError('');
   try{
    const ids=jobKey?jobKey.split(','):[];
    const chunks=Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,i*100+100));
    const [tr,cr,...ar]=await Promise.all([
     supabase.from('workshop_technicians').select('id,name,active').eq('garage_id',garageId).order('name'),
     supabase.from('workshop_technician_capacity').select('technician_id,available_minutes').eq('garage_id',garageId).eq('work_date',date),
     ...chunks.map(chunk=>supabase.from('workshop_job_allocations').select('job_id,technician_id,estimated_minutes,actual_minutes,bay_label').eq('garage_id',garageId).in('job_id',chunk))
    ]);
    if(cancelled)return;
    const problem=[tr,cr,...ar].find(r=>r.error)?.error;
    if(problem){setState(['42P01','PGRST205'].includes(problem.code)?'unavailable':'error');setError(problem.message);return}
    if((tr.data?.length||0)>=1000||(cr.data?.length||0)>=1000){setState('error');setError('Resource list exceeds the supported row limit.');return}
    setTechs((tr.data||[]) as Technician[]);setCapacity((cr.data||[]) as DailyCapacity[]);
    setAllocations(ar.flatMap(r=>(r.data||[]) as JobAllocation[]));setState('ready');
   }catch{if(!cancelled){setState('error');setError('Could not load workshop resources.')}}}
  void load();return()=>{cancelled=true};
 },[supabase,garageId,date,jobKey,refresh]);
 async function save(action:()=>PromiseLike<{data:unknown;error:{message:string}|null}>,message:string){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{const result=await action();if(result.error||!result.data)throw Error(result.error?.message||'No record was saved. Check your permissions.');setNotice(message);setRefresh(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Could not save changes.')}finally{setBusy(false)}
 }
 function addTechnician(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||!canRoster)return;const form=e.currentTarget;const name=String(new FormData(form).get('name')||'').trim();if(!name||name.length>80)return;
  void save(()=>supabase.from('workshop_technicians').insert({garage_id:garageId,name}).select('id').single(),'Technician added.');
 }
 function setHours(e:FormEvent<HTMLFormElement>,id:string){e.preventDefault();if(!supabase||!canPlan)return;try{const mins=labourMinutes(String(new FormData(e.currentTarget).get('hours')||''),1440,true);if(mins===null)throw Error('Enter available hours; use zero for unavailable.');
  void save(()=>supabase.from('workshop_technician_capacity').upsert({garage_id:garageId,technician_id:id,work_date:date,available_minutes:mins},{onConflict:'garage_id,technician_id,work_date'}).select('technician_id').single(),'Daily availability saved.');
 }catch(e){setError(e instanceof Error?e.message:'Invalid hours.')}}
 function setAllocation(e:FormEvent<HTMLFormElement>,job:PlannerJob){e.preventDefault();if(!supabase||!canPlan)return;try{const form=new FormData(e.currentTarget);const tech=String(form.get('technician')||'')||null;const bay=String(form.get('bay')||'').trim()||null;
  const estimated=labourMinutes(String(form.get('estimate')||''));const actual=labourMinutes(String(form.get('actual')||''),10080,true);
  if(tech&&!techs.some(t=>t.id===tech))throw Error('Select a technician from this workshop.');
  if(bay&&bay.length>40)throw Error('Bay label is too long.');
  void save(()=>supabase.from('workshop_job_allocations').upsert({garage_id:garageId,job_id:job.id,technician_id:tech,estimated_minutes:estimated,actual_minutes:actual,bay_label:bay},{onConflict:'garage_id,job_id'}).select('job_id').single(),'Job allocation saved.');
 }catch(e){setError(e instanceof Error?e.message:'Invalid allocation.')}}
 const summary=resourceSummary(dayJobs,techs,capacity,allocations);
 const allocationByJob=new Map(allocations.map(a=>[a.job_id,a]));
 return <section className="plannerResources">
  <div className="plannerSectionHead"><div><span className="premiumEyebrow">Workshop resources</span><h2>Technician capacity</h2><p>Daily planned hours, actual hours and allocations.</p></div><button disabled={busy||state==='loading'} onClick={()=>setRefresh(v=>v+1)}>Refresh</button></div>
  <label className="resourceDate">Work date<input type="date" value={date} disabled={busy} onChange={e=>{if(e.target.value)onDate(e.target.value)}}/></label>
  {state==='loading'?<p>Loading resources…</p>:state==='unavailable'?<div className="plannerEmpty"><b>Resource planning not activated.</b><span>The existing workshop diary is still available. An administrator must verify and activate the resource database changes.</span></div>:state==='error'?<p role="alert" className="formError">{error||'Workshop resources could not be loaded.'}</p>:<>
   {error&&<p role="alert" className="formError">{error}</p>}{notice&&<p role="status" className="formNotice">{notice}</p>}
   <div className="resourceMetrics"><article><strong>{dayJobs.length}</strong><span>Scheduled jobs</span></article><article><strong>{summary.unassigned}</strong><span>Unassigned</span></article><article><strong>{summary.unestimated}</strong><span>No labour estimate</span></article><article><strong>{summary.rows.filter(r=>r.overbooked).length}</strong><span>Over capacity</span></article></div>
   <p className="resourceHint">Capacity uses explicitly entered hours for this date, not standard shifts. Missing estimates or availability make the picture incomplete. Totals include completed jobs scheduled for the day and use the loaded diary records.</p>
   {canRoster&&<form className="resourceForm" key={'new-'+refresh} onSubmit={addTechnician}><label>Technician name<input name="name" required maxLength={80} placeholder="Add workshop technician"/></label><button disabled={busy}>Add technician</button></form>}
   {!techs.length&&<div className="plannerEmpty">No technicians configured. Ask a garage manager to add the workshop roster.</div>}
   <div className="resourceCards">{summary.rows.map(t=><article key={t.id} className={t.overbooked?'resourceCard overbooked':'resourceCard'}><div><h3>{t.name}{!t.active?' (inactive)':''}</h3><span>{t.jobs.length} job{t.jobs.length===1?'':'s'} · {t.available===null?'Capacity not set':hoursLabel(t.available)+' available'}</span></div><strong>{hoursLabel(t.estimated)} planned / {hoursLabel(t.actual)} recorded</strong>{t.available!==null&&<progress aria-label={t.name+' planned capacity'} value={Math.min(t.estimated,t.available||1)} max={t.available||1}/>}<span>{t.overbooked?hoursLabel(t.estimated-(t.available||0))+' over capacity':t.available===null?'Set daily availability':hoursLabel(Math.max(0,t.available-t.estimated))+' remaining'}{t.unknown?' · '+t.unknown+' estimates missing':''}</span>
    {canPlan&&<form className="resourceForm" key={t.id+'-'+refresh} onSubmit={e=>setHours(e,t.id)}><label>Available hours<input name="hours" type="number" min="0" max="24" step="0.01" required defaultValue={t.available===null?'':String(Number((t.available/60).toFixed(2)))}/></label><button disabled={busy}>Save</button></form>}
   </article>)}</div>
   <div className="plannerSectionHead"><div><span className="premiumEyebrow">Daily work queue</span><h2>Job allocations</h2></div><label>Technician<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All jobs</option><option value="none">Unassigned</option>{techs.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>
   {dayJobs.filter(j=>filter==='all'||(filter==='none'?!allocationByJob.get(j.id)?.technician_id:allocationByJob.get(j.id)?.technician_id===filter)).map(j=>{
    const a=allocationByJob.get(j.id);
    return <article className="resourceJob" key={j.id}><div><span className="workshopPlate">{j.registration||'NO REG'}</span><h3>{j.job_type}</h3><span>{j.customer_name} · {j.status.replaceAll('_',' ')}</span></div>
     {canPlan?<form key={j.id+'-'+refresh} className="resourceForm allocationForm" onSubmit={e=>setAllocation(e,j)}>
      <label>Technician<select name="technician" defaultValue={a?.technician_id||''}><option value="">Unassigned</option>{techs.filter(t=>t.active||t.id===a?.technician_id).map(t=><option key={t.id} value={t.id}>{t.name}{t.active?'':' (inactive)'}</option>)}</select></label>
      <label>Estimated hours<input name="estimate" type="number" min="0.01" max="168" step="0.01" defaultValue={a?.estimated_minutes==null?'':String(Number((a.estimated_minutes/60).toFixed(2)))}/></label>
      <label>Actual hours<input name="actual" type="number" min="0" max="168" step="0.01" defaultValue={a?.actual_minutes==null?'':String(Number((a.actual_minutes/60).toFixed(2)))}/></label>
      <label>Bay label<input name="bay" maxLength={40} defaultValue={a?.bay_label||''} placeholder="Optional"/></label><button disabled={busy}>Save allocation</button>
     </form>:<p>{techs.find(t=>t.id===a?.technician_id)?.name||'Unassigned'} · {a?.estimated_minutes==null?'Estimate not set':hoursLabel(a.estimated_minutes)} · {a?.actual_minutes==null?'Actual not recorded':hoursLabel(a.actual_minutes)} · {a?.bay_label||'No bay'}</p>}
     {a?.estimated_minutes!=null&&a?.actual_minutes!=null&&<p>Actual vs estimate: {a.actual_minutes>a.estimated_minutes?'+':a.actual_minutes<a.estimated_minutes?'−':''}{hoursLabel(Math.abs(a.actual_minutes-a.estimated_minutes))}</p>}
    </article>
   })}
   {!dayJobs.length&&<div className="plannerEmpty">No scheduled jobs on this date.</div>}
   <p className="resourceHint">Bay labels are planning notes only; timed bay conflict detection is not active.</p>
  </>}
 </section>;
}
