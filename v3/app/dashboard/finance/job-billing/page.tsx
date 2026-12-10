'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../../lib/supabase-browser';
import {getStaffGarages,oneGarage,roleCan} from '../../../../lib/garage-os';
import {billingPreview,quoteReviewIssues,taxRates,linePence,type CostLine,type Extra,type BillingChoice,type ExtraChoice} from '../../../../lib/job-billing';
import {money} from '../../../../lib/repair-approvals';
import {paymentDateKey} from '../../../../lib/invoice-payments';

type Job={id:string;registration:string;vehicle:string;customer_name:string;job_type:string;status:string;final_total:number|null};
type Invoice={id:string;invoice_number:number;amount:number;status:string};
type Quote={id:string;amount:number;status:string;repair_approval_id?:string|null};
type Scope={id:string;name:string};
const fields='id,registration,vehicle,customer_name,job_type,status,final_total';
function VatSelect({value,onChange}:{value:number;onChange:(v:number)=>void}){
 return <select aria-label="VAT treatment" value={value} onChange={e=>onChange(Number(e.target.value))}><option value={-1}>Choose VAT treatment</option>{taxRates.map(r=><option value={r.value} key={r.value}>{r.label}</option>)}</select>
}

export default function JobBillingReview(){
 const db=useMemo(()=>getBrowserSupabase(),[]);
 const [scope,setScope]=useState<Scope|null>(null),[ready,setReady]=useState(false),[jobs,setJobs]=useState<Job[]>([]),[jobId,setJobId]=useState(''),[search,setSearch]=useState('');
 const [costs,setCosts]=useState<CostLine[]>([]),[extras,setExtras]=useState<Extra[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[quotes,setQuotes]=useState<Quote[]>([]);
 const [invoiceEnabled,setInvoiceEnabled]=useState(false),[billingAddress,setBillingAddress]=useState(''),[supplyDate,setSupplyDate]=useState(''),[issuing,setIssuing]=useState(false),[issuedId,setIssuedId]=useState('');
 const [choices,setChoices]=useState<BillingChoice[]>([]),[extraChoices,setExtraChoices]=useState<ExtraChoice[]>([]),[state,setState]=useState<'idle'|'loading'|'ready'|'error'|'unavailable'>('idle'),[error,setError]=useState(''),[revision,setRevision]=useState(0),[reviewed,setReviewed]=useState(false);
 useEffect(()=>{let ignore=false;async function init(){try{
  if(!db)return;const {data:{user}}=await db.auth.getUser();if(!user)return;
  const base=await getStaffGarages(db);if(base.error)return;
  const active=await db.rpc('active_garage_id');if(active.error)return;
  const member=base.memberships.find(m=>m.active&&m.garage_id===active.data);const g=oneGarage(member?.garages);
  if(!member||!g||!roleCan(member.role,'finance')||!roleCan(member.role,'workshop')||g.currency!=='GBP'||!['active','trial'].includes(g.status))return;
  const result=await db.from('job_cards').select(fields).eq('garage_id',g.id).neq('status','cancelled').order('created_at',{ascending:false}).limit(300);
  if(ignore)return;if(result.error)throw Error(result.error.message);
  const rows=(result.data||[]) as Job[];const requested=new URLSearchParams(window.location.search).get('job');
  if(requested&&!rows.some(j=>j.id===requested)){const extra=await db.from('job_cards').select(fields).eq('garage_id',g.id).eq('id',requested).neq('status','cancelled').maybeSingle();if(ignore)return;if(!extra.error&&extra.data)rows.unshift(extra.data as Job)}
  const config=await db.from('garage_invoice_configuration').select('mode').eq('garage_id',g.id).maybeSingle();if(ignore)return;setInvoiceEnabled(!config.error&&config.data?.mode==='non_vat'&&g.status==='active');setScope({id:g.id,name:g.name});setJobs(rows);setJobId(requested?(rows.some(j=>j.id===requested)?requested:''):rows[0]?.id||'');if(requested&&!rows.some(j=>j.id===requested))setError('Requested job unavailable in this garage. Select another job explicitly.');
 }catch(e){if(!ignore)setError(e instanceof Error?e.message:'Could not verify finance access.')}finally{if(!ignore)setReady(true)}}void init();return()=>{ignore=true}},[db]);
 useEffect(()=>{setIssuedId('');setBillingAddress('');setSupplyDate('');setChoices([]);setExtraChoices([]);setReviewed(false);setCosts([]);setExtras([]);setInvoices([]);setQuotes([]);if(!db||!scope||!jobId)return;
  let ignore=false;setState('loading');setError('');
  async function load(){if(!db||!scope)return;try{
   const [c,a,i,q]=await Promise.all([
    db.from('job_cost_items').select('id,kind,description,quantity,unit_cost,unit_price').eq('garage_id',scope.id).eq('job_id',jobId).order('id').limit(1000),
    db.from('repair_approval_requests').select('id,lines,decisions,withdraw_requested').eq('garage_id',scope.id).eq('job_id',jobId).order('id').limit(1000),
    db.from('invoices').select('id,invoice_number,amount,status').eq('garage_id',scope.id).eq('job_id',jobId).neq('status','void').limit(1000),
    db.from('quotes').select('id,amount,status,repair_approval_id').eq('garage_id',scope.id).eq('job_id',jobId).limit(1000)
   ]);
   if(ignore)return;const failure=[c,a,i,q].find(r=>r.error)?.error;if(failure){if(['42P01','42703','PGRST204','PGRST205'].includes(failure.code)){setState('unavailable');return}throw Error(failure.message)}
   if([c,a,i,q].some(r=>(r.data?.length||0)>=1000))throw Error('Job data exceeds the review limit; reconcile manually.');
   setCosts((c.data||[]) as CostLine[]);setExtras((a.data||[]) as Extra[]);setInvoices((i.data||[]) as Invoice[]);setQuotes((q.data||[]) as Quote[]);setState('ready');
  }catch(e){if(!ignore){setError(e instanceof Error?e.message:'Unable to load job billing.');setState('error')}}}void load();return()=>{ignore=true}
 },[db,scope,jobId,revision]);
 function classify(id:string,mode:string){setChoices(old=>[...old.filter(c=>c.id!==id),...(mode?[{id,mode:mode as BillingChoice['mode'],vat_bps:old.find(c=>c.id===id)?.vat_bps??-1}]:[])]);setReviewed(false)}
 function setCostRate(id:string,vat_bps:number){setChoices(old=>old.map(c=>c.id===id?{...c,vat_bps}:c));setReviewed(false)}
 function setExtraRate(id:string,index:number,vat_bps:number){setExtraChoices(old=>[...old.filter(c=>c.id!==id||c.index!==index),{id,index,vat_bps}]);setReviewed(false)}
 const result=useMemo(()=>{try{return {data:billingPreview(costs,extras,choices,extraChoices),error:''}}catch(e){return {data:null,error:e instanceof Error?e.message:'Invalid billing values'}}},[costs,extras,choices,extraChoices]);
 const job=jobs.find(j=>j.id===jobId),p=result.data;
 const issueReady=invoiceEnabled&&!!p&&state==='ready'&&!p.errors.length&&!quoteReviewIssues(quotes,p.lines).length&&!invoices.length&&!!job&&['ready','completed'].includes(job.status)&&reviewed&&p.lines.every(l=>l.vat_bps===0&&l.vat_pence===0)&&billingAddress.trim().length>=5&&billingAddress.trim().length<=500&&!!supplyDate&&supplyDate<=paymentDateKey();
 async function issue(){if(!db||!scope||!job||!p||!issueReady||issuing||issuedId)return;if(!window.confirm('Issue one invoice for '+money(p.gross)+'? Issued charges cannot be edited.'))return;setIssuing(true);setError('');try{const r=await db.rpc('issue_confirmed_job_invoice',{expected_garage:scope.id,target_job:job.id,cost_choices:choices,extra_choices:extraChoices,reviewed_lines:p.lines,customer_address:billingAddress.trim(),supply_date:supplyDate});if(r.error||!r.data)throw Error(r.error?.message||'Invoice confirmation unavailable. Retry the same reviewed details.');setIssuedId(String(r.data))}catch(e){setError(e instanceof Error?e.message:'Could not confirm invoice.')}finally{setIssuing(false)}}
 if(!ready)return <main className="shell section"><p>Checking billing access…</p></main>;
 if(!scope)return <main className="shell section"><div className="panel"><h1>Billing access required</h1><p>{error||'A GBP commercial garage with workshop and finance permissions is required.'}</p><Link href="/dashboard/finance">Finance</Link></div></main>;
 const blockers=[...(p?.errors||[]),...(p?quoteReviewIssues(quotes,p.lines):[]),...(invoices.length?['An active invoice already exists; reconcile it instead of creating another.']:[]),...(!job||!['ready','completed'].includes(job.status)?['Job is not ready or completed.']:[]),...(!reviewed?['Confirm that every cost line and approved extra has been reconciled.']:[])];
 return <main className="shell section billingReview"><header className="dashboardTop"><div><span className="eyebrow">{scope.name} · Billing</span><h1 className="sectionTitle">Job billing review</h1><p className="muted">Reconcile original work, additional authorisations and recorded costs before invoicing.</p></div><div className="actions"><Link className="btn ghost" href="/dashboard/finance">Finance</Link><Link className="btn ghost" href="/dashboard/costing">Job costing</Link></div></header>
 <section className="panel billingPicker"><label>Find recent jobs<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Registration or customer"/></label><label>Job<select disabled={issuing} value={jobId} onChange={e=>{if(!reviewed&&choices.length&&!window.confirm('Discard this unsaved review?'))return;setJobId(e.target.value)}}><option disabled value="">Select job</option>{jobs.filter(j=>j.id===jobId||[j.registration,j.customer_name,j.vehicle,j.job_type].join(' ').toLowerCase().includes(search.toLowerCase())).map(j=><option key={j.id} value={j.id}>{j.registration} · {j.job_type} · {j.customer_name}</option>)}</select></label><button disabled={issuing} className="btn ghost" onClick={()=>{if(!choices.length||window.confirm('Reload source records and reset classifications?'))setRevision(v=>v+1)}}>Refresh records</button></section>
 {error&&<p role="alert" className="formError">{error}</p>}
 {state==='loading'?<p>Loading job records…</p>:state==='unavailable'?<div className="panel">The commercial costing and approvals database must be activated before billing review. Existing invoices remain unchanged.</div>:state==='ready'&&job&&<>
 <section className="panel"><h2>{job.registration} · {job.vehicle}</h2><p>{job.customer_name} · {job.status.replaceAll('_',' ')}</p><p>Existing job final total: {job.final_total==null?'Not set':money(Math.round(Number(job.final_total)*100))}. It is a comparison only and is not added to the calculation.</p>
 {invoices.map(i=><p key={i.id}><b>Existing invoice:</b> <Link href={'/dashboard/finance/document/invoice/'+i.id}>INV-{String(i.invoice_number).padStart(5,'0')}</Link> · {money(Math.round(Number(i.amount)*100))} · {i.status}</p>)}
 {quotes.map(q=><p key={q.id}><b>{q.repair_approval_id?'Approved extras draft':'Existing quotation'}:</b> <Link href={'/dashboard/finance/document/quote/'+q.id}>{money(Math.round(Number(q.amount)*100))}</Link> · {q.status}. Accepted original quote must match the original billable gross total. Approval snapshots are not added again.</p>)}</section>
 <section className="panel"><h2>1. Classify recorded cost lines</h2><p>Mark original billable work as original, using the stored unit selling price as net of VAT. Mark costs already represented by an approved extra, or non-billable costs, as cost only. Confirm that the same work is not counted twice. If recorded prices already include VAT, correct the source or do not use this review.</p>
 {!costs.length&&<p>No recorded job costs. Profitability may be incomplete.</p>}
 {costs.map(c=>{const choice=choices.find(x=>x.id===c.id);return <article className="billingLine" key={c.id}><div><b>{c.description}</b><small>{c.kind} · Quantity {c.quantity} · Cost {money(linePence(c.quantity,c.unit_cost))} · Recorded sell {money(linePence(c.quantity,c.unit_price))}</small></div><label>Classification<select value={choice?.mode||''} onChange={e=>classify(c.id,e.target.value)}><option value="">Choose classification</option><option value="original">Original billable work</option><option value="cost_only">Cost only / already included</option></select></label>{choice?.mode==='original'&&<label>VAT<VatSelect value={choice.vat_bps} onChange={v=>setCostRate(c.id,v)}/></label>}</article>})}</section>
 <section className="panel"><h2>2. Reconcile customer-authorised extras</h2><p>Approved gross prices are preserved; declined and withdrawn work is excluded. VAT is split from the approved gross amount, never added again. Choose the appropriate tax treatment with your accountant or finance adviser.</p>
 {!extras.length&&<p>No repair approval requests for this job.</p>}{extras.map(a=><div className="billingExtra" key={a.id}>{a.withdraw_requested?<p>Withdrawn request — excluded.</p>:!a.decisions?<p>Unresolved request — billing review blocked.</p>:a.lines.map((l,i)=><article key={i} className="billingLine"><div><b>{l.description}</b><small>{a.decisions?.[i]==='approve'?'Approved':'Declined — excluded'} · {money(l.amount_pence)}</small></div>{a.decisions?.[i]==='approve'&&<label>VAT included<VatSelect value={extraChoices.find(c=>c.id===a.id&&c.index===i)?.vat_bps??-1} onChange={v=>setExtraRate(a.id,i,v)}/></label>}</article>)}</div>)}</section>
 <section className="panel"><h2>3. Billing and profitability preview</h2>{result.error&&<p className="formError">{result.error}</p>}{p&&<><div className="billingTotals">{[{l:'Net revenue',v:p.net},{l:'VAT',v:p.vat},{l:'Gross customer total',v:p.gross},{l:'Recorded internal cost',v:p.cost},{l:'Estimated contribution',v:p.contribution}].map(t=><article key={t.l}><small>{t.l}</small><b>{money(t.v)}</b></article>)}</div>
 <p>{p.margin==null?'No contribution margin available':'Estimated contribution margin: '+p.margin.toFixed(1)+'%'}. Before overheads, unrecorded costs and other taxes; internal cost entries must be on a consistent net basis.</p>
 <div className="billingTable"><table><thead><tr><th>Billable item</th><th>Net</th><th>VAT</th><th>Gross</th></tr></thead><tbody>{p.lines.map(l=><tr key={l.source}><td>{l.description}</td><td>{money(l.net_pence)}</td><td>{money(l.vat_pence)}</td><td>{money(l.gross_pence)}</td></tr>)}</tbody></table></div>
 <h3>Recorded costs by category</h3>{p.breakdown.map(b=><p key={b.kind}>{b.kind}: cost {money(b.cost)} · original net revenue {money(b.originalRevenue)}</p>)}<small>Additional repair revenue is not allocated to individual cost categories.</small></>}
 <label className="billingConfirm"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> I have checked original work, existing quotations, cost classifications, approved extras and VAT treatment.</label>
 {blockers.length>0?<div className="billingBlockers"><b>Review outstanding</b><ul>{blockers.map((b,i)=><li key={i}>{b}</li>)}</ul></div>:<p className="formNotice">Review calculation complete.</p>}
 {issuedId?<div className="formNotice"><b>Invoice issued.</b> <Link href={'/dashboard/finance/document/invoice/'+issuedId}>Open invoice</Link> · <Link href={'/dashboard/finance/payments?invoice='+issuedId}>Record payment</Link></div>:invoiceEnabled?<fieldset disabled={issuing}><h3>4. Issue standard non-VAT invoice</h3><p>This garage has a confirmed non-VAT configuration. All billable lines must have no VAT charged. Enter the actual supply date and customer billing address.</p><label>Customer billing address<textarea maxLength={500} value={billingAddress} onChange={e=>setBillingAddress(e.target.value)}/></label><label>Supply date<input type="date" max={paymentDateKey()} value={supplyDate} onChange={e=>setSupplyDate(e.target.value)}/></label><button type="button" className="btn" disabled={!issueReady||issuing} onClick={issue}>{issuing?'Issuing…':'Issue invoice'}</button><p>No payment is collected by issuing an invoice. Record received money in the payment ledger.</p></fieldset>:<p><b>Review only:</b> invoice issuance is disabled until the garage's tax status and invoice configuration are verified. VAT-registered invoicing is not enabled.</p>}</section></>}
 </main>
}
