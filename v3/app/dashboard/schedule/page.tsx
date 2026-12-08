'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';

type Job={id:string;booking_id:string|null;customer_name:string;registration:string;vehicle:string;job_type:string;scheduled_date:string|null;status:string;description:string};
type Booking={id:string;customer_name:string;phone?:string;registration:string;vehicle:string;service:string;preferred_date:string;status:string;notes:string};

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
 const[weekStart,setWeekStart]=useState(()=>startOfWeek(new Date())),[selected,setSelected]=useState(()=>localDateKey(new Date())),[view,setView]=useState<'week'|'requests'>('week');

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:s}=await supabase.auth.getSession();if(!s.session){setReady(true);return}const{data:isStaff}=await supabase.rpc('is_staff');if(!isStaff){setReady(true);return}setStaff(true);await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setError('');
  const[{data:j,error:je},{data:b,error:be}]=await Promise.all([
   supabase.from('job_cards').select('id,booking_id,customer_name,registration,vehicle,job_type,scheduled_date,status,description').order('scheduled_date',{ascending:true}),
   supabase.from('bookings').select('id,customer_name,phone,registration,vehicle,service,preferred_date,status,notes').order('preferred_date',{ascending:true})
  ]);
  if(je||be)setError((je||be)?.message||'Could not load schedule');
  setJobs((j||[]) as Job[]);setBookings((b||[]) as Booking[]);
 }

 async function updateBooking(id:string,changes:Partial<Booking>,message:string){
  if(!supabase)return;setWorking('b'+id);setError('');
  const{error}=await supabase.from('bookings').update(changes).eq('id',id);
  setWorking('');if(error)return setError(error.message);
  setBookings(v=>v.map(x=>x.id===id?{...x,...changes}:x));setNotice(message);
 }

 async function moveJob(j:Job,date:string){
  if(!supabase||!date)return;setWorking('j'+j.id);setError('');
  const{error}=await supabase.from('job_cards').update({scheduled_date:date}).eq('id',j.id);
  setWorking('');if(error)return setError(error.message);
  setJobs(v=>v.map(x=>x.id===j.id?{...x,scheduled_date:date}:x));
  setSelected(date);setNotice((j.registration||j.customer_name)+' moved to '+dateLabel(date)+'.');
 }

 async function jobStatus(j:Job,status:string){
  if(!supabase)return;setWorking('j'+j.id);setError('');
  const{error}=await supabase.from('job_cards').update({status}).eq('id',j.id);
  if(error){setWorking('');return setError(error.message)}
  let sync='';
  if(j.booking_id){
   const{error:be}=await supabase.from('bookings').update({status:customerStatus(status)}).eq('id',j.booking_id);
   if(be)sync=' Customer booking status could not be updated.';
  }
  setWorking('');setJobs(v=>v.map(x=>x.id===j.id?{...x,status}:x));setNotice('Job marked '+status.replaceAll('_',' ')+'.'+sync);
 }

 const days=Array.from({length:7},(_,i)=>addDays(weekStart,i));
 const activeJobs=jobs.filter(j=>!['completed','cancelled'].includes(j.status));
 const activeBookings=bookings.filter(b=>!['cancelled','completed'].includes(b.status)&&!(b.service==='Vehicle Viewing'||b.service==='Vehicle Sourcing'||b.service==='Part Exchange Valuation'||/part exchange|part-exchange|px\\b/i.test(b.notes||'')));
 const selectedJobs=activeJobs.filter(j=>j.scheduled_date===selected);
 const selectedBookings=activeBookings.filter(b=>b.preferred_date===selected);
 const selectedDate=parseDate(selected);
 const isToday=selected===localDateKey(new Date());
 const pending=bookings.filter(b=>b.status==='pending'&&!(b.service==='Vehicle Viewing'||b.service==='Vehicle Sourcing'||b.service==='Part Exchange Valuation'||/part exchange|part-exchange|px\\b/i.test(b.notes||'')));
 const unscheduled=activeJobs.filter(j=>!j.scheduled_date);

 function dayStats(key:string){
  const js=activeJobs.filter(j=>j.scheduled_date===key),bs=activeBookings.filter(b=>b.preferred_date===key&&b.status==='pending');
  return {jobs:js.length,requests:bs.length,ready:js.filter(j=>j.status==='ready').length,waiting:js.filter(j=>j.status==='waiting_parts').length};
 }

 if(!ready)return <main className="dashLoading">Loading workshop planner…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>This planner is private to L.A Motors staff.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="plannerPage">
  <header className="workshopJobsTop plannerTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Workshop Planning</span><h1>7-Day Planner</h1><p>See workload, move jobs between days and control workshop progress from one screen.</p></div><div><Link href="/dashboard/bookings">Requests</Link><Link href="/dashboard/jobs">Job Cards</Link><Link href="/booking">＋ Booking</Link></div></header>
  <div className="plannerShell">
   {error&&<p className="formError">{error}</p>}{notice&&<p className="formNotice">{notice}</p>}
   <section className="plannerToolbar">
    <div><button onClick={()=>setWeekStart(addDays(weekStart,-7))}>← Previous</button><button onClick={()=>{const t=startOfWeek(new Date());setWeekStart(t);setSelected(localDateKey(new Date()))}}>This week</button><button onClick={()=>setWeekStart(addDays(weekStart,7))}>Next →</button></div>
    <div className="plannerViewToggle"><button className={view==='week'?'active':''} onClick={()=>setView('week')}>Workshop Week</button><button className={view==='requests'?'active':''} onClick={()=>setView('requests')}>Requests <b>{pending.length}</b></button></div>
   </section>

   {view==='week'?<>
    <section className="plannerWeekStrip">{days.map(d=>{const key=localDateKey(d),s=dayStats(key),today=key===localDateKey(new Date());return <button key={key} onClick={()=>setSelected(key)} className={selected===key?'selected':''}><small>{d.toLocaleDateString('en-GB',{weekday:'short'}).toUpperCase()}</small><strong>{d.getDate()}</strong><span>{d.toLocaleDateString('en-GB',{month:'short'})}</span><em>{s.jobs} job{s.jobs===1?'':'s'}{s.requests?' · '+s.requests+' req':''}</em>{today&&<i>TODAY</i>}</button>})}</section>

    <section className="plannerDaySummary">
     <div><span className="premiumEyebrow">{isToday?'Today':'Selected day'}</span><h2>{selectedDate?.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</h2></div>
     <div><article><b>{selectedJobs.length}</b><span>Active jobs</span></article><article><b>{selectedBookings.filter(b=>b.status==='pending').length}</b><span>New requests</span></article><article><b>{selectedJobs.filter(j=>j.status==='in_progress').length}</b><span>In workshop</span></article><article><b>{selectedJobs.filter(j=>j.status==='ready').length}</b><span>Ready</span></article></div>
    </section>

    <div className="plannerColumns">
     <section className="plannerMainColumn">
      <div className="plannerSectionHead"><div><span className="premiumEyebrow">Workshop</span><h2>Jobs for {dateLabel(selected,false)}</h2></div><Link href="/dashboard/jobs">Open all job cards →</Link></div>
      {selectedJobs.length===0?<div className="plannerEmpty"><b>No active jobs on this day.</b><span>Move a job here using the date control or create one from a customer request.</span></div>:selectedJobs.map(j=><article className={'plannerJob status-'+j.status} key={j.id}>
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
   </>:<>
    <section className="plannerRequestInbox">
     <div className="plannerSectionHead"><div><span className="premiumEyebrow">Incoming work</span><h2>{pending.length} awaiting confirmation</h2></div><Link href="/dashboard/bookings">Full Booking Inbox →</Link></div>
     {pending.length===0?<div className="plannerEmpty"><b>All caught up.</b><span>No new booking requests are waiting.</span></div>:pending.map(b=>{const tel=phone(b.phone);return <article className="plannerRequestWide" key={b.id}><div><span className="workshopPlate">{b.registration||'NO REG'}</span></div><div><small>REQUESTED {dateLabel(b.preferred_date).toUpperCase()}</small><h3>{b.service}</h3><p>{b.customer_name}{b.vehicle?' · '+b.vehicle:''}{b.notes?' · '+b.notes:''}</p></div><label>DATE<input type="date" value={b.preferred_date} onChange={e=>updateBooking(b.id,{preferred_date:e.target.value},'Booking date updated.')}/></label><div className="plannerRequestActions"><button disabled={working==='b'+b.id} onClick={()=>updateBooking(b.id,{status:'confirmed'},'Booking confirmed.')}>Confirm</button>{tel&&<a href={'tel:'+tel}>Call</a>}<Link href="/dashboard/bookings">Open</Link></div></article>})}
    </section>
   </>}
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/bookings"><b>✉</b><span>Requests</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/schedule"><b>▦</b><span>Planner</span></Link><Link href="/dashboard/reminders"><b>◎</b><span>Follow-Up</span></Link></nav>
 </main>
}
