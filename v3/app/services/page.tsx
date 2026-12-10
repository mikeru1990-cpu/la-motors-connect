import Link from 'next/link';
import {getSupabase} from '../../lib/supabase';
import {getPublicGarage} from '../../lib/garage-os';
import './services.css';
import {currentLaMot,LA_MOT_SLUG} from '../../lib/la-mot-availability';
export const dynamic='force-dynamic';

type Service={online_booking?:boolean;code:string;name:string;booking_value:string;description:string;price_label:string;secondary_label:string;cta_label:string;featured:boolean;sort_order:number};
const fallback:Service[]=[
 {code:'KEY',name:'Car Keys',booking_value:'Car Keys',description:'Replacement, spare and lost keys with cutting, coding and immobiliser programming.',price_label:'From £69',secondary_label:'Blade £69 · Remote £99',cta_label:'Book Car Keys',featured:true,sort_order:10},
 {code:'A/C',name:'Air-Con Re-Gas',booking_value:'Air-Con',description:'Professional air-conditioning re-gas for older and newer refrigerant systems.',price_label:'From £50',secondary_label:'R134a £50 · R1234yf £80',cta_label:'Book Air-Con',featured:true,sort_order:20},
 {code:'DIA',name:'Diagnostics',booking_value:'Diagnostics',description:'Fault finding for warning lights, electrical problems and issues that are hard to diagnose.',price_label:'Quote',secondary_label:'Warning lights · electrical faults',cta_label:'Book Diagnostics',featured:false,sort_order:30},
 {code:'SRV',name:'Servicing',booking_value:'Servicing & Repairs',description:'Routine maintenance and servicing matched to the vehicle and its actual requirements.',price_label:'Quote',secondary_label:'Interim · full · maintenance',cta_label:'Book a Service',featured:false,sort_order:40},
 {code:'REP',name:'Repairs',booking_value:'Servicing & Repairs',description:'Mechanical repairs with clear advice before work begins and pricing based on the job.',price_label:'Quote',secondary_label:'Brakes · suspension · batteries',cta_label:'Book a Repair',featured:false,sort_order:50},
 {code:'MOT',name:'MOT',booking_value:'MOT Interest',description:'MOTs are now available. Request your preferred date and the garage will contact you to confirm your appointment.',price_label:'Price on request',secondary_label:'Now taking MOT bookings',cta_label:'Book Your MOT',online_booking:true,featured:false,sort_order:60}
];

export default async function Services(){
 const supabase=getSupabase();let services=fallback;let garage:any=null;
 if(supabase){
  const pub=await getPublicGarage(supabase);garage=pub.garage;
  if(garage?.id){
   const{data,error}=await supabase.from('garage_services').select('code,name,booking_value,description,price_label,secondary_label,cta_label,featured,sort_order,online_booking').eq('garage_id',garage.id).eq('enabled',true).order('sort_order',{ascending:true});
   if(!error)services=(data||[]) as Service[];
  }
 }
 services=services.map(s=>currentLaMot(s,LA_MOT_SLUG,!!supabase&&s.online_booking!==false&&garage?.public_booking!==false));
 const phone=garage?.phone||'07484 770941',tel=phone.replace(/[^0-9+]/g,''),featured=(services.filter(s=>s.featured).length?services.filter(s=>s.featured):services).slice(0,2);
 const linkFor=(s:Service)=>s.code==='MOT'&&((!supabase&&process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW!=='1')||s.online_booking===false||garage?.public_booking===false)?'tel:'+tel:`/booking?service=${encodeURIComponent(s.booking_value)}`;
 const labelFor=(s:Service)=>s.code==='MOT'&&(!supabase||s.online_booking===false||garage?.public_booking===false)?'Contact the garage':s.cta_label||'Book Now';
 const diagnostic=services.find(s=>/diagnostic/i.test(s.name)||/diagnostic/i.test(s.booking_value));
 return <main className="servicesPage">
<section className="servicesHero"><div className="shell servicesHeroInner"><div className="servicesHeroCopy"><span className="servicesKicker">WORKSHOP SERVICES</span><h1>Choose the job.<br/><span>We’ll handle the rest.</span></h1><p>Clear service choices, guide pricing where available and a direct route into booking.</p><div className="servicesHeroActions"><Link href="/booking" className="servicesPrimary">BOOK WORK</Link><a href={'tel:'+tel} className="servicesSecondary">CALL {garage?.name?.toUpperCase()||'LIAM'}</a></div></div><aside className="servicesHeroPanel"><span>NOT SURE WHAT TO BOOK?</span><h2>Describe the problem.</h2><p>Noise, warning light, starting issue or something that just does not feel right?</p>{diagnostic?<Link href={`/booking?service=${encodeURIComponent(diagnostic.booking_value)}`}>Start with {diagnostic.name} <b>→</b></Link>:<Link href="/booking">Start a booking <b>→</b></Link>}</aside></div></section>

{featured.length>0&&<section className="shell servicesFeatured">{featured.map(s=><article key={s.code}><div><span>{s.name.toUpperCase()}</span><h2>{s.price_label}</h2><p>{s.description}</p></div><div className="featuredPrices"><div><small>Guide price</small><b>{s.price_label}</b></div>{s.secondary_label&&<div><small>Details</small><b>{s.secondary_label}</b></div>}</div><Link href={linkFor(s)}>{labelFor(s)} →</Link></article>)}</section>}

<section className="shell servicesCatalogue"><div className="servicesSectionHead"><span>FULL WORKSHOP MENU</span><div><h2>What does your car need?</h2><p>Tap a service to go straight into the booking form with that job already selected.</p></div></div><div className="serviceRows">{services.map((s,i)=><article className="serviceRowPremium" key={s.code}><div className="serviceNumber">{String(i+1).padStart(2,'0')}</div><div className="serviceCodePremium">{s.code}</div><div className="serviceRowCopy"><h3>{s.name}</h3><p>{s.description}</p>{s.secondary_label&&<small>{s.secondary_label}</small>}</div><div className="serviceRowPrice">{s.price_label}</div><Link href={linkFor(s)} className="serviceRowCta">{labelFor(s)}<span>→</span></Link></article>)}</div></section>

<section className="servicesConfidence"><div className="shell servicesConfidenceInner"><span>FULLY INSURED</span><span>PROFESSIONAL EQUIPMENT</span><span>EXPERIENCED TECHNICIANS</span><span>LOCAL STROUD GARAGE</span></div></section>
<section className="shell servicesFinal"><div><span>NEED ADVICE FIRST?</span><h2>Speak to {garage?.name||'L.A Motors'} before you book.</h2><p>If you are unsure what the vehicle needs, call and explain the symptoms.</p></div><a href={'tel:'+tel} className="servicesPrimary">{phone}</a></section>
</main>
}
