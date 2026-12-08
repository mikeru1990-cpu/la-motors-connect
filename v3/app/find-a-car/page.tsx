'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../lib/supabase-browser';

function todayKey(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

export default function FindACar(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);const[garageSlug,setGarageSlug]=useState(''),[garageName,setGarageName]=useState('L.A Motors'),[garagePhone,setGaragePhone]=useState('07484 770941');
 const[form,setForm]=useState({name:'',phone:'',budget:'',vehicle:'',fuel:'Any',gearbox:'Any',mileage:'',requirements:'',partExchange:''});
 const[saving,setSaving]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 useEffect(()=>{(async()=>{const q=new URLSearchParams(window.location.search);const slug=q.get('garage')||'';if(!slug)return;setGarageSlug(slug);if(supabase){const{data}=await supabase.from('garages').select('name,phone').eq('slug',slug).eq('status','active').maybeSingle();if(data){setGarageName(data.name||'Garage');if(data.phone)setGaragePhone(data.phone)}}})()},[supabase]);
 const update=(k:string,v:string)=>setForm({...form,[k]:v});
 async function submit(e:FormEvent){e.preventDefault();setSaving(true);setError('');try{
  const notes=[
   form.budget?'Budget: £'+form.budget:'Budget: not specified',
   'Fuel: '+form.fuel,
   'Gearbox: '+form.gearbox,
   form.mileage?'Max mileage: '+form.mileage:'Max mileage: not specified',
   form.requirements?'Must-haves: '+form.requirements:'',
   form.partExchange?'Part exchange: '+form.partExchange:''
  ].filter(Boolean).join('\n');
  const res=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({service:'Vehicle Sourcing',registration:'SOURCING',vehicle:form.vehicle.trim(),preferred_date:todayKey(),customer_name:form.name.trim(),phone:form.phone.trim(),notes,garage_slug:garageSlug||undefined})});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not send request.');setSent(true)
 }catch(e){setError(e instanceof Error?e.message:'Could not send request.')}finally{setSaving(false)}}
 if(sent){const showroom=garageSlug?`/g/${garageSlug}/cars`:'/cars';const tel=garagePhone.replace(/[^0-9+]/g,'');return <main className="carFinderPage"><section className="carFinderSuccess"><span className="premiumEyebrow">Request received</span><div className="bookingSuccessMark">✓</div><h1>{garageName} has your car search.</h1><p>No account was created. The garage can contact you directly if a suitable vehicle becomes available or can be sourced.</p><div><Link className="premiumBtn primary" href={showroom}>Back to Showroom</Link><a className="premiumBtn" href={'tel:'+tel}>Call {garageName}</a></div></section></main>}
 return <main className="carFinderPage">
  <section className="carFinderHero"><div><span className="premiumEyebrow">{garageName} Vehicle Sourcing</span><h1>Can’t see the right car?</h1><p>Tell the garage what you want and your budget. No account required.</p><div className="premiumTrust"><span>NO ACCOUNT NEEDED</span><span>LOCAL INDEPENDENT GARAGE</span><span>PART EXCHANGE WELCOME</span></div></div><Link href={garageSlug?`/g/${garageSlug}/cars`:"/cars"}>← Browse current stock</Link></section>
  <section className="carFinderLayout"><form className="carFinderForm" onSubmit={submit}><div><span className="premiumEyebrow">Your search</span><h2>What are you looking for?</h2><p>Give as much or as little detail as you know.</p></div>
   <div className="carFinderGrid"><label className="wide">MAKE / MODEL / TYPE<input required value={form.vehicle} onChange={e=>update('vehicle',e.target.value)} placeholder="e.g. Ford Kuga, automatic SUV, small first car…"/></label><label>BUDGET £<input value={form.budget} onChange={e=>update('budget',e.target.value.replace(/[^0-9]/g,''))} inputMode="numeric" placeholder="e.g. 8000"/></label><label>MAX MILEAGE<input value={form.mileage} onChange={e=>update('mileage',e.target.value.replace(/[^0-9]/g,''))} inputMode="numeric" placeholder="e.g. 60000"/></label><label>FUEL<select value={form.fuel} onChange={e=>update('fuel',e.target.value)}><option>Any</option><option>Petrol</option><option>Diesel</option><option>Hybrid</option><option>Electric</option></select></label><label>GEARBOX<select value={form.gearbox} onChange={e=>update('gearbox',e.target.value)}><option>Any</option><option>Manual</option><option>Automatic</option></select></label><label className="wide">MUST-HAVES<textarea value={form.requirements} onChange={e=>update('requirements',e.target.value)} placeholder="Seats, colour, features, age, engine size, parking sensors…"/></label><label className="wide">PART EXCHANGE <span>(optional)</span><input value={form.partExchange} onChange={e=>update('partExchange',e.target.value)} placeholder="Current car, registration or rough details"/></label></div>
   <div className="carFinderContact"><span className="premiumEyebrow">Contact details</span><div><label>NAME<input required value={form.name} onChange={e=>update('name',e.target.value)} placeholder="Your name"/></label><label>MOBILE<input required value={form.phone} onChange={e=>update('phone',e.target.value)} inputMode="tel" placeholder="07..."/></label></div></div>
   {error&&<p className="bookingError">{error}</p>}<button className="carFinderSubmit" disabled={saving}>{saving?'Sending…':'Send My Car Search →'}</button><small className="carFinderPrivacy">This sends an enquiry to {garageName}. It does not create an account.</small>
  </form>
  <aside className="carFinderAside"><span className="premiumEyebrow">How it works</span><h2>One enquiry. The garage does the searching.</h2><ol><li><b>1</b><span>Tell us your budget and what you need.</span></li><li><b>2</b><span>The garage reviews the request and can contact you directly.</span></li><li><b>3</b><span>If something suitable is available or can be sourced, arrange a viewing.</span></li></ol><div className="carFinderCall"><small>Prefer to talk?</small><a href={"tel:"+garagePhone.replace(/[^0-9+]/g,"")}>{garagePhone}</a></div></aside>
  </section>
 </main>
}
