'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';

type Car={slug:string;make:string;model:string;derivative?:string|null;year?:number|null;price?:number|null;mileage?:number|null;fuel?:string|null;gearbox?:string|null;featured?:boolean;status?:string;image_urls?:string[];registration?:string;source?:string;externalOnly?:boolean;demoPhoto?:boolean};
function money(v?:number|null){return v?`£${Number(v).toLocaleString()}`:'POA'}

export default function ShowroomBrowser({cars}:{cars:Car[]}){
 const[q,setQ]=useState(''),[make,setMake]=useState('all'),[fuel,setFuel]=useState('all'),[availability,setAvailability]=useState('all'),[sort,setSort]=useState('featured');
 const makes=useMemo(()=>Array.from(new Set(cars.map(c=>c.make).filter(Boolean))).sort(),[cars]);
 const fuels=useMemo(()=>Array.from(new Set(cars.map(c=>c.fuel).filter(Boolean) as string[])).sort(),[cars]);
 const shown=useMemo(()=>{let rows=cars.filter(c=>{const hay=[c.make,c.model,c.derivative,c.registration,c.fuel,c.gearbox,c.year].filter(Boolean).join(' ').toLowerCase();return (!q||hay.includes(q.toLowerCase()))&&(make==='all'||c.make===make)&&(fuel==='all'||c.fuel===fuel)&&(availability==='all'||c.status===availability)});rows=[...rows].sort((a,b)=>{if(sort==='price-low')return Number(a.price||Infinity)-Number(b.price||Infinity);if(sort==='price-high')return Number(b.price||-1)-Number(a.price||-1);if(sort==='year')return Number(b.year||0)-Number(a.year||0);if(sort==='mileage')return Number(a.mileage||Infinity)-Number(b.mileage||Infinity);return Number(!!b.featured)-Number(!!a.featured)});return rows},[cars,q,make,fuel,availability,sort]);
 function clear(){setQ('');setMake('all');setFuel('all');setAvailability('all');setSort('featured')}
 return <>
  <section className="showroomBrowserTools">
   <div className="showroomSearch"><label>SEARCH STOCK<input value={q} onChange={e=>setQ(e.target.value)} placeholder="Make, model, registration…"/></label></div>
   <div className="showroomFilters"><label>MAKE<select value={make} onChange={e=>setMake(e.target.value)}><option value="all">All makes</option>{makes.map(m=><option key={m} value={m}>{m}</option>)}</select></label><label>FUEL<select value={fuel} onChange={e=>setFuel(e.target.value)}><option value="all">All fuel types</option>{fuels.map(f=><option key={f} value={f}>{f}</option>)}</select></label><label>STATUS<select value={availability} onChange={e=>setAvailability(e.target.value)}><option value="all">Available & reserved</option><option value="available">Available</option><option value="reserved">Reserved</option></select></label><label>SORT<select value={sort} onChange={e=>setSort(e.target.value)}><option value="featured">Featured first</option><option value="price-low">Price low to high</option><option value="price-high">Price high to low</option><option value="year">Newest year</option><option value="mileage">Lowest mileage</option></select></label></div>
   <div className="showroomToolFoot"><span><b>{shown.length}</b> vehicle{shown.length===1?'':'s'} match</span><button onClick={clear}>Clear filters</button></div>
  </section>
  {shown.length===0?<section className="showroomNoResults"><b>No vehicles match those filters.</b><span>Clear the filters or tell Liam what you are looking for.</span><div><button onClick={clear}>Show all cars</button><a href="tel:07484770941">Call Liam</a></div></section>:<div className="showroomGrid">{shown.map(c=><article className={`showroomCard ${c.externalOnly?'advertCard':''}`} key={c.slug}>
   <Link href={`/cars/${c.slug}`} className="showroomImage">{c.image_urls?.[0]?<><img src={c.image_urls[0]} alt={`${c.make} ${c.model}`}/>{c.demoPhoto&&<span className="demoPhotoFlag">Demo image</span>}</>:<div className="advertNoPhoto"><span>L.A MOTORS</span><strong>{c.make}</strong><small>Tap for full advert</small></div>}<span className={`showroomBadge ${c.status}`}>{c.status==='reserved'?'Reserved':'Available'}</span></Link>
   <div className="showroomBody"><div className="advertMeta"><span>{c.source||'L.A Motors stock'}</span>{c.registration&&<b>{c.registration}</b>}</div><span className="premiumEyebrow">{c.year||'Year not shown'} · {c.fuel||'Fuel TBC'}</span><h2>{c.make} {c.model}</h2><p>{c.derivative||'Vehicle details available on request'}</p><div className="showroomSpecs"><span>{c.mileage?`${Number(c.mileage).toLocaleString()} miles`:'Mileage on request'}</span>{c.gearbox&&<span>{c.gearbox}</span>}</div><div className="showroomPrice">{money(c.price)}</div><div className="showroomActions"><Link href={`/cars/${c.slug}`} className="premiumBtn primary">View Advert</Link><Link href={`/booking?service=Vehicle%20Viewing&vehicle=${encodeURIComponent(c.make+' '+c.model)}${c.registration?'&registration='+encodeURIComponent(c.registration):''}`} className="premiumBtn">Request Viewing</Link></div></div>
  </article>)}</div>}
 </>
}
