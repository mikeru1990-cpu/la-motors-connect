export type CostLine={id:string;kind:'part'|'labour'|'other';description:string;quantity:number|string;unit_cost:number|string;unit_price:number|string};
export type BillLine={source:string;description:string;net_pence:number;vat_pence:number;gross_pence:number;vat_bps:number};
export type BillingChoice={id:string;mode:'original'|'cost_only';vat_bps:number};
export type ExtraChoice={id:string;index:number;vat_bps:number};
export type Extra={id:string;lines:{description:string;amount_pence:number}[];decisions:('approve'|'decline')[]|null;withdraw_requested:boolean};
export const taxRates=[{value:-3,label:'Exempt — confirmed treatment'},{value:-2,label:'Outside scope — e.g. qualifying MOT fee'},{value:0,label:'0% — zero-rated'},{value:500,label:'5%'},{value:2000,label:'20%'}];
function hundredths(value:number|string){const s=String(value);if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Invalid cost or quantity');const [w,f='']=s.split('.');const n=Number(w)*100+Number(f.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n>9999999999)throw Error('Value too large');return BigInt(n)}
export function linePence(quantity:number|string,price:number|string){const n=(hundredths(quantity)*hundredths(price)+BigInt(50))/BigInt(100);if(n>BigInt(9999999999))throw Error('Line total too large');return Number(n)}
function rate(n:number){if(!taxRates.some(r=>r.value===n))throw Error('Choose a tax treatment');return BigInt(Math.max(n,0))}
export function netLine(source:string,description:string,net:number,vat:number):BillLine{const tax=Number((BigInt(net)*rate(vat)+BigInt(5000))/BigInt(10000));return {source,description,net_pence:net,vat_pence:tax,gross_pence:net+tax,vat_bps:vat}}
export function grossLine(source:string,description:string,gross:number,vat:number):BillLine{const d=BigInt(10000)+rate(vat);const net=Number((BigInt(gross)*BigInt(10000)+d/BigInt(2))/d);return {source,description,net_pence:net,vat_pence:gross-net,gross_pence:gross,vat_bps:vat}}
export function billingPreview(costs:CostLine[],extras:Extra[],choices:BillingChoice[],extraChoices:ExtraChoice[]){
 const errors:string[]=[],lines:BillLine[]=[];
 for(const c of costs){const matches=choices.filter(x=>x.id===c.id);const choice=matches[0];if(matches.length!==1||!choice){errors.push('Classify '+c.description);continue}if(choice.mode==='original'){if(!taxRates.some(r=>r.value===choice.vat_bps)){errors.push('Set VAT for '+c.description);continue}lines.push(netLine('cost:'+c.id,c.description,linePence(c.quantity,c.unit_price),choice.vat_bps))}else if(choice.mode!=='cost_only')errors.push('Classify '+c.description)}
 for(const a of extras){if(a.withdraw_requested)continue;if(!a.decisions){errors.push('Unresolved customer approval');continue}a.lines.forEach((l,i)=>{if(a.decisions?.[i]!=='approve')return;const matches=extraChoices.filter(x=>x.id===a.id&&x.index===i);if(matches.length!==1||!taxRates.some(r=>r.value===matches[0].vat_bps)){errors.push('Set VAT for approved '+l.description);return}lines.push(grossLine('approval:'+a.id+':'+i,l.description,l.amount_pence,matches[0].vat_bps))})}
 const net=lines.reduce((s,l)=>s+l.net_pence,0),vat=lines.reduce((s,l)=>s+l.vat_pence,0),gross=net+vat;
 const cost=costs.reduce((s,c)=>s+linePence(c.quantity,c.unit_cost),0);
 const breakdown=['part','labour','other'].map(kind=>({kind,cost:costs.filter(c=>c.kind===kind).reduce((s,c)=>s+linePence(c.quantity,c.unit_cost),0),originalRevenue:lines.filter(l=>l.source.startsWith('cost:')&&costs.some(c=>c.kind===kind&&'cost:'+c.id===l.source)).reduce((s,l)=>s+l.net_pence,0)}));
 if(!lines.length)errors.push('No billable lines');if(gross<=0||gross>9999999999)errors.push('Invoice total outside supported range');
 return {lines,net,vat,gross,cost,contribution:net-cost,margin:net>0?(net-cost)/net*100:null,breakdown,errors};
}

export type ReviewQuote={amount:number|string;status:string;repair_approval_id?:string|null};
export function quoteReviewIssues(quotes:ReviewQuote[],lines:BillLine[]){
 const original=quotes.filter(q=>!q.repair_approval_id);
 const accepted=original.filter(q=>q.status==='accepted');
 const issues:string[]=[];
 if(original.some(q=>q.status==='sent'))issues.push('Resolve outstanding sent quotations before billing.');
 if(accepted.length>1)issues.push('Multiple accepted original quotations require reconciliation.');
 if(accepted.length===1){
  const agreed=Math.round(Number(accepted[0].amount)*100);
  const originalGross=lines.filter(l=>l.source.startsWith('cost:')).reduce((sum,l)=>sum+l.gross_pence,0);
  if(!Number.isSafeInteger(agreed)||agreed!==originalGross)issues.push('Original billable work does not match the accepted quotation total.');
 }
 return issues;
}

export type InvoiceTaxMode='disabled'|'non_vat'|'vat_registered';
export function allowedTaxRates(mode:InvoiceTaxMode){return mode==='non_vat'?[{value:0,label:'No VAT charged (not VAT registered)'}]:taxRates}
export function taxLabel(rate:number,mode:InvoiceTaxMode){return allowedTaxRates(mode).find(t=>t.value===rate)?.label||'Unconfirmed tax treatment'}
export function billingTaxReady(lines:BillLine[],mode:InvoiceTaxMode){return lines.length>0&&mode!=='disabled'&&lines.every(l=>allowedTaxRates(mode).some(r=>r.value===l.vat_bps)&&(mode!=='non_vat'||l.vat_pence===0))}
