export type StockLine={id:string;name:string;supplier:string|null;part_number:string|null;supplier_part_number:string|null;quantity:number|string;reorder_level:number|string;unit_cost:number|string};
export function supplierLabel(p:StockLine){return (p.supplier||'').trim()}
export function lowStock(p:StockLine){return Number(p.quantity)<=Number(p.reorder_level)}
export function recommendedOrder(p:StockLine){return lowStock(p)?Math.max(1,Math.ceil(Number(p.reorder_level)-Number(p.quantity)+1)):0}
export function orderQuantity(v:string){const s=v.trim();if(!/^\d{1,8}(\.\d{1,2})?$/.test(s))throw Error('Enter a positive quantity with at most two decimal places.');const n=Number(s);if(n<=0||n>99999999.99)throw Error('Invalid order quantity.');return n}
export function orderText(garage:{name:string;address:string;phone:string},supplier:string,reference:string,lines:{name:string;reference:string;quantity:number|string}[]){
 return [garage.name,'Purchase order '+reference,'Supplier: '+supplier,'','Please supply:',...lines.map(l=>'- '+l.quantity+' × '+l.name+(l.reference?' ('+l.reference+')':'')),'',garage.name,garage.address,garage.phone].filter(x=>x!==undefined).join('\n')
}

export type ReceivedLine={order_id:string;part_id:string;quantity:number|string};
export function receivedQuantity(receipts:ReceivedLine[],orderId:string,partId:string){return receipts.filter(r=>r.order_id===orderId&&r.part_id===partId).reduce((n,r)=>n+Math.round(Number(r.quantity)*100),0)/100}
export function remainingQuantity(ordered:number|string,received:number|string){return Math.max(0,Math.round(Number(ordered)*100)-Math.round(Number(received)*100))/100}
export function receiptStatus(status:string,lines:{part_id:string;quantity:number|string}[],receipts:ReceivedLine[],id:string){
 if(status!=='ordered')return status;
 const quantities=lines.map(l=>({received:receivedQuantity(receipts,id,l.part_id),ordered:Number(l.quantity)}));
 if(quantities.some(l=>l.received>l.ordered))return 'reconciliation required';
 if(quantities.length&&quantities.every(l=>remainingQuantity(l.ordered,l.received)===0))return 'received';
 return quantities.some(l=>l.received>0)?'part received':'ordered';
}
