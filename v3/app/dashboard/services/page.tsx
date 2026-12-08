'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getActiveStaffGarage,type GarageProfile,type GarageMembership} from '../../../lib/garage-os';

type Service={id:string;garage_id:string;code:string;name:string;hint:string;price_label:string;active:boolean;sort_order:number};
const blank={code:'',name:'',hint:'',price_label:'Quote',sort_order:'100'};

export default function ServiceMenu(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[services,setServices]=useState<Service[]>([]),[foundation,setFoundation]=useState(true),[form,setForm]=useState<any>(blank),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState('');
 const canManage=membership?.role==='owner'||membership?.role==='manager';

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setError('');setMessage('');
  const base=await getActiveStaffGarage(supabase);
  if(base.error){const m=base.error.message||'';if(base.error.code==='42P01'||/garage_services|garage_memberships/i.test(m)){setFoundation(false);return}setError(m);return}
  setGarage(base.garage);setMembership(base.membership);if(!base.garage)return;
  const{data,error}=await supabase.from('garage_services').select('*').eq('garage_id',base.garage.id).order('sort_order',{ascending:true}).order('name',{ascending:true});
  if(error){if(error.code==='42P01'){setFoundation(false);return}setError(error.message);return}setFoundation(true);setServices((data||[]) as Service[]);
 }

 async function add(e:FormEvent){
  e.preventDefault();if(!supabase||!garage||!canManage)return;setBusy('new');setError('');
  const payload={garage_id:garage.id,code:form.code.trim().toUpperCase().slice(0,8)||form.name.trim().slice(0,3).toUpperCase(),name:form.name.trim(),hint:form.hint.trim(),price_label:form.price_label.trim()||'Quote',sort_order:Number(form.sort_order||100),active:true};
  const{data,error}=await supabase.from('garage_services').insert(payload).select('*').single();setBusy('');if(error){setError(error.message);return}setServices(v=>[...v,data as Service].sort((a,b)=>a.sort_order-b.sort_order));setForm(blank);setMessage('Service added to the garage menu.');
 }

 async function patch(service:Service,changes:Partial<Service>){if(!supabase||!canManage)return;setBusy(service.id);setError('');const{error}=await supabase.from('garage_services').update(changes).eq('id',service.id);setBusy('');if(error){setError(error.message);return}setServices(v=>v.map(s=>s.id===service.id?{...s,...changes}:s).sort((a,b)=>a.sort_order-b.sort_order));setMessage('Service menu updated.');}
 async function remove(service:Service){if(!supabase||!canManage||!confirm('Delete '+service.name+' from this garage menu?'))return;setBusy(service.id);const{error}=await supabase.from('garage_services').delete().eq('id',service.id);setBusy('');if(error)return setError(error.message);setServices(v=>v.filter(s=>s.id!==service.id));setMessage('Service removed.');}

 if(!ready)return <main className="dashLoading">Loading service menu…</main>;
 if(!garage&&!foundation)return <main className="garageSettingsPage"><header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS</span><h1>Service Menu</h1></div></header><section className="garageSettingsActivation"><b>Commercial foundation activation needed.</b><span>Per-garage service menus are built but need the Garage OS foundation tables.</span><code>v3/supabase/garage-os-commercial-foundation.sql</code></section></main>;
 if(!garage)return <main className="dashLogin"><div className="customerCard"><h1>Garage workspace required</h1><Link className="customerPrimary" href="/garage-os/start">Create Garage Workspace</Link></div></main>;

 return <main className="garageServicesPage"><header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS · Customer Menu</span><h1>Services & Public Pricing</h1><p>{garage.name} · control what customers can choose when booking online.</p></div><div><Link href="/dashboard/settings">Business Settings</Link><Link href={`/booking?garage=${encodeURIComponent(garage.slug)}`}>Preview Booking</Link><button onClick={load}>↻ Refresh</button></div></header><div className="garageServicesShell">{message&&<div className="workshopNotice">{message}</div>}{error&&<div className="workshopNotice error">{error}</div>}
  <section className="garageServiceSummary"><article><small>ACTIVE SERVICES</small><b>{services.filter(s=>s.active).length}</b><span>visible to customers</span></article><article><small>HIDDEN</small><b>{services.filter(s=>!s.active).length}</b><span>kept in configuration</span></article><article><small>PLAN</small><b>{garage.plan}</b><span>{canManage?'pricing editable':'view only'}</span></article></section>
  <div className="garageServicesGrid"><section className="garageServiceList">{services.length===0?<div className="garageServiceEmpty">No services configured yet.</div>:services.map(s=><article key={s.id} className={!s.active?'disabled':''}><div className="garageServiceCode">{s.code}</div><div className="garageServiceMain"><label>SERVICE<input disabled={!canManage||busy===s.id} defaultValue={s.name} onBlur={e=>{if(e.target.value.trim()&&e.target.value!==s.name)patch(s,{name:e.target.value.trim()})}}/></label><label>DESCRIPTION<input disabled={!canManage||busy===s.id} defaultValue={s.hint} onBlur={e=>{if(e.target.value!==s.hint)patch(s,{hint:e.target.value})}}/></label></div><div className="garageServicePrice"><label>PUBLIC PRICE LABEL<input disabled={!canManage||busy===s.id} defaultValue={s.price_label} onBlur={e=>{if(e.target.value!==s.price_label)patch(s,{price_label:e.target.value.trim()||'Quote'})}}/></label><label>ORDER<input disabled={!canManage||busy===s.id} type="number" defaultValue={s.sort_order} onBlur={e=>{const n=Number(e.target.value||100);if(n!==s.sort_order)patch(s,{sort_order:n})}}/></label></div><div className="garageServiceActions"><button disabled={!canManage||busy===s.id} className={s.active?'active':''} onClick={()=>patch(s,{active:!s.active})}>{s.active?'Public':'Hidden'}</button><button disabled={!canManage||busy===s.id} className="danger" onClick={()=>remove(s)}>Delete</button></div></article>)}</section>
   <aside><form className="garageAddService" onSubmit={add}><span className="premiumEyebrow">Add Service</span><h2>New booking option</h2><label>SHORT CODE<input disabled={!canManage} value={form.code} onChange={e=>setForm({...form,code:e.target.value})} placeholder="MOT"/></label><label>SERVICE NAME<input disabled={!canManage} required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="e.g. MOT Test"/></label><label>DESCRIPTION<input disabled={!canManage} value={form.hint} onChange={e=>setForm({...form,hint:e.target.value})} placeholder="What customers should know"/></label><label>PUBLIC PRICE LABEL<input disabled={!canManage} value={form.price_label} onChange={e=>setForm({...form,price_label:e.target.value})} placeholder="From £75 / £99 / Quote"/></label><label>SORT ORDER<input disabled={!canManage} type="number" value={form.sort_order} onChange={e=>setForm({...form,sort_order:e.target.value})}/></label><button disabled={!canManage||busy==='new'}>{busy==='new'?'Adding…':'Add Service'}</button><p>This is display wording only; it does not calculate tax or promise a final invoice amount.</p></form></aside>
  </div>
 </div><nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/services"><b>☷</b><span>Services</span></Link><Link href="/dashboard/settings"><b>⚙</b><span>Settings</span></Link><Link href="/dashboard/team"><b>♙</b><span>Team</span></Link><Link href="/dashboard/performance"><b>▥</b><span>Performance</span></Link></nav></main>
}
