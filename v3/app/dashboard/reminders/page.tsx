'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {resolveWorkspace,workspaceCan,type Workspace} from '../../../lib/garage-os';
import {invoiceBalance,paymentDateKey} from '../../../lib/invoice-payments';
import {registrationKey,latestServiceJobs} from '../../../lib/business-reporting';

type Customer={id:string;name:string;phone:string|null};
type Vehicle={id:string;customer_id:string|null;registration:string;make:string|null;model:string|null;mot_due:string|null;service_due:string|null};
type Job={id:string;customer_name:string;phone:string|null;registration:string;vehicle:string;job_type:string;status:string;scheduled_date:string|null;created_at:string};
type Invoice={id:string;recorded_payment_pence?:number|null;customer_name:string;phone:string|null;registration:string;vehicle:string;amount:number;status:string;due_date:string|null;created_at:string};
type Booking={id:string;notes?:string;customer_name:string;phone:string;registration:string;vehicle:string;service:string;status:string;preferred_date:string;created_at:string};
type FollowUpKind='MOT'|'Service'|'Ready'|'Invoice'|'Booking'|'Anniversary';
type Reminder={id:string;kind:FollowUpKind;name:string;phone:string|null;registration:string;vehicle:string;date?:string;days?:number;amount?:number;priority:number;message:string;reason:string};

const DAY=86400000;
function today(){const d=new Date();d.setHours(0,0,0,0);return d}
function daysUntil(date:string){const target=new Date(`${date}T00:00:00`);return Math.ceil((target.getTime()-today().getTime())/DAY)}
function dateOnly(value:string){return value.slice(0,10)}
function addYear(value:string){const d=new Date(`${dateOnly(value)}T12:00:00`);d.setFullYear(d.getFullYear()+1);return d.toISOString().slice(0,10)}
function cleanPhone(v:string|null){if(!v)return '';let p=v.replace(/\s+/g,'');if(p.startsWith('0'))p=`44${p.slice(1)}`;if(p.startsWith('+'))p=p.slice(1);return p}
function urgency(days?:number){if(days===undefined)return 2;if(days<0)return 0;if(days<=7)return 1;if(days<=30)return 2;return 3}
function dateLabel(days?:number,date?:string){if(days===undefined)return date||'';if(days<0)return `${Math.abs(days)} day${Math.abs(days)===1?'':'s'} overdue`;if(days===0)return 'Due today';if(days===1)return 'Due tomorrow';return `Due in ${days} days`}
function money(v:number){return `£${Number(v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`}

export default function Reminders(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[scope,setScope]=useState<Workspace|null>(null);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[customers,setCustomers]=useState<Customer[]>([]),[vehicles,setVehicles]=useState<Vehicle[]>([]),[jobs,setJobs]=useState<Job[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[bookings,setBookings]=useState<Booking[]>([]);
 const[message,setMessage]=useState(''),[windowDays,setWindowDays]=useState(45),[filter,setFilter]=useState<'all'|'urgent'|FollowUpKind>('all');

 useEffect(()=>{(async()=>{try{if(!supabase)return;const result=await resolveWorkspace(supabase,'follow_up');if(!result.scope){setMessage(result.error?.message||'Follow-up access required');return}setScope(result.scope);setStaff(true);await load(result.scope)}catch{setMessage('Unable to load follow-ups.')}finally{setReady(true)}})()},[supabase]);
 async function load(target=scope){
  if(!supabase||!target)return;setMessage('');
  let cq=supabase.from('customers').select('id,name,phone'),vq=supabase.from('vehicles').select('id,customer_id,registration,make,model,mot_due,service_due'),jq=supabase.from('job_cards').select('id,customer_name,phone,registration,vehicle,job_type,status,scheduled_date,created_at').in('status',['ready','completed']).order('created_at',{ascending:false}).limit(300),iq=supabase.from('invoices').select('*').eq('status','unpaid').order('created_at',{ascending:false}).limit(200),bq=supabase.from('bookings').select('id,customer_name,phone,registration,vehicle,service,notes,status,preferred_date,created_at').eq('status','pending').order('created_at',{ascending:true}).limit(200);
  if(target.id){cq=cq.eq('garage_id',target.id);vq=vq.eq('garage_id',target.id);jq=jq.eq('garage_id',target.id);iq=iq.eq('garage_id',target.id);bq=bq.eq('garage_id',target.id)}
  const empty=Promise.resolve({data:[],error:null});
  const [c,v,j,i,b]=await Promise.all([workspaceCan(target,'customers')?cq:empty,workspaceCan(target,'customers')?vq:empty,workspaceCan(target,'workshop')?jq:empty,workspaceCan(target,'finance')?iq:empty,workspaceCan(target,'workshop')?bq:empty]);
  const err=c.error||v.error||j.error||i.error||b.error;
  if(err){setCustomers([]);setVehicles([]);setJobs([]);setInvoices([]);setBookings([]);setMessage(err.message||'Could not load follow-ups.');return}
  setCustomers((c.data||[]) as Customer[]);setVehicles((v.data||[]) as Vehicle[]);setJobs((j.data||[]) as Job[]);setInvoices((i.data||[]) as Invoice[]);setBookings((b.data||[]) as Booking[]);
  if((c.data?.length||0)>=1000||(v.data?.length||0)>=1000||(j.data?.length||0)>=300||(i.data?.length||0)>=200||(b.data?.length||0)>=200)setMessage('Some follow-up records may be outside the loaded limits.');
 }

 const reminders=useMemo(()=>{
  const list:Reminder[]=[];const garageName=scope?.garage?.name||'L.A Motors Stroud';const latestServiceIds=new Set(latestServiceJobs(jobs).map(j=>j.id));
  const explicitService=new Set(vehicles.filter(v=>v.service_due).map(v=>registrationKey(v.registration)));

  for(const v of vehicles){
   const c=customers.find(x=>x.id===v.customer_id);
   const name=c?.name||'Customer',phone=c?.phone||null,reg=registrationKey(v.registration),vehicle=[v.make,v.model].filter(Boolean).join(' ')||'vehicle';
   if(v.mot_due){
    const d=daysUntil(v.mot_due);
    if(d<=windowDays&&d>=-180)list.push({id:`mot-${v.id}`,kind:'MOT',name,phone,registration:reg,vehicle,date:v.mot_due,days:d,priority:urgency(d),reason:dateLabel(d,v.mot_due),message:`Hi ${name}, just a reminder from ${garageName} that the MOT for ${reg} ${d<0?'is overdue':'is due on '+v.mot_due}. If you would like to arrange an MOT, please reply or contact the garage. Thanks, ${garageName}.`});
   }
   if(v.service_due){
    const d=daysUntil(v.service_due);
    if(d<=windowDays&&d>=-180)list.push({id:`service-${v.id}`,kind:'Service',name,phone,registration:reg,vehicle,date:v.service_due,days:d,priority:urgency(d),reason:dateLabel(d,v.service_due),message:`Hi ${name}, a quick reminder from ${garageName} that ${reg} ${d<0?'is overdue a service':'is due a service around '+v.service_due}. If you would like to get it booked in, reply or call us and we can arrange a suitable date. Thanks, ${garageName}.`});
   }
  }

  for(const j of jobs){
   const reg=registrationKey(j.registration);
   if(j.status==='ready')list.push({id:`ready-${j.id}`,kind:'Ready',name:j.customer_name,phone:j.phone,registration:reg,vehicle:j.vehicle||'vehicle',priority:0,reason:'Ready to collect',message:`Hi ${j.customer_name}, your ${reg} is ready to collect from ${garageName}. Please get in touch if you need anything before collection. Thanks, ${garageName}.`});
   if(j.status==='completed'&&latestServiceIds.has(j.id)&&!explicitService.has(reg)){
    const base=j.scheduled_date||dateOnly(j.created_at),next=addYear(base),d=daysUntil(next);
    if(d<=windowDays&&d>=-45)list.push({id:`anniversary-${j.id}`,kind:'Anniversary',name:j.customer_name,phone:j.phone,registration:reg,vehicle:j.vehicle||'vehicle',date:next,days:d,priority:urgency(d)+1,reason:d<0?`Service anniversary passed ${Math.abs(d)} days ago`:`12-month service anniversary in ${d} days`,message:`Hi ${j.customer_name}, it's the team at ${garageName}. It's coming up to around 12 months since we last serviced ${reg}. If you would like us to get it booked in for a check or service, just reply or give us a call. Thanks, ${garageName}.`});
   }
  }

  for(const inv of invoices){const remaining=invoiceBalance(inv,paymentDateKey()).outstanding/100;if(remaining<=0)continue;
   const d=inv.due_date?daysUntil(inv.due_date):undefined;
   if(d===undefined||d<=windowDays)list.push({id:`invoice-${inv.id}`,kind:'Invoice',name:inv.customer_name,phone:inv.phone,registration:registrationKey(inv.registration),vehicle:inv.vehicle||'vehicle',date:inv.due_date||undefined,days:d,amount:remaining,priority:d!==undefined&&d<0?0:2,reason:d!==undefined?dateLabel(d,inv.due_date||undefined):'Unpaid invoice',message:`Hi ${inv.customer_name}, it's the team at ${garageName} regarding ${inv.registration}. Just a quick reminder that the outstanding invoice is ${money(remaining)}${inv.due_date?' and is due '+inv.due_date:''}. If you need anything from me, please get in touch. Thanks, ${garageName}.`});
  }

  const now=Date.now();
  for(const b of bookings){
   if(b.service==='Vehicle Viewing'||b.service==='Vehicle Sourcing'||b.service==='Part Exchange Valuation'||/part exchange|part-exchange|px\\b/i.test((b as any).notes||''))continue;
   const age=Math.floor((now-new Date(b.created_at).getTime())/DAY);
   if(age>=1)list.push({id:`booking-${b.id}`,kind:'Booking',name:b.customer_name,phone:b.phone,registration:b.registration.trim().toUpperCase(),vehicle:b.vehicle||'vehicle',date:b.preferred_date,priority:age>=3?0:1,reason:`Waiting ${age} day${age===1?'':'s'} for review`,message:`Hi ${b.customer_name}, it's the team at ${garageName}. I'm following up on your ${b.service==='MOT Interest'?'MOT':b.service} request for ${b.registration}. I'll confirm a suitable date with you as soon as possible. Thanks, ${garageName}.`});
  }

  return list.sort((a,b)=>a.priority-b.priority||(a.days??999)-(b.days??999)||a.name.localeCompare(b.name));
 },[customers,vehicles,jobs,invoices,bookings,windowDays,scope]);

 const shown=reminders.filter(r=>filter==='all'||filter==='urgent'?filter==='all'||r.priority<=1:r.kind===filter);
 const urgent=reminders.filter(r=>r.priority<=1).length,overdue=reminders.filter(r=>r.days!==undefined&&r.days<0).length,readyCount=reminders.filter(r=>r.kind==='Ready').length,unpaidTotal=reminders.filter(r=>r.kind==='Invoice').reduce((n,r)=>n+Number(r.amount||0),0);

 async function copy(text:string){await navigator.clipboard.writeText(text);setMessage('Message copied.')}

 if(!ready)return <main className="shell section"><p className="muted">Loading…</p></main>;
 if(!supabase||!staff)return <main className="shell section"><div className="panel"><h1>Staff access required</h1><p className="muted">Customer follow-up information is private business data.</p><Link className="btn" href="/dashboard">Open Staff Dashboard</Link></div></main>;

 return <main className="shell section followUpCentre">
  <div className="dashboardTop"><div><div className="eyebrow">{scope?.garage?.name||'L.A Motors'} · Customer Retention</div><h1 className="sectionTitle">Follow-Up Centre</h1><p className="muted">One place for overdue MOTs/services, ready vehicles, old booking requests, unpaid invoices and service anniversaries.</p></div><div className="actions"><Link className="btn ghost" href="/dashboard">Dashboard</Link><Link className="btn ghost" href="/dashboard/bookings">Booking Inbox</Link><button className="btn ghost" onClick={()=>load()}>Refresh</button></div></div>
  {message&&<p className="formNotice">{message}</p>}
  <section className="followUpStats"><article className={urgent?'alert':''}><small>NEEDS ACTION</small><b>{urgent}</b><span>urgent follow-ups</span></article><article><small>OVERDUE</small><b>{overdue}</b><span>MOT, service or invoice</span></article><article><small>READY</small><b>{readyCount}</b><span>vehicles to collect</span></article><article><small>UNPAID</small><b>{money(unpaidTotal)}</b><span>remaining balances in this queue</span></article></section>
  <div className="panel followUpPanel">
   <div className="followUpControls"><div><div className="eyebrow">Action Queue</div><h2>{shown.length} follow-up{shown.length===1?'':'s'}</h2></div><div><select value={windowDays} onChange={e=>setWindowDays(Number(e.target.value))}><option value={30}>30-day window</option><option value={45}>45-day window</option><option value={60}>60-day window</option><option value={90}>90-day window</option></select><select value={filter} onChange={e=>setFilter(e.target.value as any)}><option value="all">All follow-ups</option><option value="urgent">Needs action</option><option value="MOT">MOT</option><option value="Service">Service</option><option value="Anniversary">Service anniversaries</option><option value="Ready">Ready to collect</option><option value="Invoice">Invoices</option><option value="Booking">Booking requests</option></select></div></div>
   <div className="reminderList followUpList">{shown.length===0?<div className="ownerEmpty"><b>Nothing needs attention in this view.</b><span>Change the window or filter to review other follow-ups.</span></div>:shown.map(r=>{const wp=cleanPhone(r.phone);return <article className={`reminderRow followUpRow priority-${r.priority}`} key={r.id}><div><div className="followUpBadgeLine"><span className={`statusPill reminder-${r.kind.toLowerCase()}`}>{r.kind==='Anniversary'?'Service Anniversary':r.kind}</span><em>{r.reason}</em></div><h3>{r.name} · {r.registration}</h3><p className="muted">{r.vehicle}{r.amount!==undefined?` · ${money(r.amount)} outstanding`:''}</p><p className="reminderMessage">{r.message}</p></div><div className="reminderActions"><button onClick={()=>copy(r.message)}>Copy</button>{r.phone&&<a href={`sms:${r.phone}?body=${encodeURIComponent(r.message)}`}>Text</a>}{wp&&<a target="_blank" rel="noreferrer" href={`https://wa.me/${wp}?text=${encodeURIComponent(r.message)}`}>WhatsApp</a>}{r.phone&&<a href={`tel:${r.phone}`}>Call</a>}{r.kind==='Booking'&&<Link href={'/dashboard/bookings?booking='+encodeURIComponent(r.id.slice(8))}>Open Request</Link>}{r.kind==='Invoice'&&<Link href="/dashboard/finance">Open Invoice</Link>}{r.kind==='Ready'&&<Link href={'/dashboard/jobs?job='+encodeURIComponent(r.id.slice(6))}>Open Job</Link>}</div></article>})}</div>
  </div>
 </main>
}
