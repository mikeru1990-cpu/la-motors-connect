'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';

type Job={id:string;customer_name:string;registration:string;vehicle:string;job_type:string;status:string;scheduled_date:string|null;estimated_total:number|null;final_total:number|null};
type CostItem={id:string;job_id:string;kind:'part'|'labour'|'other';description:string;quantity:number;unit_cost:number;unit_price:number;created_at:string};
const blank={kind:'part',description:'',quantity:'1',unit_cost:'',unit_price:''};
function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function niceDate(v:string|null){if(!v)return 'No date';const d=new Date(v+'T12:00:00');return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}

export default function Costing(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[jobs,setJobs]=useState<Job[]>([]),[items,setItems]=useState<CostItem[]>([]),[selected,setSelected]=useState(''),[form,setForm]=useState<any>(blank),[message,setMessage]=useState(''),[working,setWorking]=useState(false),[available,setAvailable]=useState(true);

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}const{data:isStaff}=await supabase.rpc('is_staff');setStaff(!!isStaff);if(isStaff)await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setMessage('');
  const[j,c]=await Promise.all([
   supabase.from('job_cards').select('id,customer_name,registration,vehicle,job_type,status,scheduled_date,estimated_total,final_total').order('scheduled_date',{ascending:false}).limit(300),
   supabase.from('job_cost_items').select('*').order('created_at',{ascending:true})
  ]);
  if(j.error){setMessage(j.error.message);return}
  setJobs((j.data||[]) as Job[]);const requested=typeof window!=='undefined'?new URLSearchParams(window.location.search).get('job'):null;if(!selected)setSelected(requested&&j.data?.some((x:any)=>x.id===requested)?requested:(j.data?.[0]?.id||''));
  if(c.error){if(c.error.code==='42P01'||/job_cost_items/i.test(c.error.message)){setAvailable(false);setItems([]);return}setMessage(c.error.message);return}
  setAvailable(true);setItems((c.data||[]) as CostItem[]);
 }

 async function addItem(e:FormEvent){
  e.preventDefault();if(!supabase||!selected)return;setWorking(true);setMessage('');
  const payload={job_id:selected,kind:form.kind,description:form.description.trim(),quantity:Number(form.quantity||1),unit_cost:Number(form.unit_cost||0),unit_price:Number(form.unit_price||0)};
  const{data,error}=await supabase.from('job_cost_items').insert(payload).select('*').single();setWorking(false);
  if(error){setMessage(error.message);return}setItems(v=>[...v,data as CostItem]);setForm(blank);setMessage('Cost item added.');
 }

 async function removeItem(id:string){if(!supabase)return;const{error}=await supabase.from('job_cost_items').delete().eq('id',id);if(error)return setMessage(error.message);setItems(v=>v.filter(x=>x.id!==id));setMessage('Cost item removed.')}
 async function useSellTotal(){if(!supabase||!job)return;const{error}=await supabase.from('job_cards').update({final_total:sellTotal}).eq('id',job.id);if(error)return setMessage(error.message);setJobs(v=>v.map(x=>x.id===job.id?{...x,final_total:sellTotal}:x));setMessage('Job final total updated from costing sell total.')}

 const job=jobs.find(j=>j.id===selected)||null;
 const jobItems=items.filter(i=>i.job_id===selected);
 const internalCost=jobItems.reduce((n,i)=>n+Number(i.quantity)*Number(i.unit_cost),0);
 const sellTotal=jobItems.reduce((n,i)=>n+Number(i.quantity)*Number(i.unit_price),0);
 const customerTotal=Number(job?.final_total??sellTotal??0);
 const gross=customerTotal-internalCost;
 const margin=customerTotal>0?gross/customerTotal*100:0;

 if(!ready)return <main className="dashLoading">Loading job costing…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Internal job costs are private business information.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="costingPage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Workshop Profitability</span><h1>Job Costing</h1><p>Track parts, labour and other internal costs against the amount charged to the customer.</p></div><div><Link href="/dashboard/jobs">Job Cards</Link><Link href="/dashboard/parts">Parts Stock</Link><Link href="/dashboard/performance">Performance</Link><Link href={"/dashboard/finance/job-billing"+(selected?"?job="+encodeURIComponent(selected):"")}>Billing Review</Link><button onClick={load}>↻ Refresh</button></div></header>
  <div className="costingShell">
   {message&&<div className="workshopNotice">{message}</div>}
   {!available&&<section className="costingActivation"><b>Costing activation needed</b><span>The app code is ready, but the staff-only costing table has not been activated in Supabase yet.</span><code>v3/supabase/job-costing.sql</code></section>}
   <section className="costingPicker"><label>JOB<select value={selected} onChange={e=>setSelected(e.target.value)}>{jobs.map(j=><option value={j.id} key={j.id}>{j.registration} · {j.job_type} · {j.customer_name}</option>)}</select></label>{job&&<div><span className={'statusTag '+job.status}>{job.status.replaceAll('_',' ')}</span><b>{job.registration}</b><small>{job.vehicle||job.customer_name} · {niceDate(job.scheduled_date)}</small></div>}</section>

   {job&&<><section className="costingSummary">
    <article><small>INTERNAL COST</small><b>{money(internalCost)}</b><span>parts + labour + other</span></article>
    <article><small>LINE SELL VALUE</small><b>{money(sellTotal)}</b><span>sum of costed sell lines</span></article>
    <article><small>CUSTOMER TOTAL</small><b>{money(customerTotal)}</b><span>{job.final_total!=null?'job final total':'using sell-line total'}</span></article>
    <article className={gross<0?'danger':'good'}><small>GROSS MARGIN</small><b>{money(gross)}</b><span>{margin.toFixed(1)}% before overheads/tax</span></article>
   </section>

   <div className="costingGrid">
    <section className="costingPanel"><div className="costingPanelHead"><div><span className="premiumEyebrow">Cost Lines</span><h2>{jobItems.length} item{jobItems.length===1?'':'s'}</h2></div>{sellTotal>0&&<button onClick={useSellTotal}>Use {money(sellTotal)} as Final Total</button>}</div>
     {!available?<div className="costingEmpty">Activate the costing table to start adding parts and labour.</div>:jobItems.length===0?<div className="costingEmpty">No cost lines yet.</div>:<div className="costingList">{jobItems.map(i=>{const cost=Number(i.quantity)*Number(i.unit_cost),sell=Number(i.quantity)*Number(i.unit_price);return <article key={i.id}><span className={'costKind '+i.kind}>{i.kind}</span><div><b>{i.description}</b><span>{Number(i.quantity).toFixed(2)} × cost {money(i.unit_cost)} · sell {money(i.unit_price)}</span></div><div><small>COST</small><b>{money(cost)}</b></div><div><small>SELL</small><b>{money(sell)}</b></div><button onClick={()=>removeItem(i.id)}>×</button></article>})}</div>}
    </section>

    <form className="costingPanel costingForm" onSubmit={addItem}><span className="premiumEyebrow">Add Cost</span><h2>Part, labour or other</h2>
     <label>TYPE<select disabled={!available} value={form.kind} onChange={e=>setForm({...form,kind:e.target.value})}><option value="part">Part</option><option value="labour">Labour</option><option value="other">Other</option></select></label>
     <label>DESCRIPTION<input disabled={!available} required value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="e.g. Front brake pads / Labour"/></label>
     <div><label>QTY / HOURS<input disabled={!available} required type="number" min="0.01" step="0.01" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label><label>COST EACH £<input disabled={!available} type="number" min="0" step="0.01" value={form.unit_cost} onChange={e=>setForm({...form,unit_cost:e.target.value})}/></label></div>
     <label>SELL EACH £<input disabled={!available} type="number" min="0" step="0.01" value={form.unit_price} onChange={e=>setForm({...form,unit_price:e.target.value})}/></label>
     <button disabled={!available||working}>{working?'Adding…':'Add Cost Line'}</button>
     <p>For labour, use quantity as hours. Example: 1.5 hours × internal labour cost and customer labour rate.</p>
    </form>
   </div></>}
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/costing"><b>∑</b><span>Costing</span></Link><Link href="/dashboard/performance"><b>▥</b><span>Performance</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
