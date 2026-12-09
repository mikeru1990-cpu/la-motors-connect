'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getStaffGarages,oneGarage,roleCan,garageAddress,type GarageProfile} from '../../../lib/garage-os';
import {missingPlannerTable} from '../../../lib/workshop-planner';

type Part={id:string;part_number:string|null;name:string;supplier:string|null;supplier_part_number:string|null;location:string|null;quantity:number;reorder_level:number;unit_cost:number;unit_price:number;active:boolean};
type DraftQty=Record<string,string>;
function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function supplierName(p:Part){return (p.supplier||'Supplier not set').trim()||'Supplier not set'}
function minOrder(p:Part){return Math.max(1,Math.ceil(Number(p.reorder_level)-Number(p.quantity)+1))}

export default function Purchasing(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[scope,setScope]=useState<{id:string|null;garage:GarageProfile|null}|null>(null);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[parts,setParts]=useState<Part[]>([]),[available,setAvailable]=useState(true),[message,setMessage]=useState(''),[selectedSupplier,setSelectedSupplier]=useState('all'),[draft,setDraft]=useState<DraftQty>({}),[receivePart,setReceivePart]=useState<Part|null>(null),[receiveQty,setReceiveQty]=useState('1'),[receiveNote,setReceiveNote]=useState(''),[working,setWorking]=useState(false);

 useEffect(()=>{(async()=>{try{if(!supabase)return;const{data:{user}}=await supabase.auth.getUser();if(!user)return;const base=await getStaffGarages(supabase);let target:{id:string|null;garage:GarageProfile|null}|null=null;
 if(!base.error){const a=await supabase.rpc('active_garage_id');if(a.error)return;const m=base.memberships.find(x=>x.active&&x.garage_id===a.data);const g=oneGarage(m?.garages);if(!m||!g||!roleCan(m.role,'purchasing')||!['active','trial'].includes(g.status))return;target={id:g.id,garage:g}}
 else if(missingPlannerTable(base.error.code)){const probe=await supabase.from('garages').select('id').limit(1);if(!missingPlannerTable(probe.error?.code))return;const legacy=await supabase.rpc('is_staff');if(legacy.error||legacy.data!==true)return;target={id:null,garage:null}}
 else return;setScope(target);setStaff(true);await load(target);
 }catch{setMessage('Could not verify stock permissions.')}finally{setReady(true)}})()},[supabase]);

 async function load(target=scope){
  if(!supabase||!target)return;setMessage('');
  let q=supabase.from('inventory_parts').select('id,part_number,name,supplier,supplier_part_number,location,quantity,reorder_level,unit_cost,unit_price,active').eq('active',true).order('supplier',{ascending:true}).order('name',{ascending:true});if(target.id)q=q.eq('garage_id',target.id);const{data,error}=await q;
  if(error){if(error.code==='42P01'||/inventory_parts/i.test(error.message)){setAvailable(false);setParts([]);return}setMessage(error.message);return}
  const rows=(data||[]) as Part[];setAvailable(true);setParts(rows);setDraft(prev=>{const next={...prev};for(const p of rows)if(next[p.id]===undefined)next[p.id]=String(minOrder(p));return next});
 }

 const low=parts.filter(p=>Number(p.quantity)<=Number(p.reorder_level));
 const suppliers=Array.from(new Set(low.map(supplierName))).sort((a,b)=>a.localeCompare(b));
 const shown=low.filter(p=>selectedSupplier==='all'||supplierName(p)===selectedSupplier);
 const groups=Array.from(new Set(shown.map(supplierName))).map(name=>({name,parts:shown.filter(p=>supplierName(p)===name)}));
 const orderValue=shown.reduce((n,p)=>n+Number(draft[p.id]||0)*Number(p.unit_cost||0),0);
 const totalUnits=shown.reduce((n,p)=>n+Number(draft[p.id]||0),0);

 function orderText(name:string,rows:Part[]){
  const lines=rows.map(p=>{const q=Number(draft[p.id]||0);const ref=p.supplier_part_number||p.part_number||'No ref';return '- '+q+' x '+p.name+' ('+ref+')';});
  const g=scope?.garage;const business=g?.legal_name||g?.name||'L.A Motors Stroud Ltd';return [business,'Parts order - '+name,'','Please supply:',...lines,'',business,g?garageAddress(g):'Unit 2 Butterrow Hill, Bowbridge, Stroud GL5 2EE',g?(g.phone||''):'07484 770941'].join('\n');
 }
 async function copyOrder(name:string,rows:Part[]){await navigator.clipboard.writeText(orderText(name,rows));setMessage(name+' order copied.');}

 async function receive(e:FormEvent){
  e.preventDefault();if(!supabase||!scope||!receivePart||working)return;if(scope.id){setMessage('Receive supplier deliveries against a saved purchase order.');return}const q=Number(receiveQty||0);if(q<=0)return setMessage('Enter a quantity greater than zero.');setWorking(true);setMessage('');
  const{data,error}=await supabase.rpc('adjust_inventory_part',{target_part_id:receivePart.id,quantity_change:q,movement_kind:'receive',target_job_id:null,movement_note:receiveNote||'Received from Purchasing'});setWorking(false);
  if(error){setMessage(error.message);return}setParts(v=>v.map(p=>p.id===receivePart.id?{...p,quantity:Number(data)}:p));setReceivePart(null);setReceiveQty('1');setReceiveNote('');setMessage('Stock received and quantity updated.');
 }

 if(!ready)return <main className="dashLoading">Loading purchasing…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Purchasing is private business information.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="purchasingPage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Workshop Purchasing</span><h1>Reorder Centre</h1><p>Turn low stock into supplier order lists. Use saved purchase orders to record deliveries without counting stock twice.</p></div><div><Link href="/dashboard/parts">Parts Stock</Link><Link href="/dashboard/jobs">Job Cards</Link><Link href="/dashboard/purchasing/orders">Purchase Orders</Link><button onClick={()=>load()}>↻ Refresh</button></div></header>
  <div className="purchasingShell">
   {message&&<div className="workshopNotice">{message}</div>}
   {!available&&<section className="costingActivation"><b>Purchasing activation needed</b><span>Parts Stock is not active in Supabase yet. Run the combined Workshop Operations script first.</span><code>v3/supabase/workshop-operations-phase3.sql</code></section>}

   <section className="purchaseStats"><article className={low.length?'warn':''}><small>LOW / OUT</small><b>{low.length}</b><span>lines need reviewing</span></article><article><small>SUPPLIERS</small><b>{suppliers.length}</b><span>represented in low stock</span></article><article><small>DRAFT QTY</small><b>{totalUnits.toFixed(0)}</b><span>editable units to order</span></article><article><small>EST. COST</small><b>{money(orderValue)}</b><span>using current internal unit cost</span></article></section>

   <section className="purchaseToolbar"><div><button className={selectedSupplier==='all'?'active':''} onClick={()=>setSelectedSupplier('all')}>All Suppliers</button>{suppliers.map(s=><button key={s} className={selectedSupplier===s?'active':''} onClick={()=>setSelectedSupplier(s)}>{s}</button>)}</div><span>Draft quantity defaults to the minimum needed to move each line above its reorder level.</span></section>

   {low.length===0?<section className="purchaseEmpty"><b>No parts are at or below their reorder level.</b><span>The order queue will populate automatically from Parts Stock.</span><Link href="/dashboard/parts">Open Parts Stock</Link></section>:<section className="supplierOrders">{groups.map(g=>{const groupValue=g.parts.reduce((n,p)=>n+Number(draft[p.id]||0)*Number(p.unit_cost||0),0);return <article className="supplierOrder" key={g.name}><header><div><span className="premiumEyebrow">Supplier</span><h2>{g.name}</h2><p>{g.parts.length} line{g.parts.length===1?'':'s'} · estimated {money(groupValue)}</p></div><div><button onClick={()=>copyOrder(g.name,g.parts)}>Copy Order</button><button onClick={()=>window.print()}>Print</button></div></header><div className="supplierOrderLines">{g.parts.map(p=>{const q=Number(draft[p.id]||0);return <div className="supplierOrderLine" key={p.id}><div><span className="partCode">{p.supplier_part_number||p.part_number||'NO REF'}</span><div><b>{p.name}</b><small>{p.location?'Location '+p.location+' · ':''}{Number(p.quantity).toFixed(2)} on hand · reorder at {Number(p.reorder_level).toFixed(2)}</small></div></div><label>ORDER QTY<input type="number" min="0" step="1" value={draft[p.id]??''} onChange={e=>setDraft(v=>({...v,[p.id]:e.target.value}))}/></label><div><small>UNIT COST</small><b>{money(p.unit_cost)}</b></div><div><small>LINE COST</small><b>{money(q*Number(p.unit_cost||0))}</b></div>{scope?.id?<Link href="/dashboard/purchasing/orders">Receive against order</Link>:<button onClick={()=>{setReceivePart(p);setReceiveQty(String(Math.max(1,q||1)));setReceiveNote('')}}>Receive</button>}</div>})}</div><footer><span>Order draft total</span><b>{money(groupValue)}</b></footer></article>})}</section>}

   {receivePart&&<div className="partsModalBackdrop"><form className="partsMovementModal" onSubmit={receive}><div className="quickJobHead"><div><span className="premiumEyebrow">Goods In</span><h2>{receivePart.name}</h2><p>{supplierName(receivePart)} · {receivePart.supplier_part_number||receivePart.part_number||'No supplier reference'}</p></div><button type="button" onClick={()=>setReceivePart(null)}>×</button></div><label>QUANTITY RECEIVED<input required type="number" min="0.01" step="0.01" value={receiveQty} onChange={e=>setReceiveQty(e.target.value)}/></label><label>DELIVERY / ORDER NOTE<input value={receiveNote} onChange={e=>setReceiveNote(e.target.value)} placeholder="Delivery note, invoice reference…"/></label><button disabled={working}>{working?'Receiving…':'Receive into Stock'}</button><p>The quantity will be added to Parts Stock and logged as a stock movement.</p></form></div>}
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/parts"><b>▤</b><span>Parts</span></Link><Link href="/dashboard/purchasing"><b>⇩</b><span>Purchasing</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
