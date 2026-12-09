export type PlannerJob={id:string;booking_id:string|null;customer_name:string;registration:string;vehicle:string;job_type:string;scheduled_date:string|null;status:string;description:string};
export type PlannerBooking={id:string;customer_name:string;phone?:string;registration:string;vehicle:string;service:string;preferred_date:string;status:string;notes:string};
export function dateKey(d:Date){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
export function isWorkshopBooking(b:PlannerBooking){return !['Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation'].includes(b.service)&&!/part exchange|part-exchange|px\b/i.test(b.notes||'')}
export function isOpenJob(j:PlannerJob){return !['completed','cancelled'].includes(j.status)}
export function needsAttention(j:PlannerJob,today:string){return isOpenJob(j)&&!!j.scheduled_date&&j.scheduled_date<today&&j.status!=='ready'}
export function searchJob(j:PlannerJob,q:string){const term=q.trim().toLowerCase();return !term||[j.registration,j.customer_name,j.vehicle,j.job_type,j.description].some(v=>(v||'').toLowerCase().includes(term))}
export function plannerSummary(jobs:PlannerJob[],bookings:PlannerBooking[],today:string,days:string[]){
 const open=jobs.filter(isOpenJob);
 const linked=new Set(jobs.map(j=>j.booking_id).filter(Boolean));
 const requests=bookings.filter(b=>isWorkshopBooking(b)&&!['completed','cancelled'].includes(b.status)&&!linked.has(b.id));
 const week=open.filter(j=>j.scheduled_date&&days.includes(j.scheduled_date));
 return {open,requests,week,overdue:open.filter(j=>needsAttention(j,today)),unscheduled:open.filter(j=>!j.scheduled_date),waiting:open.filter(j=>j.status==='waiting_parts'),ready:open.filter(j=>j.status==='ready'),pending:requests.filter(b=>b.status==='pending')};
}
export function missingPlannerTable(code?:string){return code==='42P01'||code==='PGRST205'}
