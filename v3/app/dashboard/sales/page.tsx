'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getActiveStaffGarage,roleCan,type GarageProfile,type GarageMembership} from '../../../lib/garage-os';

type Booking={id:string;service:string;registration:string;vehicle:string;preferred_date:string;customer_name:string;phone:string;notes:string;status:string;created_at:string};
type Stock={id:string;slug:string;make:string;model:string;derivative:string|null;registration?:string|null;price:number|null;status:string};
type Stage='pending'|'confirmed'|'in_progress'|'ready'|'completed'|'cancelled';

const stageInfo:Record<Stage,{label:string;hint:string}>={
 pending:{label:'New Lead',hint:'Needs first contact'},
 confirmed:{label:'Viewing / Contacted',hint:'Customer engaged'},
 in_progress:{label:'Negotiating',hint:'Active sales conversation'},
 ready:{label:'Reserved',hint:'Vehicle being held'},
 completed:{label:'Sold / Closed',hint:'Sale completed'},
 cancelled:{label:'Lost',hint:'Lead closed without sale'}
};

function cleanPhone(v:string){return (v||'').replace(/[^0-9+]/g,'')}
function whatsappPhone(v:string){const p=cleanPhone(v);return p.startsWith('0')?'44'+p.slice(1):p.replace(/^\+/,'')}
function dateLabel(v:string){const d=new Date(v.slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}
function isPartExchange(b:Booking){return b.service==='Part Exchange Valuation'||/part exchange|part-exchange|px\b/i.test(b.notes||'')}
function isSalesLead(b:Booking){return b.service==='Vehicle Viewing'||b.service==='Vehicle Sourcing'||isPartExchange(b)}
function vehicleName(b:Booking){return b.vehicle||b.registration||'Vehicle enquiry'}

export default function SalesLeads(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[leads,setLeads]=useState<Booking[]>([]),[stock,setStock]=useState<Stock[]>([]),[filter,setFilter]=useState<'open'|Stage|'all'>('open'),[message,setMessage]=useState(''),[working,setWorking]=useState('');

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}const base=await getActiveStaffGarage(supabase);setGarage(base.garage);setMembership(base.membership);const allowed=!!base.membership&&roleCan(base.membership.role,'sales');setStaff(allowed);if(allowed)await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setMessage('');
  const[b,s]=await Promise.all([
   supabase.from('bookings').select('*').order('created_at',{ascending:false}).limit(300),
   supabase.from('stock_vehicles').select('id,slug,make,model,derivative,price,status').order('created_at',{ascending:false})
  ]);
  if(b.error||s.error){setMessage(b.error?.message||s.error?.message||'Could not load sales leads.');return}
  setLeads(((b.data||[]) as Booking[]).filter(isSalesLead));setStock((s.data||[]) as Stock[]);
 }

 async function stage(lead:Booking,status:Stage){
  if(!supabase)return;setWorking(lead.id);setMessage('');
  const{error}=await supabase.from('bookings').update({status}).eq('id',lead.id);
  if(error){setWorking('');return setMessage(error.message)}
  const car=matchStock(lead);let stockNote='';
  if(car&&status==='ready'){const{error:se}=await supabase.from('stock_vehicles').update({status:'reserved'}).eq('id',car.id);if(!se){setStock(v=>v.map(x=>x.id===car.id?{...x,status:'reserved'}:x));stockNote=' Showroom vehicle marked reserved.'}}
  if(car&&status==='completed'){const{error:se}=await supabase.from('stock_vehicles').update({status:'sold',featured:false}).eq('id',car.id);if(!se){setStock(v=>v.map(x=>x.id===car.id?{...x,status:'sold'}:x));stockNote=' Showroom vehicle marked sold and hidden.'}}
  setWorking('');setLeads(v=>v.map(x=>x.id===lead.id?{...x,status}:x));
  setMessage('Sales lead moved to '+stageInfo[status].label+'.'+stockNote);
 }

 function matchStock(b:Booking){
  let name=vehicleName(b).toLowerCase();
  if(b.service==='Vehicle Sourcing')return null;
  if(b.service==='Part Exchange Valuation'){
   const match=(b.notes||'').match(/Interested vehicle:\s*([^\n]+)/i);if(!match)return null;name=match[1].trim().toLowerCase();
  }
  return stock.find(s=>name.includes((s.make+' '+s.model).toLowerCase()))||null;
 }

 const openStages:Stage[]=['pending','confirmed','in_progress','ready'];
 const shown=leads.filter(l=>filter==='all'||filter==='open'?filter==='all'||openStages.includes(l.status as Stage):l.status===filter);
 const counts=Object.fromEntries((Object.keys(stageInfo) as Stage[]).map(s=>[s,leads.filter(l=>l.status===s).length]));
 const open=leads.filter(l=>openStages.includes(l.status as Stage)).length;
 const px=leads.filter(isPartExchange).length;
 const reserved=counts.ready||0;
 const sold=counts.completed||0;

 if(!ready)return <main className="dashLoading">Loading vehicle sales…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Sales access required</h1><p>Your Garage OS role does not include vehicle sales.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="salesPipeline">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Vehicle Sales</span><h1>Sales Leads</h1><p>Track viewing requests, part-exchange enquiries and vehicle-sourcing requests from first contact through to sold.</p></div><div><Link href="/dashboard/stock">Stock</Link><Link href={garage?`/g/${garage.slug}/cars`:"/cars"}>Showroom</Link><button onClick={load}>↻ Refresh</button></div></header>
  {message&&<div className="workshopNotice">{message}</div>}
  <section className="salesLeadStats"><article><small>OPEN LEADS</small><b>{open}</b><span>active enquiries</span></article><article><small>PART EXCHANGE</small><b>{px}</b><span>PX interest</span></article><article><small>RESERVED</small><b>{reserved}</b><span>being held</span></article><article><small>SOLD / CLOSED</small><b>{sold}</b><span>completed leads</span></article></section>

  <section className="salesLeadFilters">
   <button className={filter==='open'?'active':''} onClick={()=>setFilter('open')}>Open <b>{open}</b></button>
   <button className={filter==='pending'?'active':''} onClick={()=>setFilter('pending')}>New <b>{counts.pending||0}</b></button>
   <button className={filter==='confirmed'?'active':''} onClick={()=>setFilter('confirmed')}>Contacted <b>{counts.confirmed||0}</b></button>
   <button className={filter==='in_progress'?'active':''} onClick={()=>setFilter('in_progress')}>Negotiating <b>{counts.in_progress||0}</b></button>
   <button className={filter==='ready'?'active':''} onClick={()=>setFilter('ready')}>Reserved <b>{counts.ready||0}</b></button>
   <button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All <b>{leads.length}</b></button>
  </section>

  <section className="salesLeadList">
   {shown.length===0?<div className="workshopEmpty">No sales leads in this view.</div>:shown.map(l=>{const tel=cleanPhone(l.phone),wp=whatsappPhone(l.phone),car=matchStock(l),partEx=isPartExchange(l),st=(l.status as Stage);const sourcing=l.service==='Vehicle Sourcing';const valuation=l.service==='Part Exchange Valuation';const garageName=garage?.name||'the garage';const msg='Hi '+l.customer_name+", it's "+garageName+' regarding '+vehicleName(l)+'. '+(sourcing?'Thanks for your vehicle sourcing request. I am reviewing what you are looking for. ':valuation?'Thanks for your part-exchange valuation request. I am reviewing the details of your current car. ':partEx?'Thanks for your part-exchange enquiry. ':'Thanks for your vehicle enquiry. ')+(sourcing?'I will be in touch if I can help with a suitable car.':valuation?'I will be in touch to discuss the valuation and next steps.':'Let me know if you would like to arrange a viewing or discuss the details.')+' Thanks, '+garageName+'.';return <article className={'salesLeadCard lead-'+l.status} key={l.id}>
    <div className="salesLeadMain">
     <div className="salesLeadVehicle"><span className="salesLeadType">{l.service==='Vehicle Sourcing'?'VEHICLE SOURCING':partEx?'PART EXCHANGE':'VIEWING'}</span><h2>{vehicleName(l)}</h2><p>{l.registration&&l.registration!=='STOCK ENQUIRY'?l.registration:'Stock enquiry'}{car?.price?' · £'+Number(car.price).toLocaleString():''}</p>{car&&<Link href={garage?'/g/'+garage.slug+'/cars/'+car.slug:'/cars/'+car.slug}>View advert →</Link>}</div>
     <div className="salesLeadCustomer"><small>CUSTOMER</small><b>{l.customer_name}</b><span>{l.phone}</span><div>{tel&&<a href={'tel:'+tel}>Call</a>}{wp&&<a target="_blank" rel="noreferrer" href={'https://wa.me/'+wp+'?text='+encodeURIComponent(msg)}>WhatsApp</a>}{l.phone&&<a href={'sms:'+l.phone+'?body='+encodeURIComponent(msg)}>Text</a>}</div></div>
     <div className="salesLeadDate"><small>{l.service==='Vehicle Sourcing'?'ENQUIRY RECEIVED':'PREFERRED VIEWING'}</small><b>{l.service==='Vehicle Sourcing'?dateLabel(l.created_at):dateLabel(l.preferred_date)}</b><span>{l.service==='Vehicle Sourcing'?'Car search request':'Enquiry received '+dateLabel(l.created_at)}</span></div>
     <div className="salesLeadStage"><small>PIPELINE</small><b>{stageInfo[st]?.label||l.status}</b><span>{stageInfo[st]?.hint||''}</span></div>
    </div>
    {l.notes&&<div className="salesLeadNotes"><small>CUSTOMER NOTE</small><p>{l.notes}</p></div>}
    <div className="salesLeadActions">
     <button disabled={working===l.id} className={l.status==='confirmed'?'current':''} onClick={()=>stage(l,'confirmed')}>Contacted / Viewing</button>
     <button disabled={working===l.id} className={l.status==='in_progress'?'current':''} onClick={()=>stage(l,'in_progress')}>Negotiating</button>
     <button disabled={working===l.id} className={l.status==='ready'?'current':''} onClick={()=>stage(l,'ready')}>Reserve</button>
     <button disabled={working===l.id} className={l.status==='completed'?'current':''} onClick={()=>stage(l,'completed')}>Sold / Close</button>
     <button disabled={working===l.id} className="lost" onClick={()=>stage(l,'cancelled')}>Lost</button>
    </div>
   </article>})}
  </section>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/sales"><b>◇</b><span>Sales</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/stock"><b>🚗</b><span>Stock</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
