export type InvoiceBalance={amount:number|string;status:string;recorded_payment_pence?:number|null;due_date?:string|null};
export function invoiceBalance(i:InvoiceBalance,today:string){
 const gross=Math.round(Number(i.amount)*100);
 const recorded=i.recorded_payment_pence==null?null:Number(i.recorded_payment_pence);
 const received=recorded??(i.status==='paid'?gross:0);
 const outstanding=i.status==='void'?0:Math.max(0,gross-received);
 const status=i.status==='void'?'void':i.status==='paid'?'paid':received>0?'part paid':'unpaid';
 return {gross,received,outstanding,status,legacy:recorded===null&&i.status==='paid',overdue:outstanding>0&&!!i.due_date&&i.due_date<today};
}
export function paymentAmount(value:string,remaining:number){
 const v=value.trim();if(!/^\d{1,8}(\.\d{1,2})?$/.test(v))throw Error('Enter a valid amount in pounds and pence.');
 const [p,c='']=v.split('.');const n=Number(p)*100+Number(c.padEnd(2,'0'));
 if(n<=0||n>remaining)throw Error('Payment must be positive and no greater than the outstanding balance.');
 return n;
}
export function paymentDateKey(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
