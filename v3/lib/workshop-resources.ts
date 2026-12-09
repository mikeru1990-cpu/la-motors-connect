import type {PlannerJob} from './workshop-planner';
export type Technician={id:string;name:string;active:boolean};
export type DailyCapacity={technician_id:string;available_minutes:number};
export type JobAllocation={job_id:string;technician_id:string|null;estimated_minutes:number|null;actual_minutes:number|null;bay_label:string|null};
export function labourMinutes(value:string,max=10080,allowZero=false):number|null{
 if(!value.trim())return null;
 const minutes=Math.round(Number(value)*60);
 if(!Number.isFinite(minutes)||minutes<(allowZero?0:1)||minutes>max)throw Error('Enter valid labour hours.');
 return minutes;
}
export function hoursLabel(minutes:number){return (minutes/60).toLocaleString('en-GB',{maximumFractionDigits:2})+' h'}
export function resourceSummary(jobs:PlannerJob[],techs:Technician[],capacity:DailyCapacity[],allocations:JobAllocation[]){
 const scheduled=jobs.filter(j=>j.status!=='cancelled');
 const map=new Map(allocations.map(a=>[a.job_id,a]));
 const cap=new Map(capacity.map(c=>[c.technician_id,c.available_minutes]));
 const rows=techs.filter(t=>t.active||scheduled.some(j=>map.get(j.id)?.technician_id===t.id)).map(t=>{
  const assigned=scheduled.filter(j=>map.get(j.id)?.technician_id===t.id);
  const estimated=assigned.reduce((sum,j)=>sum+(map.get(j.id)?.estimated_minutes||0),0);
  const actual=assigned.reduce((sum,j)=>sum+(map.get(j.id)?.actual_minutes||0),0);
  const unknown=assigned.filter(j=>map.get(j.id)?.estimated_minutes==null).length;
  const available=cap.get(t.id)??null;
  return {...t,jobs:assigned,estimated,actual,unknown,available,overbooked:available!==null&&estimated>available};
 });
 return {rows,unassigned:scheduled.filter(j=>!map.get(j.id)?.technician_id).length,unestimated:scheduled.filter(j=>map.get(j.id)?.estimated_minutes==null).length};
}
