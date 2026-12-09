'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getStaffGarages,oneGarage,roleCan,garageAddress,type GarageProfile} from '../../../lib/garage-os';
import {missingPlannerTable} from '../../../lib/workshop-planner';

type Part={id:string;part_number:string|null;name:string;supplier:string|null;supplier_part_number:string|null;location:string|null;quantity:number;reorder_level:number;unit_cost:number;unit_price:number;notes:string;active:boolean;created_at:string;updated_at:string};
type Movement={id:string;inventory_part_id:string;job_id:string|null;movement_type:'receive'|'use'|'adjust';quantity:number;unit_cost:number;note:string;created_at:string};
type Job={id:string;registration:string;customer_name:string;job_type:string;status:string;scheduled_date:string|null};
const blank={part_number:'',name:'',supplier:'',supplier_part_number:'',location:'',quantity:'0',reorder_level:'0',unit_cost:'',unit_price:'',notes:''};
function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function niceDate(v:string){const d=new Date(v);return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})}

export default function PartsStock(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[scope,setScope]=useState<{id:string|null;garage:GarageProfile|null}|null>(null);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[parts,setParts]=useState<Part[]>([]),[movements,setMovements]=useState<Movement[]>([]),[jobs,setJobs]=useState<Job[]>([]),[form,setForm]=useState<any>(blank),[message,setMessage]=useState(''),[available,setAvailable]=useState(true),[filter,setFilter]=useState<'all'|'low'>('all'),[query,setQuery]=useState(''),[showNew,setShowNew]=useState(false),[movementPart,setMovementPart]=useState<Part|null>(null),[mode,setMode]=useState<'receive'|'use'|'adjust'>('receive'),[qty,setQty]=useState('1'),[jobId,setJobId]=useState(''),[note,setNote]=useState(''),[working,setWorking]=useState(false);

 useEffect(()=>{(async()=>{try{if(!supabase)return;const{data:{user}}=await supabase.auth.getUser();if(!user)return;const base=await getStaffGarages(supabase);let target:{id:string|null;garage:GarageProfile|null}|null=null;
 if(!base.error){const a=await supabase.rpc('active_garage_id');if(a.error)return;const m=base.memberships.find(x=>x.active&&x.garage_id===a.data);const g=oneGarage(m?.garages);if(!m||!g||!roleCan(m.role,'parts')||!['active','trial'].includes(g.status))return;target={id:g.id,garage:g}}
 else if(missingPlannerTable(base.error.code)){const probe=await supabase.from('garages').select('id').limit(1);if(!missingPlannerTable(probe.error?.code))return;const legacy=await supabase.rpc('is_staff');if(legacy.error||legacy.data!==true)return;target={id:null,garage:null}}
 else return;setScope(target);setStaff(true);await load(target);
 }catch{setMessage('Could not verify stock permissions.')}finally{setReady(true)}})()},[supabase]);

 async function load(target=scope){
  if(!supabase||!target)return;setMessage('');
  let pq=supabase.from('inventory_parts').select('*').eq('active',true).order('name',{ascending:true});let mq=supabase.from('inventory_movements').select('*').order('created_at',{ascending:false}).limit(50);let jq=supabase.from('job_cards').select('id,registration,customer_name,job_type,status,scheduled_date').in('status',['booked','in_progress','waiting_parts','ready']).order('scheduled_date',{ascending:true}).limit(200);if(target.id){pq=pq.eq('garage_id',target.id);mq=mq.eq('garage_id',target.id);jq=jq.eq('garage_id',target.id)}const[p,m,j]=await Promise.all([pq,mq,jq]);
  if(p.error){if(p.error.code==='42P01'||/inventory_parts/i.test(p.error.message)){setAvailable(false);setParts([]);setMovements([]);setJobs((j.data||[]) as Job[]);return}setMessage(p.error.message);return}
  setAvailable(true);setParts((p.data||[]) as Part[]);if(!m.error)setMovements((m.data||[]) as Movement[]);if(!j.error)setJobs((j.data||[]) as Job[]);
 }

 async function addPart(e:FormEvent){
  e.preventDefault();if(!supabase||!scope||working)return;setWorking(true);setMessage('');
  const payload={...(scope.id?{garage_id:scope.id}:{}),part_number:form.part_number.trim()||null,name:form.name.trim(),supplier:form.supplier.trim()||null,supplier_part_number:form.supplier_part_number.trim()||null,location:form.location.trim()||null,quantity:Number(form.quantity||0),reorder_level:Number(form.reorder_level||0),unit_cost:Number(form.unit_cost||0),unit_price:Number(form.unit_price||0),notes:form.notes.trim()};
  const{data,error}=await supabase.from('inventory_parts').insert(payload).select('*').single();setWorking(false);
  if(error){setMessage(error.message);return}setParts(v=>[...v,data as Part].sort((a,b)=>a.name.localeCompare(b.name)));setForm(blank);setShowNew(false);setMessage('Part added to stock.');
 }

 async function patch(id:string,changes:Partial<Part>,success='Part updated.'){if(!supabase||!scope)return;let q=supabase.from('inventory_parts').update(changes).eq('id',id);if(scope.id)q=q.eq('garage_id',scope.id);const{data,error}=await q.select('id').maybeSingle();if(error||!data)return setMessage(error?.message||'Part was not updated.');setParts(v=>v.map(p=>p.id===id?{...p,...changes}:p));setMessage(success)}

 function openMovement(p:Part,next:'receive'|'use'|'adjust'){setMovementPart(p);setMode(next);setQty('1');setJobId('');setNote('')}
 async function applyMovement(e:FormEvent){
  e.preventDefault();if(!supabase||!scope||!movementPart||working)return;const n=Number(qty||0);if(!Number.isFinite(n)||n<=0)return setMessage('Enter a quantity greater than zero.');if(mode==='use'&&!jobId)return setMessage('Choose the job using this part.');
  setWorking(true);setMessage('');const delta=mode==='use'?-n:n;
  const{data,error}=await supabase.rpc('adjust_inventory_part',{target_part_id:movementPart.id,quantity_change:delta,movement_kind:mode,target_job_id:mode==='use'?jobId:null,movement_note:note});setWorking(false);
  if(error){setMessage(error.message);return}
  setParts(v=>v.map(p=>p.id===movementPart.id?{...p,quantity:Number(data)}:p));setMovementPart(null);setMessage(mode==='use'?'Part used on job and added to its costing.':'Stock quantity updated.');await load();
 }

 const shown=parts.filter(p=>{const text=(p.name+' '+(p.part_number||'')+' '+(p.supplier||'')+' '+(p.location||'')).toLowerCase();const low=Number(p.quantity)<=Number(p.reorder_level);return text.includes(query.toLowerCase())&&(filter==='all'||low)});
 const low=parts.filter(p=>Number(p.quantity)<=Number(p.reorder_level));
 const stockCost=parts.reduce((n,p)=>n+Number(p.quantity)*Number(p.unit_cost),0);
 const stockRetail=parts.reduce((n,p)=>n+Number(p.quantity)*Number(p.unit_price),0);

 if(!ready)return <main className="dashLoading">Loading parts stock…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Parts stock is private business information.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="partsPage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Workshop Stock</span><h1>Parts & Consumables</h1><p>See what is on hand, what needs ordering and which parts have been used on jobs.</p></div><div><Link href="/dashboard/jobs">Job Cards</Link><Link href="/dashboard/purchasing">Purchasing</Link><Link href="/dashboard/costing">Costing</Link><button onClick={()=>setShowNew(!showNew)}>＋ Add Part</button></div></header>
  <div className="partsShell">
   {message&&<div className="workshopNotice">{message}</div>}
   {!available&&<section className="costingActivation"><b>Parts stock activation needed</b><span>The inventory screen is built, but the staff-only database tables are not active yet. The combined script also activates Job Costing.</span><code>v3/supabase/workshop-operations-phase3.sql</code></section>}

   <section className="partsStats"><article><small>ACTIVE LINES</small><b>{parts.length}</b><span>parts & consumables</span></article><article className={low.length?'warn':''}><small>LOW / OUT</small><b>{low.length}</b><span>at or below reorder level</span></article><article><small>STOCK COST</small><b>{money(stockCost)}</b><span>internal value on hand</span></article><article><small>SELL VALUE</small><b>{money(stockRetail)}</b><span>configured line sell value</span></article></section>

   {showNew&&<form className="partsNewForm" onSubmit={addPart}><div className="quickJobHead"><div><span className="premiumEyebrow">New stock line</span><h2>Add part or consumable</h2></div><button type="button" onClick={()=>setShowNew(false)}>×</button></div><div className="formGrid"><label>PART NUMBER<input value={form.part_number} onChange={e=>setForm({...form,part_number:e.target.value})}/></label><label>NAME<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>SUPPLIER<input value={form.supplier} onChange={e=>setForm({...form,supplier:e.target.value})}/></label><label>SUPPLIER PART NO.<input value={form.supplier_part_number} onChange={e=>setForm({...form,supplier_part_number:e.target.value})}/></label><label>LOCATION<input value={form.location} onChange={e=>setForm({...form,location:e.target.value})} placeholder="Shelf / bin"/></label><label>START QTY<input type="number" min="0" step="0.01" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label><label>REORDER AT<input type="number" min="0" step="0.01" value={form.reorder_level} onChange={e=>setForm({...form,reorder_level:e.target.value})}/></label><label>COST EACH £<input type="number" min="0" step="0.01" value={form.unit_cost} onChange={e=>setForm({...form,unit_cost:e.target.value})}/></label><label>SELL EACH £<input type="number" min="0" step="0.01" value={form.unit_price} onChange={e=>setForm({...form,unit_price:e.target.value})}/></label><label className="full">NOTES<textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label></div><button className="workshopPrimary" disabled={!available||working}>{working?'Saving…':'Add Stock Line'}</button></form>}

   <section className="partsControls"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search part number, name, supplier or location…"/><div><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All {parts.length}</button><button className={filter==='low'?'active':''} onClick={()=>setFilter('low')}>Low Stock {low.length}</button><button onClick={()=>load()}>↻ Refresh</button></div></section>

   <div className="partsGrid">
    <section className="partsList">{shown.length===0?<div className="partsEmpty">No parts in this view.</div>:shown.map(p=>{const isLow=Number(p.quantity)<=Number(p.reorder_level);return <article className={isLow?'low':''} key={p.id}><div className="partIdentity"><span className="partCode">{p.part_number||'NO PART NO.'}</span><div><h3>{p.name}</h3><p>{p.supplier||'No supplier'}{p.location?' · '+p.location:''}</p></div></div><div className="partQty"><small>ON HAND</small><b>{Number(p.quantity).toFixed(2)}</b><span>Reorder at {Number(p.reorder_level).toFixed(2)}</span></div><div className="partMoney"><small>COST / SELL</small><b>{money(p.unit_cost)} / {money(p.unit_price)}</b><span>{money(Number(p.quantity)*Number(p.unit_cost))} held</span></div><div className="partActions"><button onClick={()=>openMovement(p,'receive')}>Receive</button><button onClick={()=>openMovement(p,'use')}>Use on Job</button><button onClick={()=>{if(Number(p.quantity)!==0){setMessage('Review and reconcile remaining stock before archiving.');return}if(window.confirm('Archive this empty stock line?'))void patch(p.id,{active:false},'Part archived from active stock.')}}>Archive</button></div></article>})}</section>

    <aside className="partsHistory"><div className="plannerSectionHead"><div><span className="premiumEyebrow">Recent Stock Activity</span><h2>Movements</h2></div></div>{movements.length===0?<div className="partsEmpty">No stock movements yet.</div>:movements.slice(0,20).map(m=>{const p=parts.find(x=>x.id===m.inventory_part_id),j=jobs.find(x=>x.id===m.job_id);return <article key={m.id}><span className={'movementType '+m.movement_type}>{m.movement_type}</span><div><b>{p?.name||'Part'}</b><small>{j?j.registration+' · '+j.job_type:(m.note||'Stock movement')}</small></div><strong>{m.quantity>0?'+':''}{Number(m.quantity).toFixed(2)}</strong><time>{niceDate(m.created_at)}</time></article>})}</aside>
   </div>

   {movementPart&&<div className="partsModalBackdrop"><form className="partsMovementModal" onSubmit={applyMovement}><div className="quickJobHead"><div><span className="premiumEyebrow">Stock Movement</span><h2>{movementPart.name}</h2><p>{movementPart.part_number||'No part number'} · {Number(movementPart.quantity).toFixed(2)} on hand</p></div><button type="button" onClick={()=>setMovementPart(null)}>×</button></div><div className="partsMode"><button type="button" className={mode==='receive'?'active':''} onClick={()=>setMode('receive')}>Receive</button><button type="button" className={mode==='use'?'active':''} onClick={()=>setMode('use')}>Use on Job</button><button type="button" className={mode==='adjust'?'active':''} onClick={()=>setMode('adjust')}>Add / Adjust</button></div><label>QUANTITY<input required type="number" min="0.01" step="0.01" value={qty} onChange={e=>setQty(e.target.value)}/></label>{mode==='use'&&<label>JOB<select required value={jobId} onChange={e=>setJobId(e.target.value)}><option value="">Choose job…</option>{jobs.map(j=><option key={j.id} value={j.id}>{j.registration} · {j.job_type} · {j.customer_name}</option>)}</select></label>}<label>NOTE<input value={note} onChange={e=>setNote(e.target.value)} placeholder="Delivery note / reason / supplier…"/></label><button disabled={working}>{working?'Saving…':mode==='use'?'Use Part on Job':'Update Stock'}</button>{mode==='use'&&<p>This will deduct stock and add the part cost/sell line to the selected job’s costing automatically.</p>}</form></div>}
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/parts"><b>▤</b><span>Parts</span></Link><Link href="/dashboard/costing"><b>∑</b><span>Costing</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
