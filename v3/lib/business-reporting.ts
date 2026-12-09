import {invoiceBalance} from './invoice-payments';
export type ReportInvoice={id:string;amount:number;status:string;paid_at:string|null;recorded_payment_pence?:number|null;due_date?:string|null};
export type ReportPayment={invoice_id:string;amount_pence:number|string;received_on:string};
export function cashEvents(invoices:ReportInvoice[],payments:ReportPayment[]){
 const active=new Map(invoices.filter(i=>i.status!=='void').map(i=>[i.id,i]));
 return [...payments.filter(p=>active.has(p.invoice_id)).map(p=>({date:p.received_on,pence:Number(p.amount_pence),legacy:false})),...invoices.filter(i=>i.status==='paid'&&i.recorded_payment_pence==null&&i.paid_at).map(i=>({date:i.paid_at!.slice(0,10),pence:Math.round(Number(i.amount)*100),legacy:true}))];
}
export function outstandingTotal(invoices:ReportInvoice[],today:string){return invoices.reduce((n,i)=>n+invoiceBalance(i,today).outstanding,0)}
export function registrationKey(reg:string){return reg.toUpperCase().replace(/[^A-Z0-9]/g,'')}
export function latestServiceJobs<T extends {registration:string;job_type:string;status:string;scheduled_date:string|null;created_at:string}>(jobs:T[]){
 const map=new Map<string,T>();for(const j of jobs){if(j.status!=='completed'||!/servic(?:e|ing)/i.test(j.job_type))continue;const k=registrationKey(j.registration),old=map.get(k);if(!old||(j.scheduled_date||j.created_at)>(old.scheduled_date||old.created_at))map.set(k,j)}return [...map.values()];
}
