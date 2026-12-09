'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getStaffGarages,oneGarage,roleCan,type GarageRole} from '../../../lib/garage-os';
import RepairApprovalPanel from './repair-approval-panel';
import {blankHealthItems,completionIssues,healthItems,healthSummary,ratingLabels,type HealthItems,type HealthKey,type HealthRating} from '../../../lib/vehicle-health';

type Job={id:string;registration:string;vehicle:string;customer_name:string;job_type:string;status:string};
type Inspection={id:string;job_id:string;items:HealthItems;recommendations:string;status:'draft'|'completed';created_at:string;updated_at:string;completed_at:string|null};
type Scope={id:string;name:string;role:GarageRole};
const columns='id,job_id,items,recommendations,status,created_at,updated_at,completed_at';
const ratings:HealthRating[]=['green','amber','red','not_applicable','unchecked'];
function timestamp(v:string|null){return v?new Date(v).toLocaleString('en-GB'):'—'}

export default function VehicleHealthPage(){
 const db=useMemo(()=>getBrowserSupabase(),[]);
 const [scope,setScope]=useState<Scope|null>(null),[jobs,setJobs]=useState<Job[]>([]),[jobId,setJobId]=useState(''),[ready,setReady]=useState(false),[state,setState]=useState<'idle'|'loading'|'ready'|'unavailable'|'error'>('idle');
 const [records,setRecords]=useState<Inspection[]>([]),[record,setRecord]=useState<Inspection|null>(null),[items,setItems]=useState<HealthItems>(blankHealthItems),[recommendations,setRecommendations]=useState(''),[search,setSearch]=useState('');
 const [busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let ignore=false;async function init(){try{
  if(!db)return;
  const {data:{user}}=await db.auth.getUser();if(!user)return;
  const base=await getStaffGarages(db);if(base.error){if(!ignore)setError('Commercial workshop access must be activated first.');return}
  const active=await db.rpc('active_garage_id');if(active.error){if(!ignore)setError('Could not verify the active garage.');return}
  const member=base.memberships.find(m=>m.garage_id===active.data&&m.active);
  if(!member||!roleCan(member.role,'workshop'))return;
  const garage=oneGarage(member.garages);if(!garage||!['active','trial'].includes(garage.status))return;
  const fields='id,registration,vehicle,customer_name,job_type,status';
  const result=await db.from('job_cards').select(fields).eq('garage_id',garage.id).neq('status','cancelled').order('created_at',{ascending:false}).limit(200);
  if(ignore)return;
  if(result.error){setError(result.error.message);return}
  const rows=(result.data||[]) as Job[];
  const requested=new URLSearchParams(window.location.search).get('job');
  if(requested&&!rows.some(j=>j.id===requested)){
   const extra=await db.from('job_cards').select(fields).eq('garage_id',garage.id).eq('id',requested).neq('status','cancelled').maybeSingle();
   if(ignore)return;if(!extra.error&&extra.data)rows.unshift(extra.data as Job);
  }
  setScope({id:garage.id,name:garage.name,role:member.role});setJobs(rows);setJobId(requested&&rows.some(j=>j.id===requested)?requested:rows[0]?.id||'');
 }catch{if(!ignore)setError('Could not verify inspection access.')}finally{if(!ignore)setReady(true)}}void init();return()=>{ignore=true}},[db]);
 function selectRecord(next:Inspection|null){setRecord(next);setItems(next?.items||blankHealthItems());setRecommendations(next?.recommendations||'');setDirty(false)}
 useEffect(()=>{if(!db||!scope||!jobId)return;let ignore=false;setState('loading');setRecords([]);selectRecord(null);setError('');setNotice('');
  async function load(){if(!db||!scope)return;try{
   const [history,draft]=await Promise.all([db.from('vehicle_health_checks').select(columns).eq('garage_id',scope.id).eq('job_id',jobId).eq('status','completed').order('completed_at',{ascending:false}).limit(100),db.from('vehicle_health_checks').select(columns).eq('garage_id',scope.id).eq('job_id',jobId).eq('status','draft').maybeSingle()]);
   if(ignore)return;
   const issue=history.error||draft.error;
   if(issue){setState(['42P01','PGRST205'].includes(issue.code)?'unavailable':'error');setError(issue.message);return}
   const rows=[...(draft.data?[draft.data as Inspection]:[]),...((history.data||[]) as Inspection[])];setRecords(rows);selectRecord(rows[0]||null);setState('ready');
  }catch{if(!ignore){setState('error');setError('Could not load inspection history.')}}}void load();return()=>{ignore=true};
 },[db,scope,jobId,refresh]);
 function allowDiscard(){return !dirty||window.confirm('Discard unsaved inspection changes?')}
 function setItem(key:HealthKey,patch:Partial<HealthItems[HealthKey]>){setItems(prev=>({...prev,[key]:{...prev[key],...patch}}));setDirty(true);setNotice('')}
 async function save(status:'draft'|'completed'){
  if(!db||!scope||!jobId||busy||state!=='ready'||record?.status==='completed')return;
  setError('');setNotice('');
  if(status==='completed'){const issues=completionIssues(items);if(issues.length){setError('Complete all checks and required notes before finalising. '+issues.join('; '));return}if(!window.confirm('Finalise this inspection? It will become read-only.'))return}
  setBusy(true);
  try{
   const payload={items,recommendations:recommendations.trim(),status};
   const result=record
    ?await db.from('vehicle_health_checks').update(payload).eq('garage_id',scope.id).eq('job_id',jobId).eq('id',record.id).eq('status','draft').eq('updated_at',record.updated_at).select(columns).maybeSingle()
    :await db.from('vehicle_health_checks').insert({...payload,garage_id:scope.id,job_id:jobId}).select(columns).single();
   if(result.error||!result.data)throw Error(result.error?.message||'Inspection changed elsewhere. Refresh before editing again.');
   const saved=result.data as Inspection;setRecords(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);selectRecord(saved);setNotice(status==='completed'?'Inspection finalised and added to history.':'Inspection draft saved.');
  }catch(e){setError(e instanceof Error?e.message:'Inspection could not be saved.')}finally{setBusy(false)}
 }
 const job=jobs.find(j=>j.id===jobId);const stats=healthSummary(items);const locked=busy||record?.status==='completed';const existingDraft=records.find(r=>r.status==='draft');
 if(!ready)return <main className="dashLoading">Loading vehicle health checks…</main>;
 if(!scope)return <main className="dashLogin"><div className="customerCard"><h1>Workshop access required</h1><p>{error||'A garage workshop membership is required.'}</p><Link className="customerPrimary" href="/dashboard">Dashboard</Link></div></main>;
 return <main className="checkinPage"><header className="workshopJobsTop"><div><Link href="/dashboard/jobs">← Job cards</Link><span className="premiumEyebrow">{scope.name} · Digital workshop</span><h1>Vehicle Health Check</h1><p>Record mechanical findings and recommended work.</p></div><div><Link href="/dashboard/schedule">Diary</Link><Link href={'/dashboard/check-in'+(jobId?'?job='+encodeURIComponent(jobId):'')}>Check-in & photos</Link></div></header>
 <div className="checkinShell vhcShell">
 <section className="checkinPanel"><label>Find recent workshop jobs<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Registration, vehicle or customer"/></label><label>Vehicle / job<select value={jobId} disabled={busy} onChange={e=>{if(allowDiscard())setJobId(e.target.value)}}><option value="" disabled>Select a job</option>{jobs.filter(j=>j.id===jobId||[j.registration,j.customer_name,j.vehicle,j.job_type].join(' ').toLowerCase().includes(search.toLowerCase())).map(j=><option key={j.id} value={j.id}>{j.registration} · {j.job_type} · {j.customer_name}</option>)}</select></label>{jobs.length>=200&&<small>Showing recent jobs. Open an older job directly from its job card.</small>}{job&&<p><b>{job.registration}</b> · {job.vehicle} · {job.job_type}</p>}</section>
 {error&&state!=='unavailable'&&<p role="alert" className="formError">{error}</p>}{notice&&<p role="status" className="formNotice">{notice}</p>}
 {!job?<div className="plannerEmpty">No workshop job selected.</div>:state==='loading'?<p>Loading inspection history…</p>:state==='unavailable'?<div className="plannerEmpty"><b>Vehicle health checks not activated.</b><span>The original check-in and job cards remain available. Database activation is required for health checks.</span></div>:state==='error'?<button onClick={()=>setRefresh(x=>x+1)}>Retry</button>:state==='ready'&&<>
 <section className="checkinPanel"><div className="checkinHead"><span className="premiumEyebrow">Inspection history for this job</span><h2>{records.filter(r=>r.status==='completed').length} completed</h2></div><div className="vhcHistory"><button disabled={busy} onClick={()=>{if(allowDiscard()){selectRecord(existingDraft||null);setError('');setNotice('')}}}>{existingDraft?'Open draft':'New inspection'}</button><button disabled={busy} onClick={()=>{if(allowDiscard())setRefresh(v=>v+1)}}>Refresh</button>{records.map(r=><button disabled={busy} className={record?.id===r.id?'active':''} key={r.id} onClick={()=>{if(allowDiscard()){selectRecord(r);setError('');setNotice('')}}}>{r.status==='draft'?'Draft · '+timestamp(r.updated_at):'Completed · '+timestamp(r.completed_at)}</button>)}</div></section>
 <section className="vhcSummary" aria-label="Inspection results">{(['green','amber','red','unchecked','not_applicable'] as HealthRating[]).map(r=><article className={'vhcMetric '+r} key={r}><strong>{stats[r]}</strong><span>{ratingLabels[r]}</span></article>)}</section>
 <p className="vhcHint">Record actual inspection findings. This checklist is not an MOT certificate or a guarantee of roadworthiness. Explain all amber, red and not-applicable results.</p>
 <section className="checkinPanel"><div className="checkinHead"><span className="premiumEyebrow">{record?.status==='completed'?'Read-only completed inspection':'Mechanical checklist'}</span><h2>Inspection findings</h2></div>{healthItems.map(([key,label])=><fieldset className="vhcItem" key={key} disabled={locked}><legend>{label}</legend><div className="vhcRatings">{ratings.map(r=><label className={r+(items[key].rating===r?' chosen':'')} key={r}><input type="radio" name={'rating-'+key} value={r} checked={items[key].rating===r} onChange={()=>setItem(key,{rating:r})}/><span>{ratingLabels[r]}</span></label>)}</div><label>Findings / measurements<textarea maxLength={1000} value={items[key].notes} onChange={e=>setItem(key,{notes:e.target.value})} placeholder="Observations, measurements or recommended work"/></label></fieldset>)}</section>
 <section className="checkinPanel"><h2>Recommended additional work</h2><label>Workshop recommendations<textarea maxLength={4000} disabled={locked} value={recommendations} onChange={e=>{setRecommendations(e.target.value);setDirty(true)}} placeholder="Summarise recommended work and priorities"/></label><Link href={'/dashboard/check-in?job='+encodeURIComponent(jobId)}>Open existing private check-in photographs →</Link><p className="vhcHint">Recommendations are internal notes. Publish a separate customer-facing report after finalising. Inspection-specific evidence is not yet enabled.</p></section>
 {record?.status==='completed'&&<RepairApprovalPanel key={record.id} garageId={scope.id} jobId={jobId} inspectionId={record.id} canIssue={['owner','manager','service_advisor'].includes(scope.role)}/>}
 {record?.status!=='completed'&&<div className="checkinSubmit"><button disabled={busy} type="button" onClick={()=>save('draft')}>{busy?'Saving…':'Save draft'}</button><button className="complete" disabled={busy} type="button" onClick={()=>save('completed')}>Finalise inspection</button></div>}
 </>}
 </div></main>;
}
