import type {DemoState,DemoAction,DemoJob,DemoAttention} from './demo-workspace';
export type DemoPersona='owner'|'advisor'|'tech_a'|'tech_b'|'sales'|'finance';
export const personas:Record<DemoPersona,{label:string;staff:string;description:string}>={
 owner:{label:'Owner',staff:'Demo Manager',description:'Whole business'},
 advisor:{label:'Service advisor',staff:'Demo Advisor',description:'Bookings, diary and customer follow-up'},
 tech_a:{label:'Technician A',staff:'Demo Technician A',description:'My allocated jobs and repair parts'},
 tech_b:{label:'Technician B',staff:'Demo Technician B',description:'My allocated jobs and repair parts'},
 sales:{label:'Sales',staff:'Demo Sales',description:'Enquiries, reservations and vehicles'},
 finance:{label:'Finance desk',staff:'Demo Finance',description:'Invoice review and payments'}
};
export function technicianPersona(p:DemoPersona){return p==='tech_a'||p==='tech_b'}
export function personaJobs(state:DemoState,p:DemoPersona):DemoJob[]{
 if(p==='owner'||p==='advisor')return state.jobs;
 if(technicianPersona(p))return state.jobs.filter(j=>j.technician===personas[p].staff&&j.status!=='requested'&&j.status!=='invoiced');
 if(p==='finance')return state.jobs.filter(j=>j.status==='ready'||j.status==='invoiced');
 return [];
}
export function personaAttention(state:DemoState,rows:DemoAttention[],p:DemoPersona){
 if(p==='owner')return rows;
 const ids=new Set(personaJobs(state,p).map(j=>j.id));
 return rows.filter(a=>{
  if(a.area==='Tasks')return state.tasks.some(t=>t.id===a.recordId&&t.owner===personas[p].staff);
  if(p==='advisor')return a.area==='Follow-up'||(a.area==='Workshop'&&['confirm','checkin','approval'].some(k=>a.id.endsWith(':'+k)));
  if(technicianPersona(p))return a.area==='Workshop'&&!!a.recordId&&ids.has(a.recordId)&&['checkin','inspection','parts','approval','timer'].some(k=>a.id.endsWith(':'+k));
  if(p==='sales')return a.area==='Sales';
  if(p==='finance')return a.area==='Finance'||(a.area==='Workshop'&&a.id.endsWith(':invoice'));
  return false;
 });
}
export function personaCan(state:DemoState,p:DemoPersona,a:DemoAction):boolean{
 if(p==='owner')return true;
 if(a.type==='task_toggle')return state.tasks.some(t=>t.id===a.id&&t.owner===personas[p].staff);
 if(p==='advisor')return ['confirm','schedule','check_in','due','record_followup','estimate'].includes(a.type)&&'id' in a&&state.jobs.some(j=>j.id===a.id);
 if(technicianPersona(p))return ['check_in','inspect','use_part','timer_start','timer_stop'].includes(a.type)&&'id' in a&&personaJobs(state,p).some(j=>j.id===a.id);
 if(p==='finance')return (a.type==='issue'||a.type==='pay')&&personaJobs(state,p).some(j=>j.id===a.id);
 if(p==='sales')return ['lead_contact','lead_close','reserve_car','complete_sale','release_car','value_trade'].includes(a.type)&&'id' in a&&state.leads.some(l=>l.id===a.id);
 return false;
}
