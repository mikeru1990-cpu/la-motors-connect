export type DemoJob={id:string;customer:string;vehicle:string;registration:string;service:string;status:'requested'|'booked'|'inspecting'|'ready'|'invoiced';amount:number;approvedExtra:number;paid:number};
export type DemoState={jobs:DemoJob[];stock:number;ordered:number;received:number;events:string[]};
export type DemoAction={type:'confirm'|'inspect'|'approve'|'decline'|'issue'|'pay';id:string;amount?:number}|{type:'receive';quantity:number}|{type:'reset'};
export function initialDemo():DemoState{return {jobs:[{id:'DEMO-001',customer:'Demo Customer A',vehicle:'Ford Focus',registration:'DEMO 01',service:'MOT',status:'requested',amount:4500,approvedExtra:0,paid:0},{id:'DEMO-002',customer:'Demo Customer B',vehicle:'VW Golf',registration:'DEMO 02',service:'Service',status:'booked',amount:12000,approvedExtra:0,paid:0}],stock:2,ordered:10,received:0,events:['Demo workspace created with fictional records.']}}
export function transitionDemo(state:DemoState,action:DemoAction):DemoState{
 if(action.type==='reset')return initialDemo();
 if(action.type==='receive'){if(!Number.isSafeInteger(action.quantity)||action.quantity<=0||state.received+action.quantity>state.ordered)return state;return {...state,stock:state.stock+action.quantity,received:state.received+action.quantity,events:['Demo delivery: '+action.quantity+' units received',...state.events]}}
 const j=state.jobs.find(x=>x.id===action.id);if(!j)return state;
 let next:DemoJob|undefined;let event='';
 if(action.type==='confirm'&&j.status==='requested'){next={...j,status:'booked'};event='Booking confirmed and job linked'}
 if(action.type==='inspect'&&j.status==='booked'){next={...j,status:'inspecting'};event='Vehicle health check completed; example extra offered'}
 if((action.type==='approve'||action.type==='decline')&&j.status==='inspecting'){next={...j,status:'ready',approvedExtra:action.type==='approve'?2400:0};event=action.type==='approve'?'Example extra authorised':'Example extra declined'}
 if(action.type==='issue'&&j.status==='ready'){next={...j,status:'invoiced'};event='Demo invoice issued'}
 if(action.type==='pay'&&j.status==='invoiced'){const n=action.amount??0;if(Number.isSafeInteger(n)&&n>0&&n<=j.amount+j.approvedExtra-j.paid){next={...j,paid:j.paid+n};event='Demo payment recorded'}}
 return next?{...state,jobs:state.jobs.map(x=>x.id===j.id?next!:x),events:[j.id+' · '+event,...state.events]}:state;
}
