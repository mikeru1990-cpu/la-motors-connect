import Link from 'next/link';
import {getSupabase} from '../../lib/supabase';
import {DEMO_STOCK} from '../../lib/demo-stock';
import ShowroomBrowser from './ShowroomBrowser';
import {getPublicGarage} from '../../lib/garage-os';

export default async function Cars(){
 const supabase=getSupabase();let managedCars:any[]=[];
 if(supabase){const{garage}=await getPublicGarage(supabase);let query=supabase.from('stock_vehicles').select('slug,make,model,derivative,year,price,mileage,fuel,gearbox,featured,status,image_urls').order('created_at',{ascending:false});if(garage?.id)query=query.eq('garage_id',garage.id);const{data}=await query;managedCars=data||[]}
 const managedKeys=new Set(managedCars.map(c=>`${String(c.make).toLowerCase()}|${String(c.model).toLowerCase()}|${c.year||''}`));
 const liveCars=managedCars.filter(c=>['available','reserved'].includes(c.status));
 const demoCars=DEMO_STOCK.filter(c=>!managedKeys.has(`${c.make.toLowerCase()}|${c.model.toLowerCase()}|${c.year||''}`)).map(c=>({...c,externalOnly:true}));
 const cars=[...liveCars,...demoCars];
 return <main className="showroomPage">
  <section className="showroomHero"><div className="shell showroomHeroCompact"><span className="premiumEyebrow">L.A Motors Vehicle Sales</span><h1>Cars for sale</h1><p>Current advertised stock with clear pricing and a direct route to arrange a viewing.</p><div className="showroomHeroActions"><a href="tel:07484770941" className="premiumBtn">Call 07484 770941</a><Link href="/booking?service=Vehicle%20Viewing" className="premiumBtn primary">Book a viewing</Link><Link href="/find-a-car" className="premiumBtn">Find Me a Car</Link><Link href="/part-exchange" className="premiumBtn">Value My Car</Link></div></div></section>
  <section className="shell showroomContent">
   <div className="showroomPublicNote"><div><b>No account required.</b><span>Browse every advert, request a viewing, ask Liam to find a car or send a part-exchange valuation request without signing in.</span></div><div className="showroomPublicActions"><Link href="/find-a-car">Find a car</Link><Link href="/part-exchange">Value my car</Link></div></div>
   <div className="showroomCount"><span>{cars.length} vehicle{cars.length===1?'':'s'} advertised</span><span>Public showroom · no account required</span></div>
   <ShowroomBrowser cars={cars}/>
   <div className="showroomRequest"><div><span className="premiumEyebrow">Looking for something specific?</span><h2>Tell Liam what you need.</h2><p>Send your budget, preferred make/model and must-have requirements. No account needed.</p></div><div className="showroomRequestActions"><Link className="premiumBtn primary" href="/find-a-car">Find Me a Car</Link><a className="premiumBtn" href="tel:07484770941">Call 07484 770941</a></div></div>
  </section>
 </main>
}
