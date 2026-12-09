'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getStaffGarages,oneGarage,roleCan,type GarageRole} from '../../../lib/garage-os';
import WorkshopResources from './workshop-resources';
import {plannerSummary,searchJob,missingPlannerTable,type PlannerJob as Job,type PlannerBooking as Booking} from '../../../lib/workshop-planner';


function localDateKey(d:Date){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function parseDate(v?:string|null){if(!v)return null;const d=new Date(v.slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?null:d}
function dateLabel(v?:string|null,weekday=true){const d=parseDate(v);if(!d)return 'Unscheduled';return d.toLocaleDateString('en-GB',weekday?{weekday:'short',day:'numeric',month:'short'}:{day:'numeric',month:'short'})}
function startOfWeek(base:Date){const d=new Date(base);d.setHours(12,0,0,0);const day=d.getDay()||7;d.setDate(d.getDate()-day+1);return d}
function addDays(base:Date,n:number){const d=new Date(base);d.setDate(d.getDate()+n);return d}
function phone(v?:string){return (v||'').replace(/[^0-9+]/g,'')}
function customerStatus(jobStatus:string){return jobStatus==='booked'?'confirmed':jobStatus}

export default function SchedulePage(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[jobs,setJobs]=useState<Job[]>([]),[bookings,setBookings]=useState<Booking[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[working,setWorking]=useState('');
 const[scope,setScope]=useState<{id:string|null;name:string;role?:GarageRole}|null>(null),[search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const[weekStart,setWeekStart]=useState(()=>startOfWeek(new Date())),[selected,setSelected]=useState(()=>localDateKey(new Date())),[view,setView]=useState<'week'|'requests'|'attention'|'resources'>('week');

 useEffect(()=>{(async()=>{try{
  if(!supabase)return;
  const{data:s}=await supabase.auth.getSession();if(!s.session)return;
  const base=await getStaffGarages(supabase);
  let resolved:{id:string|null;name:string;role?:GarageRole}|null=null;
  if(!base.error){
   const active=await supabase.rpc('active_garage_id');
   if(active.error){setError('Could not verify the active garage workspace.');return}
   const membership=base.memberships.find(m=>m.garage_id===active.data&&m.active);
   if(!membership||!roleCan(membership.role,'workshop'))return;
   const garage=oneGarage(membership.garages);
   if(!garage||!['active','trial'].includes(garage.status))return;
   resolved={id:membership.garage_id,name:garage.name,role:membership.role};
  }else if(missingPlannerTable(base.error.code)){
   // Only allow legacy operation when both commercial tables are absent from the API.
   const probe=await supabase.from('garages').select('id').limit(1);
   if(!missingPlannerTable(probe.error?.code)){setError('Commercial workspace is incomplete. Contact your administrator.');return}
   const legacy=await supabase.rpc('is_staff');
   if(legacy.error||legacy.data!==true)return;
   resolved={id:null,name:'L.A Motors'};
  }else{setError('Could not verify workshop permissions.');return}
  setScope(resolved);setStaff(true);await load(resolved);
 }catch{setError('Could not load workshop permissions.')}finally{setReady(true)}})()},[supabase]);

 async function load(target=scope){
  if(!supabase||!target)return;setError('');
  let jq=supabase.from('job_cards').select('id,booking_id,customer_name,registration,vehicle,job_type,scheduled_date,status,description').order('scheduled_date',{ascending:true}).order('id');
  let bq=supabase.from('bookings').select('id,customer_name,phone,registration,vehicle,service,preferred_date,status,notes').order('preferred_date',{ascending:true}).order('id');
  if(target.id){jq=jq.eq('garage_id',target.id);bq=bq.eq('garage_id',target.id)}
  // Flag the standard API row limit rather than silently implying complete totals.
  const [jr,br]=await Promise.all([jq,bq]);
  if(jr.error||br.error){setJobs([]);setBookings([]);setError((jr.error||br.error)?.message||'Could not load schedule');return}
  setJobs((jr.data||[]) as Job[]);setBookings((br.data||[]) as Booking[]);
  if((jr.data?.length||0)>=1000||(br.data?.length||0)>=1000)setError('The diary may be limited by the database row limit. Use Job Cards or Requests to review the full workload.');
 }

 async function updateBooking(id:string,changes:Partial<Booking>,message:string){
  if(!supabase||!scope||working)return;setWorking('b'+id);setError('');
  let query=supabase.from('bookings').update(changes).eq('id',id);if(scope.id)query=query.eq('garage_id',scope.id);
  const{data,error}=await query.select('id').maybeSingle();
  setWorking('');if(error||!data)return setError(error?.message||'Booking was not updated. Refresh the diary.');
  setBookings(v=>v.map(x=>x.id===id?{...x,...changes}:x));setNotice(message);
 }

 async function moveJob(j:Job,date:string){
  if(!supabase||!scope||!date||working)return;setWorking('j'+j.id);setError('');
  let query=supabase.from('job_cards').update({scheduled_date:date}).eq('id',j.id);if(scope.id)query=query.eq('garage_id',scope.id);
  const{data,error}=await query.select('id').maybeSingle();
  setWorking('');if(error||!data)return setError(error?.message||'Job was not moved. Refresh the diary.');
  setJobs(v=>v.map(x=>x.id===j.id?{...x,scheduled_date:date}:x));
  const moved=parseDate(date);if(moved)setWeekStart(startOfWeek(moved));setSelected(date);setView('week');setNotice((j.registration||j.customer_name)+' moved to '+dateLabel(date)+'.');
 }

 async function jobStatus(j:Job,status:string){
  if(!supabase||!scope||working)return;setWorking('j'+j.id);setError('');
  let query=supabase.from('job_cards').update({status}).eq('id',j.id);if(scope.id)query=query.eq('garage_id',scope.id);
  const{data,error}=await query.select('id').maybeSingle();
  if(error||!data){setWorking('');return setError(error?.message||'Job status was not updated. Refresh the diary.')}
  let sync='';
  if(j.booking_id){
   let query=supabase.from('bookings').update({status:customerStatus(status)}).eq('id',j.booking_id);if(scope.id)query=query.eq('garage_id',scope.id);
   const{data:updated,error:be}=await query.select('id').maybeSingle();
   if(be||!updated)sync=' Customer booking status could not be updated.';
   else setBookings(v=>v.map(b=>b.id===j.booking_id?{...b,status:customerStatus(status)}:b));
  }
  setWorking('');setJobs(v=>v.map(x=>x.id===j.id?{...x,status}:x));setNotice('Job marked '+status.replaceAll('_',' ')+'.'+sync);
 }

 const days=Array.from({length:7},(_,i)=>addDays(weekStart,i));
 const today=localDateKey(new Date());
 const summary=plannerSummary(jobs,bookings,today,days.map(localDateKey));
 const activeJobs=summary.open,activeBookings=summary.requests,pending=summary.pending,unscheduled=summary.unscheduled;
 const selectedJobs=activeJobs.filter(j=>j.scheduled_date===selected);
 const shownJobs=selectedJobs.filter(j=>searchJob(j,search)&&(filter==='all'||j.status===filter));
 const selectedBookings=activeBookings.filter(b=>b.preferred_date===selected);
 const selectedDate=parseDate(selected);
 const isToday=selected===today;
 function shiftWeek(n:number){const next=addDays(weekStart,n*7);setWeekStart(next);setSelected(localDateKey(next))}

 function dayStats(key:string){
  const js=activeJobs.filter(j=>j.scheduled_date===key),bs=activeBookings.filter(b=>b.preferred_date===key&&b.status==='pending');
  return {jobs:js.length,requests:bs.length,ready:js.filter(j=>j.status==='ready').length,waiting:js.filter(j=>j.status==='waiting_parts').length};
 }

 if(!ready)return <main className="dashLoading">Loading workshop planner…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>{error||'Your Garage OS role must include workshop access.'}</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="plannerPage">
  <header className="workshopJobsTop plannerTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Workshop Planning</span><h1>Workshop Planner</h1><p>{scope?.name} · Diary, workload and workshop progress.</p></div><div><Link href="/dashboard/bookings">Requests</Link><Link href="/dashboard/jobs">Job Cards</Link><Link href="/booking">＋ Booking</Link></div></header>
  <div className="plannerShell">
   {error&&<p className="formError">{error}</p>}{notice&&<p className="formNotice">{notice}</p>}
   <section className="plannerToolbar">
    <div><button onClick={()=>shiftWeek(-1)}>← Previous</button><button onClick={()=>{const t=startOfWeek(new Date());setWeekStart(t);setSelected(localDateKey(new Date()))}}>This week</button><button onClick={()=>shiftWeek(1)}>Next →</button></div>
    <div className="plannerViewToggle"><button className={view==='week'?'active':''} onClick={()=>setView('week')}>Workshop Week</button><button className={view==='requests'?'active':''} onClick={()=>setView('requests')}>Requests <b>{pending.length}</b></button><button className={view==='attention'?'active':''} onClick={()=>setView('attention')}>Needs attention <b>{summary.overdue.length+summary.unscheduled.length}</b></button><button className={view==='resources'?'active':''} onClick={()=>setView('resources')}>Technicians</button><button disabled={!!working} onClick={()=>load()}>Refresh</button></div>
   </section>

   <section className="plannerOverview" aria-label="Workshop workload"><article><small>THIS WEEK</small><strong>{summary.week.length}</strong><span>Scheduled open jobs</span></article><article><small>OVERDUE</small><strong>{summary.overdue.length}</strong><span>Past date, not ready</span></article><article><small>UNSCHEDULED</small><strong>{summary.unscheduled.length}</strong><span>Needs a date</span></article><article><small>WAITING PARTS</small><strong>{summary.waiting.length}</strong><span>All open jobs</span></article><article><small>READY</small><strong>{summary.ready.length}</strong><span>Awaiting completion</span></article></section>
   {view==='week'?<>
    <section className="plannerWeekStrip">{days.map(d=>{const key=localDateKey(d),s=dayStats(key),today=key===localDateKey(new Date());return <button key={key} onClick={()=>setSelected(key)} className={selected===key?'selected':''}><small>{d.toLocaleDateString('en-GB',{weekday:'short'}).toUpperCase()}</small><strong>{d.getDate()}</strong><span>{d.toLocaleDateString('en-GB',{month:'short'})}</span><em>{s.jobs} job{s.jobs===1?'':'s'}{s.requests?' · '+s.requests+' req':''}</em>{today&&<i>TODAY</i>}</button>})}</section>

    <section className="plannerDaySummary">
     <div><span className="premiumEyebrow">{isToday?'Today':'Selected day'}</span><h2>{selectedDate?.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</h2></div>
     <div><article><b>{selectedJobs.length}</b><span>Active jobs</span></article><article><b>{selectedBookings.filter(b=>b.status==='pending').length}</b><span>New requests</span></article><article><b>{selectedJobs.filter(j=>j.status==='in_progress').length}</b><span>In workshop</span></article><article><b>{selectedJobs.filter(j=>j.status==='ready').length}</b><span>Ready</span></article></div>
    </section>

    <div className="plannerColumns">
     <section className="plannerMainColumn">
      <div className="plannerSectionHead"><div><span className="premiumEyebrow">Workshop</span><h2>Jobs for {dateLabel(selected,false)}</h2></div><Link href="/dashboard/jobs">Open all job cards →</Link></div>
      <div className="plannerFilters"><label>Find job<input aria-label="Search workshop jobs" placeholder="Registration, customer or job" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All open statuses</option><option value="booked">Booked</option><option value="in_progress">In progress</option><option value="waiting_parts">Waiting parts</option><option value="ready">Ready</option></select></label></div>
      {shownJobs.length===0?<div className="plannerEmpty"><b>{selectedJobs.length?'No matching jobs.':'No active jobs on this day.'}</b><span>{selectedJobs.length?'Change the search or status filter.':'Move a job here using the date control or create one from a customer request.'}</span></div>:shownJobs.map(j=><article className={'plannerJob status-'+j.status} key={j.id}>
       <div className="plannerJobIdentity"><span className="workshopPlate">{j.registration||'NO REG'}</span><div><em className={'statusTag '+j.status}>{j.status.replaceAll('_',' ')}</em><h3>{j.job_type}</h3><p>{j.customer_name}{j.vehicle?' · '+j.vehicle:''}</p></div></div>
       <div className="plannerJobDescription">{j.description||'No work description added.'}</div>
       <label className="plannerMove">MOVE<input type="date" value={j.scheduled_date||''} onChange={e=>moveJob(j,e.target.value)}/></label>
       <div className="plannerJobActions"><button disabled={working==='j'+j.id} className={j.status==='in_progress'?'active':''} onClick={()=>jobStatus(j,'in_progress')}>Start</button><button disabled={working==='j'+j.id} className={j.status==='waiting_parts'?'active':''} onClick={()=>jobStatus(j,'waiting_parts')}>Parts</button><button disabled={working==='j'+j.id} className={j.status==='ready'?'active':''} onClick={()=>jobStatus(j,'ready')}>Ready</button><button disabled={working==='j'+j.id} onClick={()=>jobStatus(j,'completed')}>Complete</button></div>
      </article>)}
     </section>

     <aside className="plannerSideColumn">
      <section><div className="plannerSectionHead"><div><span className="premiumEyebrow">Requests</span><h2>{selectedBookings.length} on this date</h2></div><Link href="/dashboard/bookings">Inbox →</Link></div>{selectedBookings.length===0?<div className="plannerEmpty compact">No customer requests for this date.</div>:selectedBookings.map(b=>{const tel=phone(b.phone);return <article className="plannerRequest" key={b.id}><span className={'statusTag '+b.status}>{b.status}</span><b>{b.customer_name}</b><strong>{b.registration}</strong><p>{b.service}{b.vehicle?' · '+b.vehicle:''}</p><label>Date<input type="date" value={b.preferred_date} onChange={e=>updateBooking(b.id,{preferred_date:e.target.value},'Booking date updated.')}/></label><div><button disabled={working==='b'+b.id} onClick={()=>updateBooking(b.id,{status:'confirmed'},'Booking confirmed.')}>Confirm</button>{tel&&<a href={'tel:'+tel}>Call</a>}</div></article>})}</section>
      {unscheduled.length>0&&<section><div className="plannerSectionHead"><div><span className="premiumEyebrow">Needs planning</span><h2>{unscheduled.length} unscheduled</h2></div></div>{unscheduled.map(j=><article className="plannerRequest" key={j.id}><b>{j.registration||j.customer_name}</b><p>{j.job_type} · {j.customer_name}</p><label>Schedule<input type="date" onChange={e=>moveJob(j,e.target.value)}/></label></article>)}</section>}
     </aside>
    </div>
   </>:view==='resources'?(scope?.id&&scope.role?<WorkshopResources key={scope.id+':'+selected} garageId={scope.id} role={scope.role} date={selected} jobs={jobs} onDate={date=>{const d=parseDate(date);if(d)setWeekStart(startOfWeek(d));setSelected(date)}}/>:<section className="plannerEmpty"><b>Technician planning requires the commercial database.</b><span>Your existing L.A Motors diary is unchanged. Resource planning becomes available after database verification and activation.</span></section>):view==='attention'?<section className="plannerRequestInbox"><div className="plannerSectionHead"><div><span className="premiumEyebrow">Planning exceptions</span><h2>Overdue and unscheduled jobs</h2></div><Link href="/dashboard/jobs">Job cards →</Link></div>{!summary.overdue.length&&!summary.unscheduled.length?<div className="plannerEmpty">No jobs need scheduling attention.</div>:[...summary.overdue,...summary.unscheduled].map(j=><article className="plannerRequestWide" key={j.id}><span className="workshopPlate">{j.registration||'NO REG'}</span><div><small>{j.scheduled_date?'OVERDUE · '+dateLabel(j.scheduled_date):'UNSCHEDULED'}</small><h3>{j.job_type}</h3><p>{j.customer_name} · {j.status.replaceAll('_',' ')}</p></div><label>Reschedule<input type="date" disabled={!!working} value={j.scheduled_date||''} onChange={e=>moveJob(j,e.target.value)}/></label><button disabled={!!working} onClick={()=>moveJob(j,today)}>Schedule today</button></article>)}</section>:<>
    <section className="plannerRequestInbox">
     <div className="plannerSectionHead"><div><span className="premiumEyebrow">Incoming work</span><h2>{pending.length} awaiting confirmation</h2></div><Link href="/dashboard/bookings">Full Booking Inbox →</Link></div>
     {pending.length===0?<div className="plannerEmpty"><b>All caught up.</b><span>No new booking requests are waiting.</span></div>:pending.map(b=>{const tel=phone(b.phone);return <article className="plannerRequestWide" key={b.id}><div><span className="workshopPlate">{b.registration||'NO REG'}</span></div><div><small>REQUESTED {dateLabel(b.preferred_date).toUpperCase()}</small><h3>{b.service}</h3><p>{b.customer_name}{b.vehicle?' · '+b.vehicle:''}{b.notes?' · '+b.notes:''}</p></div><label>DATE<input type="date" value={b.preferred_date} onChange={e=>updateBooking(b.id,{preferred_date:e.target.value},'Booking date updated.')}/></label><div className="plannerRequestActions"><button disabled={working==='b'+b.id} onClick={()=>updateBooking(b.id,{status:'confirmed'},'Booking confirmed.')}>Confirm</button>{tel&&<a href={'tel:'+tel}>Call</a>}<Link href="/dashboard/bookings">Open</Link></div></article>})}
    </section>
   </>}
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/bookings"><b>✉</b><span>Requests</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/schedule"><b>▦</b><span>Planner</span></Link><Link href="/dashboard/reminders"><b>◎</b><span>Follow-Up</span></Link></nav>
 </main>
}
