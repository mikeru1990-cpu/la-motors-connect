'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {resolveWorkspace,type Workspace} from '../../../lib/garage-os';
import {cashEvents,outstandingTotal,type ReportPayment} from '../../../lib/business-reporting';
import {invoiceBalance,paymentDateKey} from '../../../lib/invoice-payments';

type Job={id:string;job_type:string;status:string;scheduled_date:string|null;estimated_total:number|null;final_total:number|null;created_at:string};
type Invoice={id:string;recorded_payment_pence?:number|null;amount:number;status:string;paid_at:string|null;due_date:string|null;created_at:string};
type Quote={id:string;repair_approval_id?:string|null;amount:number;status:string;created_at:string};
type Booking={id:string;service:string;notes:string;status:string;created_at:string};
type Stock={id:string;status:string;price:number|null;updated_at:string;created_at:string};
type CostItem={id:string;job_id:string;quantity:number;unit_cost:number;unit_price:number};

function money(v:number){return '£'+Number(v||0).toLocaleString('en-GB',{minimumFractionDigits:0,maximumFractionDigits:0})}
function isSales(b:Booking){return b.service==='Vehicle Viewing'||b.service==='Vehicle Sourcing'||b.service==='Part Exchange Valuation'||/part exchange|part-exchange|px\b/i.test(b.notes||'')}
function startDate(days:number){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-days+1);return d}
function inPeriod(v:string|null|undefined,start:Date){if(!v)return false;const d=new Date(v);return !Number.isNaN(d.getTime())&&d>=start}
function monthKey(d:Date){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function monthLabel(key:string){const d=new Date(key+'-01T12:00:00');return d.toLocaleDateString('en-GB',{month:'short'})}

export default function Performance(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[scope,setScope]=useState<Workspace|null>(null),[payments,setPayments]=useState<ReportPayment[]>([]),[cashReady,setCashReady]=useState(false);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[jobs,setJobs]=useState<Job[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[quotes,setQuotes]=useState<Quote[]>([]),[bookings,setBookings]=useState<Booking[]>([]),[stock,setStock]=useState<Stock[]>([]),[costItems,setCostItems]=useState<CostItem[]>([]),[costingAvailable,setCostingAvailable]=useState(false),[days,setDays]=useState(30),[message,setMessage]=useState('');

 useEffect(()=>{(async()=>{try{if(!supabase)return;const result=await resolveWorkspace(supabase,'performance');if(!result.scope){setMessage(result.error?.message||'Reporting access required');return}setScope(result.scope);setStaff(true);await load(result.scope)}catch{setMessage('Unable to load performance.')}finally{setReady(true)}})()},[supabase]);
 async function load(target=scope){
  if(!supabase||!target)return;setMessage('');setCashReady(false);setPayments([]);
  let jq=supabase.from('job_cards').select('id,job_type,status,scheduled_date,estimated_total,final_total,created_at').order('created_at',{ascending:false}).limit(1000),iq=supabase.from('invoices').select('*').order('created_at',{ascending:false}).limit(1000),qq=supabase.from('quotes').select('*').order('created_at',{ascending:false}).limit(1000),bq=supabase.from('bookings').select('id,service,notes,status,created_at').order('created_at',{ascending:false}).limit(1000),sq=supabase.from('stock_vehicles').select('id,status,price,updated_at,created_at').order('updated_at',{ascending:false}).limit(500),cq=supabase.from('job_cost_items').select('id,job_id,quantity,unit_cost,unit_price').limit(1000);
  if(target.id){jq=jq.eq('garage_id',target.id);iq=iq.eq('garage_id',target.id);qq=qq.eq('garage_id',target.id);bq=bq.eq('garage_id',target.id);sq=sq.eq('garage_id',target.id);cq=cq.eq('garage_id',target.id)}
  const [j,i,q,b,s,costs]=await Promise.all([jq,iq,qq,bq,sq,cq]);const err=j.error||i.error||q.error||b.error||s.error;
  if(err){setJobs([]);setInvoices([]);setQuotes([]);setBookings([]);setStock([]);setCostItems([]);setCostingAvailable(false);setMessage(err.message||'Could not load performance data.');return}
  const invoiceList=(i.data||[]) as Invoice[];
  setJobs((j.data||[]) as Job[]);setInvoices(invoiceList);setQuotes((q.data||[]) as Quote[]);setBookings((b.data||[]) as Booking[]);setStock((s.data||[]) as Stock[]);
  const warnings:string[]=[];
  if([j,i,q,b,costs].some(x=>(x.data?.length||0)>=1000)||(s.data?.length||0)>=500)warnings.push('Loaded record limits reached; totals may be incomplete.');
  if(!costs.error){setCostItems((costs.data||[]) as CostItem[]);setCostingAvailable(true)}else{setCostItems([]);setCostingAvailable(false);warnings.push('Job costing unavailable.')}
  if(target.id&&invoiceList.some(x=>Object.prototype.hasOwnProperty.call(x,'recorded_payment_pence'))){
   const rows:ReportPayment[]=[];let ok=true;for(let offset=0;;offset+=500){const p=await supabase.from('invoice_payments').select('invoice_id,amount_pence,received_on').eq('garage_id',target.id).order('id').range(offset,offset+499);if(p.error){warnings.push('Payment history unavailable; cash received figures hidden.');ok=false;break}rows.push(...(p.data||[]) as ReportPayment[]);if((p.data?.length||0)<500)break;if(offset>=9500){warnings.push('Payment history limit reached; cash received figures hidden.');ok=false;break}}if(ok){setPayments(rows);setCashReady(true)}
  }else if(target.mode==='legacy'||invoiceList.every(x=>x.recorded_payment_pence==null)){setCashReady(true);warnings.push('No payment ledger detected; cash figures use dated legacy paid invoices only.')}
  setMessage(warnings.join(' '));
 }

 const start=startDate(days);
 const paidPeriod=invoices.filter(i=>i.status==='paid'&&inPeriod(i.paid_at||i.created_at,start));
 const events=cashEvents(invoices,payments);const revenue=events.filter(e=>inPeriod(e.date+'T12:00:00',start)).reduce((n,e)=>n+e.pence,0)/100;
 const unpaid=invoices.filter(i=>i.status==='unpaid');
 const outstanding=outstandingTotal(invoices,paymentDateKey())/100;
 const completed=jobs.filter(j=>j.status==='completed'&&inPeriod(j.scheduled_date||j.created_at,start));
 const avgInvoice=paidPeriod.length?paidPeriod.reduce((n,i)=>n+Number(i.amount||0),0)/paidPeriod.length:0;
 const periodQuotes=quotes.filter(q=>!q.repair_approval_id&&inPeriod(q.created_at,start));
 const decidedQuotes=periodQuotes.filter(q=>['accepted','declined','expired'].includes(q.status));
 const quoteConversion=decidedQuotes.length?Math.round(decidedQuotes.filter(q=>q.status==='accepted').length/decidedQuotes.length*100):0;
 const workshopBookings=bookings.filter(b=>!isSales(b)&&inPeriod(b.created_at,start));
 const convertedBookings=workshopBookings.filter(b=>['confirmed','in_progress','waiting_parts','ready','completed'].includes(b.status));
 const bookingConversion=workshopBookings.length?Math.round(convertedBookings.length/workshopBookings.length*100):0;
 const salesLeads=bookings.filter(b=>isSales(b)&&inPeriod(b.created_at,start));
 const salesClosed=salesLeads.filter(b=>b.status==='completed').length;
 const salesConversion=salesLeads.length?Math.round(salesClosed/salesLeads.length*100):0;
 const currentOpenJobs=jobs.filter(j=>!['completed','cancelled'].includes(j.status));
 const currentSales=bookings.filter(b=>isSales(b)&&!['completed','cancelled'].includes(b.status));
 const completedIds=new Set(completed.map(j=>j.id));
 const periodCosts=costItems.filter(i=>completedIds.has(i.job_id));
 const costedJobIds=new Set(periodCosts.map(i=>i.job_id));
 const internalCost=periodCosts.reduce((n,i)=>n+Number(i.quantity)*Number(i.unit_cost),0);
 const costedSell=completed.filter(j=>costedJobIds.has(j.id)).reduce((n,j)=>{const lineSell=costItems.filter(i=>i.job_id===j.id).reduce((a,i)=>a+Number(i.quantity)*Number(i.unit_price),0);return n+Number(j.final_total??lineSell??0)},0);
 const recordedGross=costedSell-internalCost;
 const grossPct=costedSell>0?Math.round(recordedGross/costedSell*100):0;

 const jobTypes=Array.from(new Set(completed.map(j=>j.job_type))).map(type=>({type,count:completed.filter(j=>j.job_type===type).length,value:completed.filter(j=>j.job_type===type).reduce((n,j)=>n+Number(j.final_total||j.estimated_total||0),0)})).sort((a,b)=>b.count-a.count);
 const maxJobs=Math.max(1,...jobTypes.map(x=>x.count));

 const months=Array.from({length:6},(_,idx)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(5-idx));return monthKey(d)});
 const monthly=months.map(key=>({key,total:events.filter(e=>e.date.slice(0,7)===key).reduce((n,e)=>n+e.pence,0)/100}));
 const maxMonth=Math.max(1,...monthly.map(x=>x.total));

 const quoteValueOpen=quotes.filter(q=>!q.repair_approval_id&&['draft','sent'].includes(q.status)).reduce((n,q)=>n+Number(q.amount||0),0);
 const stockAvailable=stock.filter(s=>s.status==='available').length,stockReserved=stock.filter(s=>s.status==='reserved').length,stockSold=stock.filter(s=>s.status==='sold').length;

 if(!ready)return <main className="dashLoading">Loading performance…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Business performance is private.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;

 return <main className="performancePage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Owner Reporting</span><h1>Business Performance</h1><p>Live workshop, finance and vehicle-sales figures from the records in {scope?.garage?.name||'L.A Motors'}.</p></div><div><Link href="/dashboard/finance">Finance</Link><Link href="/dashboard/sales">Sales</Link><button onClick={()=>load()}>↻ Refresh</button></div></header>
  <div className="performanceShell">
   {message&&<div className="workshopNotice">{message}</div>}
   <section className="performanceRange"><div><button className={days===30?'active':''} onClick={()=>setDays(30)}>30 Days</button><button className={days===90?'active':''} onClick={()=>setDays(90)}>90 Days</button><button className={days===365?'active':''} onClick={()=>setDays(365)}>12 Months</button></div><span>Period starts {start.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</span></section>

   <section className="performanceHero">
    <article><small>CASH RECEIVED</small><b>{cashReady?money(revenue):'Unavailable'}</b><span>Recorded receipts and dated legacy payments</span></article>
    <article className={outstanding>0?'warn':''}><small>OUTSTANDING</small><b>{money(outstanding)}</b><span>{unpaid.length} unpaid invoice{unpaid.length===1?'':'s'}</span></article>
    <article><small>COMPLETED JOBS</small><b>{completed.length}</b><span>scheduled within period</span></article>
    <article><small>AVERAGE PAID INVOICE</small><b>{money(avgInvoice)}</b><span>based on paid invoices</span></article>
   </section>

   <section className="performanceGrid">
    <article className="performancePanel performanceRevenue"><div className="performancePanelHead"><div><span className="premiumEyebrow">Cash In</span><h2>Cash received trend</h2></div><strong>{cashReady?money(monthly.reduce((n,m)=>n+m.total,0)):'Unavailable'}</strong></div><div className="performanceBars">{cashReady?monthly.map(m=><div key={m.key}><div className="performanceBarTrack"><i style={{height:Math.max(3,Math.round(m.total/maxMonth*100))+'%'}}/></div><b>{money(m.total)}</b><span>{monthLabel(m.key)}</span></div>):<p>Payment history unavailable.</p>}</div></article>

    <article className="performancePanel"><div className="performancePanelHead"><div><span className="premiumEyebrow">Conversion</span><h2>Turning enquiries into work</h2></div></div><div className="conversionList"><div><span>Workshop requests confirmed or beyond</span><b>{bookingConversion}%</b><small>{convertedBookings.length} of {workshopBookings.length}</small></div><div><span>Decided quotes accepted</span><b>{quoteConversion}%</b><small>{decidedQuotes.filter(q=>q.status==='accepted').length} of {decidedQuotes.length}</small></div><div><span>Vehicle sales leads closed as sold</span><b>{salesConversion}%</b><small>{salesClosed} of {salesLeads.length}</small></div></div></article>

    <article className="performancePanel"><div className="performancePanelHead"><div><span className="premiumEyebrow">Workshop Mix</span><h2>Completed jobs by type</h2></div></div>{jobTypes.length===0?<div className="performanceEmpty">No completed jobs recorded in this period.</div>:<div className="jobMix">{jobTypes.slice(0,8).map(x=><div key={x.type}><div><b>{x.type}</b><span>{x.count} job{x.count===1?'':'s'} · {money(x.value)} recorded</span></div><div className="jobMixTrack"><i style={{width:Math.round(x.count/maxJobs*100)+'%'}}/></div></div>)}</div>}</article>

    <article className="performancePanel"><div className="performancePanelHead"><div><span className="premiumEyebrow">Current Position</span><h2>What needs attention now</h2></div></div><div className="performanceNow"><Link href="/dashboard/jobs"><b>{currentOpenJobs.length}</b><span>Open workshop jobs</span></Link><Link href="/dashboard/finance"><b>{money(quoteValueOpen)}</b><span>Draft / sent quote value</span></Link><Link href="/dashboard/sales"><b>{currentSales.length}</b><span>Open vehicle sales leads</span></Link><Link href="/dashboard/stock"><b>{stockAvailable}</b><span>Cars available · {stockReserved} reserved · {stockSold} sold</span></Link></div></article>
    <article className="performancePanel"><div className="performancePanelHead"><div><span className="premiumEyebrow">Job Costing</span><h2>Recorded gross margin</h2></div><Link href="/dashboard/costing">Open Costing →</Link></div>{costingAvailable?<div className="performanceMargin"><div><small>COSTED JOBS</small><b>{costedJobIds.size}</b></div><div><small>RECORDED SELL</small><b>{money(costedSell)}</b></div><div><small>INTERNAL COST</small><b>{money(internalCost)}</b></div><div className={recordedGross<0?'danger':'good'}><small>GROSS MARGIN</small><b>{money(recordedGross)}</b><span>{grossPct}% before overheads/tax</span></div></div>:<div className="performanceCostingOff"><b>Job costing not activated yet.</b><span>Run the staff-only costing SQL to add parts, labour and margin reporting.</span><Link href="/dashboard/costing">Open Job Costing</Link></div>}</article>
   </section>

   <section className="performanceNote"><b>How these figures are calculated</b><p>Cash received uses dated payment events plus dated legacy paid invoices without ledger entries. Outstanding uses the remaining balance, including partial payments. Job counts use completed job cards scheduled inside the selected period. Sales figures use the sales-lead stages already in the app. Revenue and conversion use recorded app data. Recorded margin is an estimate from job selling values and entered costs; VAT and overheads are not fully reconciled. No actual vehicle sale-price profit is assumed.</p></section>
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/performance"><b>▥</b><span>Performance</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/sales"><b>◇</b><span>Sales</span></Link><Link href="/dashboard/finance"><b>£</b><span>Money</span></Link></nav>
 </main>
}
