export type RepairLine={description:string;amount_pence:number};
export type RepairChoice='approve'|'decline';
export type RepairApproval={id:string;garage_name:string;registration:string;vehicle:string;summary:string;lines:RepairLine[];currency:'GBP';created_at:string;expires_at:string;decisions:RepairChoice[]|null;decided_at:string|null;withdraw_requested:boolean;withdrawn_at:string|null};
export const approvalColumns='id,garage_name,registration,vehicle,summary,lines,currency,created_at,expires_at,decisions,decided_at,withdraw_requested,withdrawn_at';
export function parsePence(v:string){const value=v.trim();if(!/^\d{1,6}(\.\d{1,2})?$/.test(value))throw Error('Enter a price in pounds and pence.');const [p,c='']=value.split('.');const n=Number(p)*100+Number(c.padEnd(2,'0'));if(n>10000000)throw Error('Maximum line price is £100,000.');return n}
export function money(pence:number){return new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(pence/100)}
export function totalPence(lines:RepairLine[],choices?:readonly (RepairChoice|'')[]){return lines.reduce((sum,line,i)=>sum+(!choices||choices[i]==='approve'?line.amount_pence:0),0)}
export function approvalState(a:RepairApproval,now=Date.now()){if(a.withdraw_requested)return 'withdrawn';if(a.decisions)return a.decisions.every(c=>c==='approve')?'approved':a.decisions.every(c=>c==='decline')?'declined':'partially approved';return Date.parse(a.expires_at)<=now?'expired':'awaiting response'}
export function decisionsComplete(lines:RepairLine[],choices:readonly (RepairChoice|'')[]){return lines.length>0&&choices.length===lines.length&&choices.every(c=>c==='approve'||c==='decline')}
