'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getPrimaryStaffGarage,oneGarage,type GarageMembership,type GarageProfile} from '../../../lib/garage-os';

const featureLabels:Record<string,string>={workshop:'Workshop',showroom:'Public showroom',sales:'Vehicle sales',finance:'Quotes & invoices',job_costing:'Job costing',parts:'Parts stock',purchasing:'Purchasing',follow_up:'Follow-up centre',performance:'Performance reporting'};

export default function GarageSettings(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[form,setForm]=useState<any>(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false),[foundation,setFoundation]=useState(true);
 const canManage=membership?.role==='owner'||membership?.role==='manager';

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}const{data:isStaff}=await supabase.rpc('is_staff');setStaff(!!isStaff);if(isStaff)await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setError('');setMessage('');
  const result=await getPrimaryStaffGarage(supabase);
  if(result.error){const msg=result.error.message||'';if(result.error.code==='42P01'||/garage_memberships|garages/i.test(msg)){setFoundation(false);return}setError(msg);return}
  const g=result.garage,m=result.membership;setFoundation(true);setGarage(g);setMembership(m);
  if(g)setForm({...g,feature_flags:{...(g.feature_flags||{})}});
 }

 function set(k:string,v:any){setForm((f:any)=>({...f,[k]:v}))}
 function setFeature(k:string,v:boolean){setForm((f:any)=>({...f,feature_flags:{...(f.feature_flags||{}),[k]:v}}))}

 async function save(e:FormEvent){
  e.preventDefault();if(!supabase||!garage||!form||!canManage)return;setSaving(true);setError('');setMessage('');
  const payload={name:String(form.name||'').trim(),legal_name:String(form.legal_name||'').trim()||null,tagline:String(form.tagline||'').trim(),phone:String(form.phone||'').trim()||null,email:String(form.email||'').trim()||null,address_line_1:String(form.address_line_1||'').trim()||null,address_line_2:String(form.address_line_2||'').trim()||null,town:String(form.town||'').trim()||null,postcode:String(form.postcode||'').trim()||null,website:String(form.website||'').trim()||null,facebook_url:String(form.facebook_url||'').trim()||null,logo_url:String(form.logo_url||'').trim()||null,primary_color:String(form.primary_color||'#07111A'),accent_color:String(form.accent_color||'#159FFF'),public_showroom:!!form.public_showroom,public_booking:!!form.public_booking,customer_portal:!!form.customer_portal,vehicle_sourcing:!!form.vehicle_sourcing,part_exchange:!!form.part_exchange,feature_flags:form.feature_flags||{}};
  const{data,error}=await supabase.from('garages').update(payload).eq('id',garage.id).select('*').single();setSaving(false);
  if(error){setError(error.message);return}setGarage(data as GarageProfile);setForm({...data,feature_flags:{...((data as any).feature_flags||{})}});setMessage('Garage settings saved.');
 }

 if(!ready)return <main className="dashLoading">Loading Garage OS…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Garage OS settings are private business controls.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;
 if(!foundation)return <main className="garageSettingsPage"><header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS</span><h1>Commercial Foundation</h1><p>Multi-garage settings are built in the app but the database foundation has not been activated yet.</p></div></header><section className="garageSettingsActivation"><b>One commercial foundation script remains to activate.</b><span>It creates garages, memberships, roles and tenant-isolated RLS while preserving L.A Motors as tenant #1.</span><code>v3/supabase/garage-os-commercial-foundation.sql</code></section></main>;
 if(!garage||!form)return <main className="garageSettingsPage"><div className="garageSettingsActivation"><b>No active garage membership found.</b><span>This staff account is authenticated but is not linked to an active Garage OS tenant.</span></div></main>;

 return <main className="garageSettingsPage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS · Tenant Control</span><h1>Business Settings</h1><p>Brand, public features and product configuration for this garage.</p></div><div><Link href={garage?`/g/${garage.slug}`:"/cars"}>Public Site</Link><Link href="/dashboard/team">Team</Link><Link href="/dashboard/services">Services</Link><Link href="/dashboard/performance">Performance</Link><button onClick={load}>↻ Refresh</button></div></header>
  <div className="garageSettingsShell">
   {message&&<div className="workshopNotice">{message}</div>}{error&&<div className="workshopNotice error">{error}</div>}
   <section className="garageTenantStrip"><div><small>GARAGE</small><b>{garage.name}</b><span>{garage.slug}</span></div><div><small>YOUR ROLE</small><b>{membership?.role?.replaceAll('_',' ')}</b><span>{canManage?'Can manage business settings':'Operational access only'}</span></div><div><small>PLAN</small><b>{garage.plan}</b><span>{garage.status}</span></div><div><small>TIMEZONE</small><b>{garage.timezone}</b><span>{garage.currency}</span></div></section>

   <form className="garageSettingsGrid" onSubmit={save}>
    <section className="garageSettingsPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Business Identity</span><h2>Garage profile</h2></div><div className="garageFormGrid"><label>PUBLIC NAME<input disabled={!canManage} value={form.name||''} onChange={e=>set('name',e.target.value)}/></label><label>LEGAL NAME<input disabled={!canManage} value={form.legal_name||''} onChange={e=>set('legal_name',e.target.value)}/></label><label className="wide">TAGLINE<input disabled={!canManage} value={form.tagline||''} onChange={e=>set('tagline',e.target.value)}/></label><label>PHONE<input disabled={!canManage} value={form.phone||''} onChange={e=>set('phone',e.target.value)}/></label><label>EMAIL<input disabled={!canManage} type="email" value={form.email||''} onChange={e=>set('email',e.target.value)}/></label><label className="wide">ADDRESS LINE 1<input disabled={!canManage} value={form.address_line_1||''} onChange={e=>set('address_line_1',e.target.value)}/></label><label className="wide">ADDRESS LINE 2<input disabled={!canManage} value={form.address_line_2||''} onChange={e=>set('address_line_2',e.target.value)}/></label><label>TOWN<input disabled={!canManage} value={form.town||''} onChange={e=>set('town',e.target.value)}/></label><label>POSTCODE<input disabled={!canManage} value={form.postcode||''} onChange={e=>set('postcode',e.target.value.toUpperCase())}/></label><label className="wide">WEBSITE<input disabled={!canManage} value={form.website||''} onChange={e=>set('website',e.target.value)}/></label><label className="wide">FACEBOOK<input disabled={!canManage} value={form.facebook_url||''} onChange={e=>set('facebook_url',e.target.value)}/></label></div></section>

    <section className="garageSettingsPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Brand System</span><h2>Appearance</h2></div><div className="garageBrandPreview" style={{'--preview-primary':form.primary_color,'--preview-accent':form.accent_color} as any}><div><b>{form.name||'Garage OS'}</b><span>{form.tagline||'Automotive Specialists'}</span></div><i/></div><div className="garageFormGrid"><label>PRIMARY COLOUR<input disabled={!canManage} type="color" value={form.primary_color||'#07111A'} onChange={e=>set('primary_color',e.target.value)}/></label><label>ACCENT COLOUR<input disabled={!canManage} type="color" value={form.accent_color||'#159FFF'} onChange={e=>set('accent_color',e.target.value)}/></label><label className="wide">LOGO URL<input disabled={!canManage} value={form.logo_url||''} onChange={e=>set('logo_url',e.target.value)} placeholder="Garage logo URL"/></label></div></section>

    <section className="garageSettingsPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Customer Experience</span><h2>Public features</h2></div><div className="garageToggleList">{[['public_showroom','Public showroom','Customers can browse available and reserved vehicles.'],['public_booking','Online booking','Anonymous visitors can submit workshop booking requests.'],['customer_portal','My Garage','Customers can optionally sign in for saved vehicles and history.'],['vehicle_sourcing','Find Me a Car','Anonymous vehicle sourcing requests.'],['part_exchange','Part exchange','Anonymous part-exchange valuation requests.']].map(([k,title,hint])=><label key={k}><div><b>{title}</b><span>{hint}</span></div><input disabled={!canManage} type="checkbox" checked={!!form[k]} onChange={e=>set(k,e.target.checked)}/></label>)}</div></section>

    <section className="garageSettingsPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Subscription Features</span><h2>Garage modules</h2></div><div className="garageFeatureGrid">{Object.entries(featureLabels).map(([k,label])=><label key={k}><input disabled={!canManage} type="checkbox" checked={form.feature_flags?.[k]!==false} onChange={e=>setFeature(k,e.target.checked)}/><span><b>{label}</b><small>{form.feature_flags?.[k]!==false?'Enabled':'Disabled'}</small></span></label>)}</div><p className="garageFeatureNote">These feature switches are the basis for future Starter / Professional / Premium subscription tiers.</p></section>

    <section className="garageSettingsPanel garageCommercialPanel"><div><span className="premiumEyebrow">Commercial Product</span><h2>Garage OS foundation</h2><p>L.A Motors is tenant #1. This tenant model is designed so future garages can use the same application without sharing customers, jobs, finances or stock.</p></div><div className="garageCommercialFacts"><span><b>{garage.plan}</b> plan</span><span><b>{garage.status}</b> tenant</span><span><b>{membership?.role}</b> access</span><Link href={`/g/${garage.slug}`}>/g/{garage.slug}</Link></div></section>

    {canManage?<button className="garageSettingsSave" disabled={saving}>{saving?'Saving…':'Save Garage Settings'}</button>:<div className="garageSettingsReadOnly">Your role can view these settings but only an Owner or Manager can change them.</div>}
   </form>
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/settings"><b>⚙</b><span>Settings</span></Link><Link href="/dashboard/performance"><b>▥</b><span>Performance</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
