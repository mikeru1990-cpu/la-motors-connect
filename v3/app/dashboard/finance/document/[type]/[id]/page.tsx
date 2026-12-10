'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {getBrowserSupabase} from '../../../../../../lib/supabase-browser';
import {garageAddress,getStaffGarages,oneGarage,roleCan,type GarageProfile,type GarageMembership} from '../../../../../../lib/garage-os';

type IssuanceSnapshot={tax_mode:'non_vat'|'vat_registered';vat_number?:string;tax_point?:string;line_details?:{source:string;quantity:number;unit_net_pence:number;tax_code:string}[];taxable_net_pence?:number;outside_scope_pence?:number;exempt_pence?:number;supplier_name:string;supplier_address:string;supplier_phone:string|null;supplier_email:string|null;customer_address:string;supply_date:string;issued_at:string};
type Doc={id:string;billing_net_pence?:number|null;billing_vat_pence?:number|null;billing_lines?:{source:string;description:string;gross_pence:number;net_pence:number;vat_pence:number;vat_bps?:number}[]|null;issuance_snapshot?:IssuanceSnapshot|null;recorded_payment_pence?:number|null;repair_approval_id?:string|null;approved_repair_lines?:{description:string;amount_pence:number}[]|null;job_id:string|null;customer_name:string;phone:string|null;registration:string;vehicle:string;description:string;amount:number;status:string;created_at:string;valid_until?:string|null;due_date?:string|null;invoice_number?:number};

function niceDate(v?:string|null){if(!v)return '—';const d=new Date(v.slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}
function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function cleanPhone(v:string|null){return (v||'').replace(/[^0-9+]/g,'')}
function whatsappPhone(v:string|null){const p=cleanPhone(v);return p.startsWith('0')?'44'+p.slice(1):p.replace(/^\+/,'')}

export default function FinanceDocument(){
 const params=useParams<{type:string;id:string}>();
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[doc,setDoc]=useState<Doc|null>(null),[error,setError]=useState('');
 const type=params?.type==='invoice'?'invoice':'quote';
 const id=params?.id||'';

 useEffect(()=>{(async()=>{
  if(!supabase){setReady(true);return}
  const{data:{session}}=await supabase.auth.getSession();
  if(!session){setReady(true);return}
  const base=await getStaffGarages(supabase);const active=await supabase.rpc('active_garage_id');
  const member=base.memberships.find(m=>m.active&&m.garage_id===active.data);const g=oneGarage(member?.garages);
  if(base.error||active.error||!member||!g||!roleCan(member.role,'finance')||!['active','trial'].includes(g.status)){setReady(true);return}
  setGarage(g);setMembership(member);
  setStaff(true);
  const table=type==='invoice'?'invoices':'quotes';
  const{data,error}=await supabase.from(table).select('*').eq('id',id).eq('garage_id',g.id).single();
  if(error)setError(error.message);else setDoc(data as Doc);
  setReady(true);
 })()},[supabase,type,id]);

 if(!ready)return <main className="documentLoading">Loading document…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Finance access required</h1><p>Your Garage OS role does not include quotes and invoices.</p><Link className="customerPrimary" href="/dashboard">Staff Dashboard</Link></div></main>;
 if(error||!doc)return <main className="documentLoading"><div><h1>Document not found</h1><p>{error||'This record could not be loaded.'}</p><Link href="/dashboard/finance">Back to Finance</Link></div></main>;

 const isReview=type==='quote'&&!!doc.repair_approval_id;
 const balance=type==='invoice'?(doc.status==='void'?0:doc.status==='paid'?0:Math.max(0,Number(doc.amount)-(Number(doc.recorded_payment_pence||0)/100))):Number(doc.amount);
 const label=isReview?'REVIEW QUOTATION':type==='invoice'?(doc.issuance_snapshot?.tax_mode==='vat_registered'?'VAT INVOICE':'INVOICE'):'QUOTE';
 const number=type==='invoice'&&doc.invoice_number?'INV-'+String(doc.invoice_number).padStart(5,'0'):'QUOTE-'+doc.id.slice(0,8).toUpperCase();
 const snap=type==='invoice'?doc.issuance_snapshot:null;const tel=cleanPhone(doc.phone),wp=whatsappPhone(doc.phone),garageName=snap?.supplier_name||garage?.name||'the garage',address=snap?.supplier_address||garageAddress(garage),supplierName=snap?.supplier_name||garage?.legal_name||garageName,supplierPhone=snap?snap.supplier_phone:garage?.phone,supplierEmail=snap?snap.supplier_email:garage?.email;
 const message=type==='invoice'
  ? 'Hi '+doc.customer_name+', it\'s '+garageName+'. Your invoice '+number+' for '+doc.registration+' has an outstanding balance of '+money(balance)+(doc.due_date?' and is due '+niceDate(doc.due_date):'')+'. Please get in touch if you need anything. Thanks, '+garageName+'.'
  : 'Hi '+doc.customer_name+', it\'s '+garageName+'. Your quote '+number+' for '+doc.registration+' is '+money(doc.amount)+(doc.valid_until?' and is valid until '+niceDate(doc.valid_until):'')+'. Please get in touch if you would like to discuss it. Thanks, '+garageName+'.';

 return <main className="financeDocumentPage">
  <div className="financeDocumentToolbar">
   <div><Link href="/dashboard/finance">← Finance</Link><span>{label} · {number}</span></div>
   <div>{tel&&<a href={'tel:'+tel}>Call</a>}{!isReview&&wp&&<a target="_blank" rel="noreferrer" href={'https://wa.me/'+wp+'?text='+encodeURIComponent(message)}>WhatsApp</a>}{!isReview&&doc.phone&&<a href={'sms:'+doc.phone+'?body='+encodeURIComponent(message)}>Text</a>}<button onClick={()=>window.print()}>Print / Save PDF</button></div>
  </div>

  <article className="financeDocument">
   <header className="financeDocumentHeader">
    <div className="financeDocumentBrand">{garage?.logo_url?<img className="financeTenantLogo" src={garage.logo_url} alt={garage.name}/>:<><div className="financeDocumentLogo">{garage?.slug==='la-motors-stroud'?'L.A':'GOS'}</div><div><strong>{garage?.name||'GARAGE OS'}</strong><span>{garage?.legal_name||''}</span><small>{garage?.tagline||'AUTOMOTIVE SPECIALISTS'}</small></div></>}</div>
    <div className="financeDocumentTitle"><span>{label}</span><h1>{number}</h1><em className={'documentStatus status-'+doc.status}>{doc.status.replaceAll('_',' ')}</em></div>
   </header>

   <section className="financeDocumentMeta">
    <div><small>FROM</small><b>{supplierName}</b>{address&&<span>{address}</span>}{supplierPhone&&<span>{supplierPhone}</span>}{supplierEmail&&<span>{supplierEmail}</span>}{snap?.vat_number&&<span>VAT registration: {snap.vat_number}</span>}</div>
    <div><small>CUSTOMER</small><b>{doc.customer_name}</b>{snap?.customer_address&&<span style={{whiteSpace:'pre-line'}}>{snap.customer_address}</span>}{doc.phone&&<span>{doc.phone}</span>}<span>{doc.registration}</span><span>{doc.vehicle||'Vehicle details not supplied'}</span></div>
    <div><small>{type==='invoice'?'INVOICE DATE':'QUOTE DATE'}</small><b>{niceDate(snap?.issued_at||doc.created_at)}</b>{snap&&<><small>{snap.tax_mode==='vat_registered'?'TAX POINT / SUPPLY DATE':'SUPPLY DATE'}</small><b>{niceDate(snap.tax_point||snap.supply_date)}</b></>}<small>{type==='invoice'?'DUE DATE':'VALID UNTIL'}</small><b>{niceDate(type==='invoice'?doc.due_date:doc.valid_until)}</b></div>
   </section>

   <section className="financeDocumentWork">
    <div className="financeDocumentWorkHead"><span>WORK / DESCRIPTION</span><span>AMOUNT</span></div>
    {isReview?<><p>Internal review only — approved extras, not an invoice or total job price. Reconcile against existing charges before billing.</p>{(doc.approved_repair_lines||[]).map((line,i)=><div className="financeDocumentLine" key={i}><p>{line.description}</p><strong>{money(line.amount_pence/100)}</strong></div>)}<small>Agreed gross prices, including VAT where applicable. No additional VAT has been calculated.</small></>:snap&&doc.billing_lines?<>{doc.billing_lines.map(line=>{const d=snap.line_details?.find(x=>x.source===line.source);const tax=d?.tax_code==='outside_scope'?'Outside scope of VAT':d?.tax_code==='exempt'?'Exempt':d?.tax_code==='zero'?'Zero-rated (0%)':d?.tax_code==='reduced'?'5%':d?.tax_code==='standard'?'20%':'No VAT charged';return <div className="financeDocumentLine" key={line.source}><div><p>{line.description}</p>{d&&<small>Qty {d.quantity} · Unit net {money(d.unit_net_pence/100)}</small>}{snap.tax_mode==='vat_registered'&&<p><small>{tax} · Net {money(line.net_pence/100)} · VAT {money(line.vat_pence/100)}</small></p>}</div><strong>{money(line.gross_pence/100)}</strong></div>})}{snap.tax_mode==='vat_registered'?<div>{[0,500,2000].map(rate=>{const lines=doc.billing_lines!.filter(l=>l.vat_bps===rate);return lines.length?<p key={rate}>{rate/100}%: Net {money(lines.reduce((n,l)=>n+l.net_pence,0)/100)} · VAT {money(lines.reduce((n,l)=>n+l.vat_pence,0)/100)}</p>:null})}{!!snap.exempt_pence&&<p>Exempt: {money(snap.exempt_pence/100)}</p>}{!!snap.outside_scope_pence&&<p>Outside scope of VAT: {money(snap.outside_scope_pence/100)}</p>}<p>Total before VAT: {money(Number(doc.billing_net_pence||0)/100)}</p><p><b>VAT total (GBP): {money(Number(doc.billing_vat_pence||0)/100)}</b></p></div>:<small>No VAT charged — standard non-VAT invoice.</small>}</>:<div className="financeDocumentLine"><p>{doc.description||'Workshop work'}</p><strong>{money(doc.amount)}</strong></div>}
   </section>

   <section className="financeDocumentTotal"><div><small>{isReview?'APPROVED EXTRAS TOTAL':type==='invoice'?'INVOICE TOTAL':'QUOTED TOTAL'}</small><strong>{money(doc.amount)}</strong></div></section>
   {type==='invoice'&&(doc.recorded_payment_pence!=null||snap)&&<section className="financeDocumentMeta"><div><small>INVOICE TOTAL</small><b>{money(doc.amount)}</b></div><div><small>PAYMENTS RECEIVED</small><b>{money(doc.status==='paid'&&doc.recorded_payment_pence==null?doc.amount:Number(doc.recorded_payment_pence||0)/100)}</b></div><div><small>OUTSTANDING</small><b>{money(balance)}</b></div></section>}

   <footer className="financeDocumentFooter">
    <div><b>{supplierName}</b><span>{garage?.tagline||'Automotive Specialists'}</span></div>
    <div>{supplierPhone&&<span>{supplierPhone}</span>}{address&&<span>{address}</span>}</div>
   </footer>
  </article>
 </main>
}
