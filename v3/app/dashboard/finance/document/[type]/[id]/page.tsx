'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {getBrowserSupabase} from '../../../../../../lib/supabase-browser';

type Doc={id:string;job_id:string|null;customer_name:string;phone:string|null;registration:string;vehicle:string;description:string;amount:number;status:string;created_at:string;valid_until?:string|null;due_date?:string|null;invoice_number?:number};

function niceDate(v?:string|null){if(!v)return '—';const d=new Date(v.slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?v:d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}
function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function cleanPhone(v:string|null){return (v||'').replace(/[^0-9+]/g,'')}
function whatsappPhone(v:string|null){const p=cleanPhone(v);return p.startsWith('0')?'44'+p.slice(1):p.replace(/^\+/,'')}

export default function FinanceDocument(){
 const params=useParams<{type:string;id:string}>();
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[doc,setDoc]=useState<Doc|null>(null),[error,setError]=useState('');
 const type=params?.type==='invoice'?'invoice':'quote';
 const id=params?.id||'';

 useEffect(()=>{(async()=>{
  if(!supabase){setReady(true);return}
  const{data:{session}}=await supabase.auth.getSession();
  if(!session){setReady(true);return}
  const{data:isStaff}=await supabase.rpc('is_staff');
  if(!isStaff){setReady(true);return}
  setStaff(true);
  const table=type==='invoice'?'invoices':'quotes';
  const{data,error}=await supabase.from(table).select('*').eq('id',id).single();
  if(error)setError(error.message);else setDoc(data as Doc);
  setReady(true);
 })()},[supabase,type,id]);

 if(!ready)return <main className="documentLoading">Loading document…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff access required</h1><p>Quotes and invoices are private business documents.</p><Link className="customerPrimary" href="/dashboard">Staff Dashboard</Link></div></main>;
 if(error||!doc)return <main className="documentLoading"><div><h1>Document not found</h1><p>{error||'This record could not be loaded.'}</p><Link href="/dashboard/finance">Back to Finance</Link></div></main>;

 const label=type==='invoice'?'INVOICE':'QUOTE';
 const number=type==='invoice'&&doc.invoice_number?'INV-'+String(doc.invoice_number).padStart(5,'0'):'QUOTE-'+doc.id.slice(0,8).toUpperCase();
 const tel=cleanPhone(doc.phone),wp=whatsappPhone(doc.phone);
 const message=type==='invoice'
  ? 'Hi '+doc.customer_name+', it\'s Liam from L.A Motors Stroud. Your invoice '+number+' for '+doc.registration+' is '+money(doc.amount)+(doc.due_date?' and is due '+niceDate(doc.due_date):'')+'. You can also see the invoice in My Garage on the L.A Motors website. Thanks, Liam.'
  : 'Hi '+doc.customer_name+', it\'s Liam from L.A Motors Stroud. Your quote '+number+' for '+doc.registration+' is '+money(doc.amount)+(doc.valid_until?' and is valid until '+niceDate(doc.valid_until):'')+'. You can review it in My Garage on the L.A Motors website. Thanks, Liam.';

 return <main className="financeDocumentPage">
  <div className="financeDocumentToolbar">
   <div><Link href="/dashboard/finance">← Finance</Link><span>{label} · {number}</span></div>
   <div>{tel&&<a href={'tel:'+tel}>Call</a>}{wp&&<a target="_blank" rel="noreferrer" href={'https://wa.me/'+wp+'?text='+encodeURIComponent(message)}>WhatsApp</a>}{doc.phone&&<a href={'sms:'+doc.phone+'?body='+encodeURIComponent(message)}>Text</a>}<button onClick={()=>window.print()}>Print / Save PDF</button></div>
  </div>

  <article className="financeDocument">
   <header className="financeDocumentHeader">
    <div className="financeDocumentBrand"><div className="financeDocumentLogo">L.A</div><div><strong>L.A MOTORS</strong><span>STROUD LTD</span><small>AUTOMOTIVE SPECIALISTS</small></div></div>
    <div className="financeDocumentTitle"><span>{label}</span><h1>{number}</h1><em className={'documentStatus status-'+doc.status}>{doc.status.replaceAll('_',' ')}</em></div>
   </header>

   <section className="financeDocumentMeta">
    <div><small>FROM</small><b>L.A Motors Stroud Ltd</b><span>Unit 2 Butterrow Hill<br/>Bowbridge, Stroud<br/>GL5 2EE</span><span>07484 770941</span></div>
    <div><small>CUSTOMER</small><b>{doc.customer_name}</b>{doc.phone&&<span>{doc.phone}</span>}<span>{doc.registration}</span><span>{doc.vehicle||'Vehicle details not supplied'}</span></div>
    <div><small>{type==='invoice'?'INVOICE DATE':'QUOTE DATE'}</small><b>{niceDate(doc.created_at)}</b><small>{type==='invoice'?'DUE DATE':'VALID UNTIL'}</small><b>{niceDate(type==='invoice'?doc.due_date:doc.valid_until)}</b></div>
   </section>

   <section className="financeDocumentWork">
    <div className="financeDocumentWorkHead"><span>WORK / DESCRIPTION</span><span>AMOUNT</span></div>
    <div className="financeDocumentLine"><p>{doc.description||'Workshop work'}</p><strong>{money(doc.amount)}</strong></div>
   </section>

   <section className="financeDocumentTotal"><div><small>{type==='invoice'?'AMOUNT DUE':'QUOTED TOTAL'}</small><strong>{money(doc.amount)}</strong></div></section>

   <footer className="financeDocumentFooter">
    <div><b>L.A Motors Stroud Ltd</b><span>Car Keys · Air-Con Re-Gas · Diagnostics · Repairs · Servicing</span></div>
    <div><span>07484 770941</span><span>Unit 2 Butterrow Hill, Bowbridge, Stroud GL5 2EE</span></div>
   </footer>
  </article>
 </main>
}
