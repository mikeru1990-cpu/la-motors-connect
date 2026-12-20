'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getStaffGarages,oneGarage} from '../../../lib/garage-os';

function slugify(v:string){return v.toLowerCase().trim().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,48)}
function trialEnd(){const d=new Date();d.setDate(d.getDate()+14);return d.toISOString()}

export default function GarageStart(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[session,setSession]=useState<any>(null),[foundation,setFoundation]=useState(true),[hasGarage,setHasGarage]=useState(false),[garageName,setGarageName]=useState(''),[mode,setMode]=useState<'login'|'signup'>('signup'),[name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[form,setForm]=useState({business_name:'',legal_name:'',phone:'',business_email:'',town:'',postcode:'',plan:'professional'}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[createdSlug,setCreatedSlug]=useState('');

 useEffect(()=>{if(!supabase){setReady(true);return}let mounted=true;supabase.auth.getSession().then(({data})=>{if(!mounted)return;setSession(data.session);if(data.session)checkWorkspace();else setReady(true)});const{data:l}=supabase.auth.onAuthStateChange((_event,s)=>{if(!mounted)return;setSession(s);if(s)checkWorkspace();else{setHasGarage(false);setReady(true)}});return()=>{mounted=false;l.subscription.unsubscribe()}},[supabase]);

 async function checkWorkspace(){
  if(!supabase)return;const result=await getStaffGarages(supabase);
  if(result.error){const m=result.error.message||'';if(result.error.code==='42P01'||/garage_memberships|garages/i.test(m)){setFoundation(false);setReady(true);return}setError(m);setReady(true);return}
  setFoundation(true);if(result.memberships.length){setHasGarage(true);const g=oneGarage(result.memberships[0].garages);if(g)setGarageName(g.name)}setReady(true);
 }

 async function auth(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');if(mode==='login'){const{error}=await supabase.auth.signInWithPassword({email:email.trim(),password});setBusy(false);if(error)setError(error.message);return}const redirect=window.location.origin+'/garage-os/start';const{data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:redirect,data:{name:name.trim()}}});setBusy(false);if(error){setError(error.message);return}if(!data.session)setMessage('Account created. Check your email to confirm it, then return here to create the garage workspace.');else setMessage('Account ready. Complete the garage details below.')}

 async function createGarage(e:FormEvent){
  e.preventDefault();if(!supabase||!session?.user)return;setBusy(true);setError('');setMessage('');
  const user=session.user;let slug=slugify(form.business_name);if(slug.length<3)slug='garage-'+Date.now().toString().slice(-6);
  const payload={created_by:user.id,slug,name:form.business_name.trim(),legal_name:form.legal_name.trim()||form.business_name.trim(),tagline:'Automotive Specialists',status:'trial',plan:form.plan,timezone:'Europe/London',currency:'GBP',phone:form.phone.trim()||null,email:form.business_email.trim()||user.email||null,town:form.town.trim()||null,postcode:form.postcode.trim().toUpperCase()||null,country:'United Kingdom',public_showroom:false,public_booking:false,customer_portal:false,vehicle_sourcing:false,part_exchange:false,trial_ends_at:trialEnd()};
  let insert=await supabase.from('garages').insert(payload).select('*').single();
  if(insert.error?.code==='23505'){slug=slug+'-'+Date.now().toString().slice(-4);insert=await supabase.from('garages').insert({...payload,slug}).select('*').single()}
  if(insert.error){setBusy(false);setError(insert.error.message);return}
  const garage=insert.data;const display=(user.user_metadata?.name||name||user.email?.split('@')[0]||'Owner').trim();
  const member=await supabase.from('garage_memberships').insert({garage_id:garage.id,user_id:user.id,email:user.email||email.trim(),display_name:display,job_title:'Owner',role:'owner',active:true});
  if(member.error){setBusy(false);setError('Garage workspace created, but owner access could not be attached: '+member.error.message);return}
  const selection=await supabase.rpc('set_active_garage',{target_garage:garage.id});
  if(selection.error){setBusy(false);setError('Private trial created. Select your workspace from the dashboard: '+selection.error.message);return}
  const starterServices=[
   {garage_id:garage.id,code:'DIA',name:'Diagnostics',hint:'Fault finding, warning lights and electrical diagnosis',price_label:'Quote',sort_order:10},
   {garage_id:garage.id,code:'SRV',name:'Servicing',hint:'Routine servicing and vehicle maintenance',price_label:'Quote',sort_order:20},
   {garage_id:garage.id,code:'REP',name:'Repairs',hint:'Mechanical repairs and general workshop work',price_label:'Quote',sort_order:30}
  ];
  const seeded=await supabase.from('garage_services').insert(starterServices);
  if(seeded.error)console.warn('Could not seed starter services',seeded.error.message);
  setBusy(false);
  setCreatedSlug(slug);setGarageName(form.business_name.trim());setHasGarage(true);setMessage('Private trial workspace created. Public activation requires platform review. You are the Owner.');
 }

 if(!ready)return <main className="garageStartPage"><section className="garageStartCard">Loading Garage OS…</section></main>;
 if(!foundation)return <main className="garageStartPage"><section className="garageStartCard"><span>GARAGE OS</span><h1>Commercial foundation not activated yet.</h1><p>The self-service onboarding screens are built, but the tenant tables need to be activated before a new garage can be created.</p><code>v3/supabase/garage-os-commercial-foundation.sql</code><Link href="/">Back to L.A Motors</Link></section></main>;

 if(!session)return <main className="garageStartPage"><section className="garageStartPitch"><span>GARAGE OS</span><h1>Run the whole garage from one system.</h1><p>Workshop, customers, vehicle sales, quotes, invoices, stock, parts, purchasing, follow-ups and performance — with your own garage workspace.</p><div className="garageStartFeatures"><span>Workshop control</span><span>Customer CRM</span><span>Used-car showroom</span><span>Quotes & invoices</span><span>Parts & purchasing</span><span>Owner reporting</span></div><small>14-day workspace trial · each staff member uses their own login</small></section><form className="garageStartCard" onSubmit={auth}><span>{mode==='signup'?'CREATE OWNER ACCOUNT':'OWNER SIGN IN'}</span><h2>{mode==='signup'?'Start Garage OS':'Continue your setup'}</h2>{mode==='signup'&&<label>YOUR NAME<input required value={name} onChange={e=>setName(e.target.value)}/></label>}<label>EMAIL<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><label>PASSWORD<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='signup'?'new-password':'current-password'}/></label>{error&&<p className="formError">{error}</p>}{message&&<p className="formNotice">{message}</p>}<button className="garageStartPrimary" disabled={busy}>{busy?'Working…':mode==='signup'?'Create Owner Account':'Sign In'}</button><button type="button" className="garageJoinSwitch" onClick={()=>{setMode(mode==='signup'?'login':'signup');setError('');setMessage('')}}>{mode==='signup'?'Already have an account? Sign in':'New garage? Create owner account'}</button></form></main>;

 if(hasGarage)return <main className="garageStartPage"><section className="garageStartCard garageStartReady"><span>GARAGE OS WORKSPACE</span><div className="bookingSuccessMark">✓</div><h1>{garageName||'Your garage'} is connected.</h1><p>{message||'This account already belongs to a Garage OS workspace.'}</p>{createdSlug&&<div className="garageWorkspaceUrl"><small>GARAGE SLUG</small><code>{createdSlug}</code></div>}<div className="garageStartActions"><Link className="garageStartPrimary" href="/dashboard">Open Owner Dashboard</Link>{createdSlug&&<Link href={`/g/${createdSlug}`}>View Garage Profile</Link>}<Link href="/dashboard/settings">Business Settings</Link><Link href="/dashboard/services">Services & Pricing</Link><Link href="/dashboard/team">Invite Your Team</Link></div></section></main>;

 return <main className="garageStartPage"><section className="garageStartPitch"><span>OWNER SETUP</span><h1>Create your garage workspace.</h1><p>This becomes your isolated Garage OS tenant. Other garages cannot access its customers, jobs, finances, stock or staff.</p><div className="garageStartFeatures"><span>Private tenant data</span><span>Owner / manager roles</span><span>Optional customer portal</span><span>Public showroom controls</span></div></section><form className="garageStartCard" onSubmit={createGarage}><span>BUSINESS DETAILS</span><h2>Set up the garage</h2><div className="garageStartGrid"><label className="wide">GARAGE / TRADING NAME<input required value={form.business_name} onChange={e=>setForm({...form,business_name:e.target.value})} placeholder="e.g. Riverside Auto Centre"/></label><label className="wide">LEGAL NAME<input value={form.legal_name} onChange={e=>setForm({...form,legal_name:e.target.value})} placeholder="Company name if different"/></label><label>PHONE<input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} inputMode="tel"/></label><label>BUSINESS EMAIL<input type="email" value={form.business_email} onChange={e=>setForm({...form,business_email:e.target.value})}/></label><label>TOWN<input value={form.town} onChange={e=>setForm({...form,town:e.target.value})}/></label><label>POSTCODE<input value={form.postcode} onChange={e=>setForm({...form,postcode:e.target.value.toUpperCase()})}/></label><label className="wide">STARTING PLAN<select value={form.plan} onChange={e=>setForm({...form,plan:e.target.value})}><option value="professional">Professional Trial</option><option value="premium">Premium Trial</option></select></label></div>{error&&<p className="formError">{error}</p>}{message&&<p className="formNotice">{message}</p>}<button className="garageStartPrimary" disabled={busy}>{busy?'Creating workspace…':'Create Garage Workspace →'}</button><small>No public website features are switched on automatically. Configure branding and customer features after the workspace is created.</small></form></main>
}
