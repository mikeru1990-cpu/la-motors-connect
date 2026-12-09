import type {RepairLine,RepairChoice} from './repair-approvals';
export function approvedLines(lines:RepairLine[],decisions:RepairChoice[]|null):RepairLine[]{
 if(!decisions||lines.length!==decisions.length)return [];
 return lines.filter((_,i)=>decisions[i]==='approve');
}
export function grossTotal(lines:RepairLine[]){return lines.reduce((n,l)=>n+l.amount_pence,0)}
export function quoteReviewState(quoteId:string|null,lines:RepairLine[],existingInvoice:boolean){
 if(quoteId)return 'prepared';
 if(!lines.length)return 'no approved work';
 if(existingInvoice)return 'reconciliation required';
 return 'ready to prepare';
}
