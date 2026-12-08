'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../lib/supabase-browser';

function todayKey(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

export default function PartExchange(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);const[garageSlug,setGarageSlug]=useState(''),[garageName,setGarageName]=useState('L.A Motors'),[garagePhone,setGaragePhone]=useState('07484 770941');
 const[form,setForm]=useState({name:'',phone:'',registration:'',vehicle:'',year:'',mileage:'',condition:'Good',history:'Unknown',mot:'',finance:'No / unsure',details:'',target:''});
 const[saving,setSaving]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 useEffect(()=>{(async()=>{const q=new URLSearchParams(window.location.search);const target=q.get('target')||'';const slug=q.get('garage')||'';if(target)setForm(f=>({...f,target}));if(slug){setGarageSlug(slug);if(supabase){const{data}=await supabase.from('garages').select('name,phone').eq('slug',slug).eq('status','active').maybeSingle();if(data){setGarageName(data.name||'Garage');if(data.phone)setGaragePhone(data.phone)}}}})()},[supabase]);
 const update=(k:string,v:string)=>setForm({...form,[k]:v});
 async function submit(e:FormEvent){e.preventDefault();setSaving(true);setError('');try{
  const notes=[
   form.target?'Interested vehicle: '+form.target:'General part-exchange valuation',
   'Current vehicle: '+form.vehicle,
   form.year?'Year: '+form.year:'',
   'Mileage: '+form.mileage,
   'Condition: '+form.condition,
   'Service history: '+form.history,
   form.mot?'MOT until: '+form.mot:'MOT: not supplied',
   'Outstanding finance: '+form.finance,
   form.details?'Customer notes: '+form.details:''
  ].filter(Boolean).join('\n');
  const res=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({service:'Part Exchange Valuation',registration:form.registration.trim().toUpperCase(),vehicle:form.target||form.vehicle.trim(),preferred_date:todayKey(),customer_name:form.name.trim(),phone:form.phone.trim(),notes,garage_slug:garageSlug||undefined})});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not send valuation request.');setSent(true)
 }catch(e){setError(e instanceof Error?e.message:'Could not send valuation request.')}finally{setSaving(false)}}
 if(sent){const showroom=garageSlug?`/g/${garageSlug}/cars`:'/cars';return <main className="pxPage"><section className="carFinderSuccess"><span className="premiumEyebrow">Part Exchange</span><div className="bookingSuccessMark">✓</div><h1>Valuation request sent.</h1><p>No account was created. {garageName} can review the details of your current car and contact you directly.</p><div><Link className="premiumBtn primary" href={showroom}>Back to Showroom</Link><a className="premiumBtn" href={'tel:'+garagePhone.replace(/[^0-9+]/g,'')}>Call {garageName}</a></div></section></main>}
 return <main className="pxPage">
  <section className="pxHero"><div><span className="premiumEyebrow">{garageName} Part Exchange</span><h1>What could your current car be worth?</h1><p>Send the basics and the garage can contact you to discuss a part-exchange valuation. No account required.</p></div><Link href={garageSlug?`/g/${garageSlug}/cars`:"/cars"}>← Browse cars</Link></section>
  <section className="pxLayout"><form className="pxForm" onSubmit={submit}><div className="pxTarget">{form.target?<><small>INTERESTED IN</small><b>{form.target}</b><span>Your current car will be assessed against this enquiry.</span></>:<><small>GENERAL VALUATION</small><b>No showroom vehicle selected</b><span>You can still send your current-car details.</span></>}</div>
   <div className="pxFormHead"><span className="premiumEyebrow">Your current car</span><h2>Vehicle details</h2></div>
   <div className="pxGrid"><label>REGISTRATION<input required value={form.registration} onChange={e=>update('registration',e.target.value.toUpperCase())} placeholder="AB12 CDE"/></label><label>MAKE / MODEL<input required value={form.vehicle} onChange={e=>update('vehicle',e.target.value)} placeholder="e.g. Ford Focus"/></label><label>YEAR<input value={form.year} onChange={e=>update('year',e.target.value.replace(/[^0-9]/g,'').slice(0,4))} inputMode="numeric" placeholder="e.g. 2018"/></label><label>MILEAGE<input required value={form.mileage} onChange={e=>update('mileage',e.target.value.replace(/[^0-9]/g,''))} inputMode="numeric" placeholder="e.g. 62000"/></label><label>CONDITION<select value={form.condition} onChange={e=>update('condition',e.target.value)}><option>Excellent</option><option>Good</option><option>Average</option><option>Needs attention</option></select></label><label>SERVICE HISTORY<select value={form.history} onChange={e=>update('history',e.target.value)}><option>Full</option><option>Part</option><option>None</option><option>Unknown</option></select></label><label>MOT EXPIRY <span>(optional)</span><input type="date" value={form.mot} onChange={e=>update('mot',e.target.value)}/></label><label>OUTSTANDING FINANCE<select value={form.finance} onChange={e=>update('finance',e.target.value)}><option>No / unsure</option><option>No</option><option>Yes</option></select></label><label className="wide">ANY DAMAGE / MODIFICATIONS / EXTRA DETAILS<textarea value={form.details} onChange={e=>update('details',e.target.value)} placeholder="Scratches, warning lights, recent work, modifications, extras…"/></label></div>
   <div className="pxContact"><span className="premiumEyebrow">Contact details</span><div><label>NAME<input required value={form.name} onChange={e=>update('name',e.target.value)} placeholder="Your name"/></label><label>MOBILE<input required value={form.phone} onChange={e=>update('phone',e.target.value)} inputMode="tel" placeholder="07..."/></label></div></div>
   {error&&<p className="bookingError">{error}</p>}<button className="pxSubmit" disabled={saving}>{saving?'Sending…':'Request Part-Exchange Valuation →'}</button><small className="carFinderPrivacy">This is an enquiry only, not a guaranteed valuation or offer. No account is created.</small>
  </form>
  <aside className="pxAside"><span className="premiumEyebrow">What happens next?</span><h2>A proper valuation needs the car.</h2><p>The online form gives the garage enough information to start the conversation. Final value can depend on condition, history and physical inspection.</p><div className="pxSteps"><div><b>1</b><span>Send your vehicle details.</span></div><div><b>2</b><span>The garage reviews the enquiry.</span></div><div><b>3</b><span>Arrange inspection/viewing if appropriate.</span></div></div><div className="carFinderCall"><small>Prefer to talk?</small><a href={"tel:"+garagePhone.replace(/[^0-9+]/g,"")}>{garagePhone}</a></div></aside>
  </section>
 </main>
}
