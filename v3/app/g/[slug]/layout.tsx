import Link from 'next/link';
import {getSupabase} from '../../../lib/supabase';

export default async function TenantPublicLayout({children,params}:{children:React.ReactNode;params:Promise<{slug:string}>}){
 const{slug}=await params;const supabase=getSupabase();let garage:any=null;
 if(supabase){const{data}=await supabase.from('garages').select('slug,name,legal_name,tagline,phone,email,address_line_1,address_line_2,town,postcode,country,website,facebook_url,logo_url,primary_color,accent_color,public_showroom,public_booking,customer_portal,vehicle_sourcing,part_exchange,status').eq('slug',slug).eq('status','active').maybeSingle();garage=data||null}
 if(!garage)return <main className="tenantUnavailable"><section><span>GARAGE OS</span><h1>Garage website unavailable.</h1><p>This workspace is not currently published.</p><Link href="/">Garage OS</Link></section></main>;
 const phone=garage.phone||'',tel=phone.replace(/[^0-9+]/g,''),address=[garage.address_line_1,garage.address_line_2,garage.town,garage.postcode].filter(Boolean).join(', ');
 const nav=[{show:true,href:`/g/${slug}`,label:'Home'},{show:garage.public_booking,href:`/g/${slug}/services`,label:'Services'},{show:garage.public_booking,href:`/booking?garage=${encodeURIComponent(slug)}`,label:'Book Online'},{show:garage.public_showroom,href:`/g/${slug}/cars`,label:'Used Cars'},{show:garage.vehicle_sourcing,href:`/find-a-car?garage=${encodeURIComponent(slug)}`,label:'Find a Car'},{show:garage.part_exchange,href:`/part-exchange?garage=${encodeURIComponent(slug)}`,label:'Part Exchange'}].filter(x=>x.show);
 const style={'--tenant-primary':garage.primary_color||'#07111A','--tenant-accent':garage.accent_color||'#159FFF'} as React.CSSProperties;
 return <div className="tenantSite" style={style}>
  <div className="tenantUtility"><div className="tenantShell"><span>{garage.tagline||'Automotive Specialists'}{garage.town?' · '+garage.town:''}</span><div>{address&&<span>{address}</span>}{phone&&<a href={'tel:'+tel}>{phone}</a>}</div></div></div>
  <header className="tenantHeader"><div className="tenantShell tenantHeaderInner"><Link href={`/g/${slug}`} className="tenantBrand">{garage.logo_url?<img src={garage.logo_url} alt={garage.name}/>:<><b>{garage.name}</b><span>{garage.tagline||'Automotive Specialists'}</span></>}</Link><nav>{nav.map(n=><Link key={n.href} href={n.href}>{n.label}</Link>)}{phone&&<a className="tenantCall" href={'tel:'+tel}>Call</a>}</nav></div></header>
  {children}
  <footer className="tenantFooter"><div className="tenantShell tenantFooterGrid"><div><div className="tenantFooterBrand">{garage.logo_url?<img src={garage.logo_url} alt={garage.name}/>:<b>{garage.name}</b>}</div><p>{garage.tagline||'Automotive Specialists'}{garage.town?' in '+garage.town:''}.</p><small>Powered by Garage OS</small></div><div><h4>Customer</h4>{nav.slice(1).map(n=><Link key={n.href} href={n.href}>{n.label}</Link>)}{garage.customer_portal&&<Link href={`/my-garage?garage=${encodeURIComponent(slug)}`}>My Garage</Link>}</div><div><h4>Contact</h4>{address&&<p>{address}</p>}{phone&&<a href={'tel:'+tel}>{phone}</a>}{garage.email&&<a href={'mailto:'+garage.email}>{garage.email}</a>}</div></div></footer>
  <nav className="tenantMobileNav">{nav.slice(0,5).map((n,i)=><Link key={n.href} href={n.href}><b>{['⌂','＋','◇','⌕','↔'][i]||'•'}</b><span>{n.label.replace(' Online','').replace('Used ','')}</span></Link>)}</nav>
 </div>
}
