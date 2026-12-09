'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {resolveWorkspace,type Workspace} from '../../../lib/garage-os';
import {isWorkshopBooking} from '../../../lib/workshop-planner';

type Booking={
 id:string;user_id:string|null;service:string;registration:string;vehicle:string;preferred_date:string;
 customer_name:string;phone:string;notes:string;status:string;created_at:string
};

function niceDate(v:string){const d=new Date(`${v}T12:00:00`);return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'})}
function phoneLink(v:string){return (v||'').replace(/[^0-9+]/g,'')}
function whatsappPhone(v:string){const p=phoneLink(v);return p.startsWith('0')?`44${p.slice(1)}`:p.replace(/^\+/,'')}

export default function BookingInbox(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[scope,setScope]=useState<Workspace|null>(null);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[bookings,setBookings]=useState<Booking[]>([]);
 const[filter,setFilter]=useState('pending'),[working,setWorking]=useState(''),[message,setMessage]=useState(''),[linkedJobs,setLinkedJobs]=useState<Record<string,string>>({}),[focused,setFocused]=useState('');
 useEffect(()=>{(async()=>{try{if(!supabase)return;const result=await resolveWorkspace(supabase,'workshop');if(!result.scope){setMessage(result.error?.message||'Workshop access required');return}setScope(result.scope);setStaff(true);setFocused(new URLSearchParams(window.location.search).get('booking')||'');await load(result.scope)}catch{setMessage('Unable to verify workshop access.')}finally{setReady(true)}})()},[supabase]);

 async function load(target=scope){if(!supabase||!target)return;setMessage('');let q=supabase.from('bookings').select('*').order('created_at',{ascending:false}).limit(200);if(target.id)q=q.eq('garage_id',target.id);const{data,error}=await q;if(error){setBookings([]);setLinkedJobs({});setMessage(error.message);return}const rows=(data||[]) as Booking[];setBookings(rows);setLinkedJobs({});if(rows.length){let jobs=supabase.from('job_cards').select('id,booking_id').in('booking_id',rows.map(b=>b.id));if(target.id)jobs=jobs.eq('garage_id',target.id);const linked=await jobs;if(linked.error){setMessage('Booking records loaded; linked job lookup failed. '+linked.error.message);return}setLinkedJobs(Object.fromEntries((linked.data||[]).filter(j=>j.booking_id).map(j=>[j.booking_id,j.id])))}}

 async function updateBooking(id:string,changes:Partial<Booking>,note:string){if(!supabase||!scope||working)return;setWorking(id);let q=supabase.from('bookings').update(changes).eq('id',id);if(scope.id)q=q.eq('garage_id',scope.id);const{data,error}=await q.select('id').maybeSingle();setWorking('');if(error||!data)return setMessage(error?.message||'Booking was not updated.');setBookings(v=>v.map(b=>b.id===id?{...b,...changes}:b));setMessage(note)}

 async function createJob(b:Booking){
  if(!supabase||!scope||working||!isWorkshopBooking(b))return;setWorking(b.id);setMessage('');
  try{
   if(scope.mode==='commercial'){
    const result=await supabase.rpc('confirm_workshop_booking',{target_booking:b.id,expected_garage:scope.id});
    if(result.error||!result.data)throw Error(['42883','PGRST202'].includes(result.error?.code||'')?'Transactional booking conversion is not activated yet. No job has been created.':result.error?.message||'No job confirmation returned.');
    await load();setLinkedJobs(v=>({...v,[b.id]:String(result.data)}));setMessage('Booking confirmed. Linked job is available in the workshop diary.');return;
   }
   const existing=await supabase.from('job_cards').select('id').eq('booking_id',b.id).maybeSingle();
   if(existing.data){await supabase.from('bookings').update({status:'confirmed'}).eq('id',b.id);setMessage('This request already has a job card. Booking marked confirmed.');await load();return}
   let customerId:string|null=null;
   const ec=await supabase.from('customers').select('id').eq('phone',b.phone).limit(1).maybeSingle();
   if(ec.data?.id)customerId=ec.data.id;
   else{const c=await supabase.from('customers').insert({name:b.customer_name,phone:b.phone}).select('id').single();if(c.error)throw c.error;customerId=c.data.id}
   const reg=b.registration.trim().toUpperCase();
   let vehicleId:string|null=null;
   const ev=await supabase.from('vehicles').select('id').eq('registration',reg).limit(1).maybeSingle();
   if(ev.data?.id)vehicleId=ev.data.id;
   else{const parts=b.vehicle.trim().split(/\s+/);const v=await supabase.from('vehicles').insert({customer_id:customerId,registration:reg,make:parts[0]||null,model:parts.slice(1).join(' ')||null}).select('id').single();if(v.error)throw v.error;vehicleId=v.data.id}
   const j=await supabase.from('job_cards').insert({customer_id:customerId,vehicle_id:vehicleId,booking_id:b.id,customer_name:b.customer_name,phone:b.phone,registration:reg,vehicle:b.vehicle||'',job_type:b.service,description:b.notes||'',scheduled_date:b.preferred_date,status:'booked'});
   if(j.error)throw j.error;
   const u=await supabase.from('bookings').update({status:'confirmed'}).eq('id',b.id);if(u.error)throw u.error;
   setMessage('Booking confirmed and workshop job created.');
   await load();
  }catch(e:any){setMessage(e?.message||'Could not confirm this booking.')}finally{setWorking('')}
 }

 const workshopBookings=bookings.filter(isWorkshopBooking);const counts={pending:workshopBookings.filter(b=>b.status==='pending').length,confirmed:workshopBookings.filter(b=>b.status==='confirmed').length,cancelled:workshopBookings.filter(b=>b.status==='cancelled').length};
 const shown=workshopBookings.filter(b=>focused?b.id===focused:filter==='all'||b.status===filter);

 if(!ready)return <main className="dashLoading">Loading booking inbox…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Customer booking requests are private.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="bookingInbox">
  <header className="workshopJobsTop">
   <div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Customer Requests</span><h1>Booking Inbox</h1><p>Review new requests, contact the customer and turn approved work into a job card.</p></div>
   <div><Link href="/dashboard/schedule">Diary</Link><Link href="/dashboard/jobs">Jobs</Link><button onClick={()=>load()}>↻ Refresh</button></div>
  </header>
  {message&&<div className="workshopNotice">{message}</div>}{focused&&<div className="workshopNotice">Showing selected booking. <button onClick={()=>setFocused('')}>Show all requests</button></div>}
  <section className="bookingInboxTabs">
   <button className={filter==='pending'?'active':''} onClick={()=>setFilter('pending')}><b>{counts.pending}</b><span>New</span></button>
   <button className={filter==='confirmed'?'active':''} onClick={()=>setFilter('confirmed')}><b>{counts.confirmed}</b><span>Confirmed</span></button>
   <button className={filter==='cancelled'?'active':''} onClick={()=>setFilter('cancelled')}><b>{counts.cancelled}</b><span>Cancelled</span></button>
   <button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}><b>{workshopBookings.length}</b><span>All</span></button>
  </section>
  <section className="bookingInboxList">
   {shown.length===0?<div className="workshopEmpty">No booking requests in this view.</div>:shown.map(b=>{
    const tel=phoneLink(b.phone),wp=whatsappPhone(b.phone);
    const msg=`Hi ${b.customer_name}, it's the team at ${scope?.garage?.name||'L.A Motors'} regarding your ${b.service} request for ${b.registration}. Your preferred date is ${niceDate(b.preferred_date)}.`;
    return <article className={`bookingInboxCard booking-${b.status}`} key={b.id}>
     <div className="bookingInboxMain">
      <div className="bookingInboxVehicle"><span className="workshopPlate">{b.registration||'NO REG'}</span><div><span className={`statusTag ${b.status}`}>{b.status.replaceAll('_',' ')}</span><h2>{b.service==='MOT Interest'?'MOT':b.service}</h2><p>{b.vehicle||'Vehicle details not supplied'}</p></div></div>
      <div className="bookingInboxCustomer"><small>CUSTOMER</small><b>{b.customer_name}</b><span>{b.phone}</span><div>{tel&&<a href={`tel:${tel}`}>Call</a>}{wp&&<a target="_blank" rel="noreferrer" href={`https://wa.me/${wp}?text=${encodeURIComponent(msg)}`}>WhatsApp</a>}</div></div>
      <div className="bookingInboxDate"><small>PREFERRED DATE</small><b>{niceDate(b.preferred_date)}</b>{b.status==='pending'?<input type="date" defaultValue={b.preferred_date} onBlur={e=>{if(e.target.value&&e.target.value!==b.preferred_date)updateBooking(b.id,{preferred_date:e.target.value},'Preferred date updated.')}}/>:<span>{b.preferred_date}</span>}</div>
     </div>
     {b.notes&&<div className="bookingInboxNotes"><small>CUSTOMER NOTES</small><p>{b.notes}</p></div>}
     <div className="bookingInboxActions">
      {b.status==='pending'&&<button className="bookingConfirm" disabled={!!working} onClick={()=>createJob(b)}>{working===b.id?'Creating…':'Confirm + Create Job'}</button>}
      {b.status==='pending'&&<button className="bookingCancel" disabled={working===b.id} onClick={()=>updateBooking(b.id,{status:'cancelled'},'Booking request cancelled.')}>Decline / Cancel</button>}
      {b.status==='cancelled'&&<button disabled={working===b.id} onClick={()=>updateBooking(b.id,{status:'pending'},'Booking moved back to new requests.')}>Reopen Request</button>}
      {linkedJobs[b.id]?<><Link href={'/dashboard/jobs?job='+encodeURIComponent(linkedJobs[b.id])}>Open linked job →</Link><Link href={'/dashboard/check-in?job='+encodeURIComponent(linkedJobs[b.id])}>Vehicle check-in →</Link></>:b.status==='confirmed'&&<Link href="/dashboard/jobs">Open Job Cards →</Link>}
     </div>
    </article>
   })}
  </section>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/bookings"><b>✉</b><span>Requests</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/stock"><b>🚗</b><span>Stock</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
