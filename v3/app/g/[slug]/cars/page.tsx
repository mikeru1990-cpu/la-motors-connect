import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getSupabase} from '../../../../lib/supabase';
import ShowroomBrowser from '../../../cars/ShowroomBrowser';

export default async function TenantCars({params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const supabase=getSupabase();if(!supabase)return null;
 const{data:garage}=await supabase.from('garages').select('id,slug,name,phone,public_showroom,vehicle_sourcing,part_exchange,status').eq('slug',slug).eq('status','active').maybeSingle();if(!garage)notFound();
 if(!garage.public_showroom)return <main className="tenantFeatureOff"><section><span>{garage.name}</span><h1>Showroom not published.</h1><p>This garage is not currently advertising vehicles through Garage OS.</p><Link href={`/g/${slug}`}>Back to garage</Link></section></main>;
 const{data}=await supabase.from('stock_vehicles').select('slug,make,model,derivative,year,price,mileage,fuel,gearbox,featured,status,image_urls').eq('garage_id',garage.id).in('status',['available','reserved']).order('featured',{ascending:false}).order('created_at',{ascending:false});
 const rows=(data||[]) as any[];
 return <main className="showroomPage tenantShowroomPage"><section className="showroomHero"><div className="tenantShell showroomHeroCompact"><span className="premiumEyebrow">{garage.name} Vehicle Sales</span><h1>Cars for sale</h1><p>Current advertised stock with direct viewing requests. No account required.</p><div className="showroomHeroActions">{garage.phone&&<a href={'tel:'+garage.phone.replace(/[^0-9+]/g,'')} className="premiumBtn">Call {garage.phone}</a>}{garage.vehicle_sourcing&&<Link href={`/find-a-car?garage=${encodeURIComponent(slug)}`} className="premiumBtn">Find Me a Car</Link>}{garage.part_exchange&&<Link href={`/part-exchange?garage=${encodeURIComponent(slug)}`} className="premiumBtn">Value My Car</Link>}</div></div></section><section className="tenantShell showroomContent"><div className="showroomPublicNote"><div><b>No account required.</b><span>Browse every vehicle and send a viewing request directly to {garage.name}.</span></div><Link href={`/g/${slug}`}>Garage home →</Link></div><div className="showroomCount"><span>{rows.length} vehicle{rows.length===1?'':'s'} advertised</span><span>{garage.name} public showroom</span></div><ShowroomBrowser cars={rows} basePath={`/g/${slug}/cars`} garageSlug={slug} garageName={garage.name} phone={garage.phone||''}/></section></main>
}
