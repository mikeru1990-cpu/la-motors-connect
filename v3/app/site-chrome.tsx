'use client';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {usePathname} from 'next/navigation';
import {BRAND_IMAGE} from './brand-image';
import {getBrowserSupabase} from '../lib/supabase-browser';
import {DEFAULT_GARAGE_SLUG,garageAddress,getPublicGarage,type GarageProfile} from '../lib/garage-os';

const nav=[
 {href:'/',label:'Home',short:'Home',icon:'⌂'},
 {href:'/services',label:'Services',short:'Services',icon:'⚙'},
 {href:'/booking',label:'Book Online',short:'Book',icon:'＋'},
 {href:'/cars',label:'Used Cars',short:'Cars',icon:'◇'},
 {href:'/my-garage',label:'My Garage',short:'Garage',icon:'○'}
];
function active(path:string,href:string){return href==='/'?path==='/':path===href||path.startsWith(href+'/')}
function Brand({garage}:{garage:GarageProfile|null}){const current=!garage||garage.slug===DEFAULT_GARAGE_SLUG;if(garage?.logo_url)return <div className="brandSystem"><img className="brandImageOfficial" src={garage.logo_url} alt={(garage.legal_name||garage.name)+' — '+garage.tagline}/></div>;if(current)return <div className="brandSystem"><img className="brandImageOfficial" src={BRAND_IMAGE} alt="L.A Motors Stroud Ltd — Automotive Specialists"/></div>;return <div className="tenantTextBrand"><b>{garage?.name||'Garage OS'}</b><span>{garage?.tagline||'Automotive Specialists'}</span></div>}

export default function SiteChrome({children}:{children:React.ReactNode}){
 const path=usePathname();const supabase=useMemo(()=>getBrowserSupabase(),[]);const[garage,setGarage]=useState<GarageProfile|null>(null);
 useEffect(()=>{let mounted=true;(async()=>{if(!supabase)return;const q=new URLSearchParams(window.location.search);const requested=q.get('garage')||DEFAULT_GARAGE_SLUG;const{garage}=await getPublicGarage(supabase,requested);if(mounted)setGarage(garage)})();return()=>{mounted=false}},[supabase,path]);
 const appShell=(path==='/demo'&&process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1')||path.startsWith('/dashboard')||path.startsWith('/garage-os')||path.startsWith('/join/')||path.startsWith('/staff-reset')||path.startsWith('/g/');if(appShell)return <>{children}</>;
 const phone=garage?.phone||'07484 770941',tel=phone.replace(/[^0-9+]/g,''),town=garage?.town||'Stroud',address=garageAddress(garage)||'Unit 2 Butterrow Hill, Bowbridge, Stroud, GL5 2EE';
 const visibleNav=nav.filter(n=>n.href!=='/cars'||garage?.public_showroom!==false).filter(n=>n.href!=='/booking'||garage?.public_booking!==false).filter(n=>n.href!=='/my-garage'||garage?.customer_portal!==false);
 const style={'--tenant-primary':garage?.primary_color||'#07111A','--tenant-accent':garage?.accent_color||'#159FFF'} as React.CSSProperties;
 return <div className="tenantPublicShell" style={style}>
  <div className="utilityBar"><div className="shell utilityInner"><span>{garage?.tagline||'Automotive Specialists'} · {town}</span><div><span className="utilityAddress">{address}</span><a href={'tel:'+tel}>{phone}</a></div></div></div>
  <header className="siteHeader"><div className="shell navWrap"><Link href="/" className="brandLockup" aria-label={(garage?.name||'L.A Motors')+' home'}><Brand garage={garage}/></Link><nav className="desktopNav" aria-label="Main navigation">{visibleNav.map(n=><Link key={n.href} href={n.href} className={`${active(path,n.href)?'navActive ':''}${n.href==='/booking'?'navBook':''}`}>{n.label}</Link>)}<a className="navCall" href={'tel:'+tel}>{phone}</a></nav></div></header>
  {children}
  <footer><div className="shell footerGrid"><div className="footerIntro"><div className="footerBrand"><Brand garage={garage}/></div><p>Workshop services, vehicle care and quality used vehicles from {garage?.name||'L.A Motors'}.</p><div className="footerTrust"><span>Professional workshop</span><span>Direct local support</span><span>Garage OS powered</span></div></div><div><h4>Explore</h4><Link href="/services">Services</Link>{garage?.public_booking!==false&&<Link href="/booking">Book online</Link>}{garage?.public_showroom!==false&&<Link href="/cars">Used cars</Link>}{garage?.customer_portal!==false&&<Link href="/my-garage">My Garage</Link>}</div><div><h4>Contact</h4><p>{address}</p><a href={'tel:'+tel}>{phone}</a><Link href="/dashboard" className="staffLoginLink">Staff login</Link></div></div></footer>
  <nav className="mobileNav" aria-label="Mobile navigation">{visibleNav.map(n=><Link key={n.href} href={n.href} className={`${active(path,n.href)?'mobileActive ':''}${n.href==='/booking'?'mobileBook':''}`} aria-current={active(path,n.href)?'page':undefined}><span className="mobileNavIcon">{n.icon}</span><b>{n.short}</b></Link>)}</nav>
 </div>
}
