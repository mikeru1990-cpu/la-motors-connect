export type DemoTask={id:string;title:string;owner:string;due:string;done:boolean};
export const demoDay='2026-12-10';
export function validDemoDate(date:string){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&!isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date}
export type DemoCar={id:string;name:string;registration:string;cost:number;price:number;status:'available'|'reserved'|'sold'|'preparation';leadId?:string};
export type DemoLead={id:string;customer:string;kind:'viewing'|'sourcing'|'part_exchange';description:string;status:'new'|'contacted'|'reserved'|'won'|'closed';carId?:string;tradeValue:number;tradeName?:string;tradeRegistration?:string;cashReceived:number};
export type DemoJob={id:string;customer:string;vehicle:string;registration:string;service:string;status:'requested'|'booked'|'checked_in'|'inspecting'|'ready'|'invoiced';amount:number;approvedExtra:number;paid:number;mileage:number|null;fuel:string;technician:string;slot:string;motDue:string;serviceDue:string;partUsed:boolean;estimatedMinutes:number;labourSeconds:number;timerStarted:number|null};
export type DemoState={jobs:DemoJob[];stock:number;ordered:number;received:number;events:string[];cars:DemoCar[];leads:DemoLead[];tasks:DemoTask[];nextTask:number;followedUp:string[];capacity:Record<string,number>};
export type DemoAction={type:'confirm'|'inspect'|'approve'|'decline'|'issue'|'pay';id:string;amount?:number}|{type:'check_in';id:string;mileage:number;fuel:string}|{type:'schedule';id:string;technician:string;slot:string}|{type:'due';id:string;field:'motDue'|'serviceDue';value:string}|{type:'use_part';id:string}|{type:'receive';quantity:number}|{type:'lead_contact'|'lead_close'|'reserve_car'|'complete_sale'|'release_car';id:string}|{type:'value_trade';id:string;value:number}|{type:'task_add';title:string;owner:string;due:string}|{type:'task_toggle';id:string}|{type:'record_followup';id:string;field:'motDue'|'serviceDue';due:string}|{type:'timer_start'|'timer_stop';id:string;now:number}|{type:'estimate';id:string;minutes:number}|{type:'capacity';technician:string;minutes:number}|{type:'reset'};
export function initialDemo():DemoState{return {jobs:[{id:'DEMO-001',customer:'Demo Customer A',vehicle:'Ford Focus',registration:'DEMO 01',service:'MOT',status:'requested',amount:4500,approvedExtra:0,paid:0,mileage:null,fuel:'',technician:'Unassigned',slot:'09:00',motDue:'2026-12-18',serviceDue:'2027-01-15',partUsed:false,estimatedMinutes:45,labourSeconds:0,timerStarted:null},{id:'DEMO-002',customer:'Demo Customer B',vehicle:'VW Golf',registration:'DEMO 02',service:'Service',status:'booked',amount:12000,approvedExtra:0,paid:0,mileage:null,fuel:'',technician:'Demo Technician A',slot:'10:30',motDue:'2027-02-20',serviceDue:'2026-12-22',partUsed:false,estimatedMinutes:90,labourSeconds:0,timerStarted:null}],stock:2,ordered:10,received:0,cars:[{id:'CAR-1',name:'Demo Ford Fiesta',registration:'DEMO 11',cost:450000,price:599500,status:'available'},{id:'CAR-2',name:'Demo Vauxhall Corsa',registration:'DEMO 12',cost:380000,price:499500,status:'available'}],leads:[{id:'LEAD-1',customer:'Demo Buyer A',kind:'part_exchange',description:'Interested in the Fiesta with an existing car to trade in',status:'new',carId:'CAR-1',tradeValue:0,tradeName:'Demo Peugeot 208',tradeRegistration:'DEMO 13',cashReceived:0},{id:'LEAD-2',customer:'Demo Buyer B',kind:'sourcing',description:'Looking for a small automatic car',status:'new',tradeValue:0,cashReceived:0},{id:'LEAD-3',customer:'Demo Buyer C',kind:'viewing',description:'Would like to view the Corsa',status:'new',carId:'CAR-2',tradeValue:0,cashReceived:0}],tasks:[{id:'TASK-1',title:'Review tomorrow’s workshop capacity',owner:'Demo Manager',due:demoDay,done:false}],nextTask:2,followedUp:[],capacity:{'Demo Technician A':420,'Demo Technician B':420},events:['Demo workspace created with fictional records.']}}
export function transitionDemo(state:DemoState,action:DemoAction):DemoState{
 if(action.type==='reset')return initialDemo();
 if(action.type==='task_add'){
  const title=action.title.trim();
  if(title.length<3||title.length>100||!['Demo Manager','Demo Advisor','Demo Technician A','Demo Technician B','Demo Sales','Demo Finance'].includes(action.owner)||!validDemoDate(action.due)||state.tasks.length>=100)return state;
  return {...state,nextTask:state.nextTask+1,tasks:[...state.tasks,{id:'TASK-'+state.nextTask,title,owner:action.owner,due:action.due,done:false}],events:['Demo task added: '+title,...state.events]}
 }
 if(action.type==='task_toggle'){
  const task=state.tasks.find(t=>t.id===action.id);if(!task)return state;
  return {...state,tasks:state.tasks.map(t=>t.id===task.id?{...t,done:!t.done}:t),events:[(task.done?'Demo task reopened: ':'Demo task completed: ')+task.title,...state.events]}
 }
 if(action.type==='record_followup'){
  const job=state.jobs.find(j=>j.id===action.id);
  if(!job||!['motDue','serviceDue'].includes(action.field)||job[action.field]!==action.due||!validDemoDate(action.due))return state;
  const key=job.id+':'+action.field+':'+action.due;
  if(state.followedUp.includes(key))return state;
  return {...state,followedUp:[...state.followedUp,key],events:[job.id+' · Example '+(action.field==='motDue'?'MOT':'service')+' reminder reviewed (not sent)',...state.events]}
 }
 if(action.type==='capacity'){
 if(!Object.hasOwn(state.capacity,action.technician)||!Number.isSafeInteger(action.minutes)||action.minutes<0||action.minutes>1440)return state;
 return {...state,capacity:{...state.capacity,[action.technician]:action.minutes},events:[action.technician+' · Demo daily capacity updated',...state.events]}
 }
 if(action.type==='receive'){if(!Number.isSafeInteger(action.quantity)||action.quantity<=0||state.received+action.quantity>state.ordered)return state;return {...state,stock:state.stock+action.quantity,received:state.received+action.quantity,events:['Demo delivery: '+action.quantity+' units received',...state.events]}}
 if(action.type==='lead_contact'||action.type==='lead_close'||action.type==='reserve_car'||action.type==='complete_sale'||action.type==='release_car'||action.type==='value_trade'){
  const l=state.leads.find(x=>x.id===action.id);if(!l)return state;
  const car=state.cars.find(x=>x.id===l.carId);
  let lead:DemoLead|undefined,cars=state.cars,event='';
  if(action.type==='lead_contact'&&l.status==='new'){lead={...l,status:'contacted'};event='Lead contacted (simulation)'}
  if(action.type==='lead_close'&&['new','contacted'].includes(l.status)){lead={...l,status:'closed'};event='Lead closed'}
  if(action.type==='value_trade'&&l.kind==='part_exchange'&&['new','contacted'].includes(l.status)&&car&&Number.isSafeInteger(action.value)&&action.value>0&&action.value<car.price){lead={...l,tradeValue:action.value};event='Trade-in valuation recorded'}
  if(action.type==='reserve_car'&&l.status==='contacted'&&car?.status==='available'&&(l.kind!=='part_exchange'||l.tradeValue>0)){lead={...l,status:'reserved'};cars=state.cars.map(x=>x.id===car.id?{...x,status:'reserved',leadId:l.id}:x);event='Vehicle reserved'}
  if(action.type==='release_car'&&l.status==='reserved'&&car?.status==='reserved'&&car.leadId===l.id){lead={...l,status:'contacted'};cars=state.cars.map(x=>x.id===car.id?{...x,status:'available',leadId:undefined}:x);event='Reservation released'}
  if(action.type==='complete_sale'&&l.status==='reserved'&&car?.status==='reserved'&&car.leadId===l.id&&l.tradeValue<car.price){
   if(l.kind==='part_exchange'&&(!l.tradeName||!l.tradeRegistration||l.tradeValue<=0||state.cars.some(x=>x.registration===l.tradeRegistration)))return state;
   lead={...l,status:'won',cashReceived:car.price-l.tradeValue};cars=state.cars.map(x=>x.id===car.id?{...x,status:'sold'}:x);
   if(l.kind==='part_exchange')cars=[...cars,{id:'TRADE-'+l.id,name:l.tradeName!,registration:l.tradeRegistration!,cost:l.tradeValue,price:0,status:'preparation'}];
   event='Example sale completed; cash balance recorded'+(l.kind==='part_exchange'?'; trade-in added to preparation stock':'');
  }
  return lead?{...state,leads:state.leads.map(x=>x.id===l.id?lead!:x),cars,events:[l.id+' · '+event,...state.events]}:state;
 }
 const j=state.jobs.find(x=>x.id===action.id);if(!j)return state;
 let next:DemoJob|undefined;let event='';
 if(action.type==='estimate'&&['requested','booked','checked_in'].includes(j.status)&&Number.isSafeInteger(action.minutes)&&action.minutes>=1&&action.minutes<=1440){next={...j,estimatedMinutes:action.minutes};event='Labour estimate updated'}
 if(action.type==='timer_start'&&['checked_in','ready'].includes(j.status)&&j.timerStarted===null&&Object.hasOwn(state.capacity,j.technician)&&Number.isSafeInteger(action.now)&&action.now>0&&!state.jobs.some(x=>x.technician===j.technician&&x.timerStarted!==null)){next={...j,timerStarted:action.now};event='Labour timer started'}
 if(action.type==='timer_stop'&&j.timerStarted!==null&&Number.isSafeInteger(action.now)&&action.now>=j.timerStarted&&action.now-j.timerStarted<=86400000){next={...j,timerStarted:null,labourSeconds:j.labourSeconds+Math.floor((action.now-j.timerStarted)/1000)};event='Labour timer stopped'}
 if(action.type==='schedule'&&['requested','booked'].includes(j.status)&&['Unassigned','Demo Technician A','Demo Technician B'].includes(action.technician)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(action.slot)&&!state.jobs.some(x=>x.id!==j.id&&x.status!=='invoiced'&&x.technician===action.technician&&action.technician!=='Unassigned'&&x.slot===action.slot)){next={...j,technician:action.technician,slot:action.slot};event='Diary allocation updated'}
 if(action.type==='due'&&['motDue','serviceDue'].includes(action.field)&&/^\d{4}-\d{2}-\d{2}$/.test(action.value)&&!isNaN(Date.parse(action.value))&&new Date(action.value).toISOString().slice(0,10)===action.value){next={...j,[action.field]:action.value};event='Vehicle reminder date updated'}
 if(action.type==='check_in'&&j.status==='booked'&&Number.isSafeInteger(action.mileage)&&action.mileage>=0&&action.mileage<=999999&&['Empty','Quarter','Half','Three quarters','Full'].includes(action.fuel)){next={...j,status:'checked_in',mileage:action.mileage,fuel:action.fuel};event='Vehicle checked in'}
 if(action.type==='use_part'&&j.status==='ready'&&j.approvedExtra>0&&!j.partUsed&&state.stock>0){return {...state,stock:state.stock-1,jobs:state.jobs.map(x=>x.id===j.id?{...j,partUsed:true}:x),events:[j.id+' · Approved repair part allocated',...state.events]}}
 if(action.type==='confirm'&&j.status==='requested'){next={...j,status:'booked'};event='Booking confirmed and job linked'}
 if(action.type==='inspect'&&j.status==='checked_in'&&j.timerStarted===null){next={...j,status:'inspecting'};event='Vehicle health check completed; example extra offered'}
 if((action.type==='approve'||action.type==='decline')&&j.status==='inspecting'){next={...j,status:'ready',approvedExtra:action.type==='approve'?2400:0};event=action.type==='approve'?'Example extra authorised':'Example extra declined'}
 if(action.type==='issue'&&j.status==='ready'&&j.timerStarted===null&&(j.approvedExtra===0||j.partUsed)){next={...j,status:'invoiced'};event='Demo invoice issued'}
 if(action.type==='pay'&&j.status==='invoiced'){const n=action.amount??0;if(Number.isSafeInteger(n)&&n>0&&n<=j.amount+j.approvedExtra-j.paid){next={...j,paid:j.paid+n};event='Demo payment recorded'}}
 return next?{...state,jobs:state.jobs.map(x=>x.id===j.id?next!:x),events:[j.id+' · '+event,...state.events]}:state;
}

export function demoPerformance(state:DemoState){
 const billed=state.jobs.filter(j=>j.status==='invoiced'),sold=state.cars.filter(c=>c.status==='sold');
 const workshopBilled=billed.reduce((n,j)=>n+j.amount+j.approvedExtra,0),workshopCash=billed.reduce((n,j)=>n+j.paid,0),salesValue=sold.reduce((n,c)=>n+c.price,0),salesCash=state.leads.filter(l=>l.status==='won').reduce((n,l)=>n+l.cashReceived,0);
 return {workshopBilled,workshopCash,workshopOutstanding:workshopBilled-workshopCash,salesValue,salesCash,salesMargin:sold.reduce((n,c)=>n+c.price-c.cost,0),stockCost:state.cars.filter(c=>c.status!=='sold').reduce((n,c)=>n+c.cost,0),openLeads:state.leads.filter(l=>['new','contacted','reserved'].includes(l.status)).length,soldCount:sold.length};
}

export type ActionArea='Workshop'|'Finance'|'Sales'|'Stock'|'Follow-up'|'Tasks';
export type DemoAttention={id:string;area:ActionArea;priority:'urgent'|'today'|'upcoming';title:string;detail:string;target:'Jobs'|'Money'|'Sales'|'Parts'|'Follow-up'|'Actions'|'Showroom';recordId?:string;due?:string};
export function demoAttention(state:DemoState,today=demoDay):DemoAttention[]{
 if(!validDemoDate(today))return [];
 const rows:DemoAttention[]=[];
 const horizon=new Date(Date.parse(today)+14*86400000).toISOString().slice(0,10);
 const gbp=(p:number)=>'£'+(p/100).toFixed(2);
 for(const j of state.jobs){
  const detail=j.registration+' · '+j.customer;
  const work=(kind:string,title:string,priority:DemoAttention['priority'])=>rows.push({id:j.id+':'+kind,area:'Workshop',priority,title,detail,target:'Jobs',recordId:j.id});
  if(j.status==='requested')work('confirm','Confirm booking','today');
  if(j.status==='booked')work('checkin','Check in vehicle','today');
  if(j.status==='checked_in')work('inspection','Complete vehicle inspection','today');
  if(j.status==='inspecting')work('approval','Review outstanding repair approval','urgent');
  if(j.status==='ready'){
   if(j.timerStarted!==null)work('timer','Stop running labour timer before billing','today');
   else if(j.approvedExtra>0&&!j.partUsed)work('parts',state.stock===0?'Repair blocked — no stock':'Allocate approved repair part',state.stock===0?'urgent':'today');
   else work('invoice','Issue reviewed invoice','today');
  }
  const balance=j.amount+j.approvedExtra-j.paid;
  if(j.status==='invoiced'&&balance>0)rows.push({id:j.id+':balance',area:'Finance',priority:'today',title:'Review outstanding payment',detail:detail+' · '+gbp(balance),target:'Money',recordId:j.id});
  for(const field of ['motDue','serviceDue'] as const){
   const due=j[field],key=j.id+':'+field+':'+due;
   if(validDemoDate(due)&&due<=horizon&&!state.followedUp.includes(key))rows.push({id:key,area:'Follow-up',priority:due<today?'urgent':due===today?'today':'upcoming',title:field==='motDue'?'MOT reminder due':'Service reminder due',detail:detail+' · '+due,target:'Follow-up',recordId:j.id,due});
  }
 }
 for(const l of state.leads){
  const title=l.status==='new'?'Contact new sales enquiry':l.status==='contacted'?'Follow up sales enquiry':l.status==='reserved'?'Review vehicle reservation':'';
  if(title)rows.push({id:l.id+':'+l.status,area:'Sales',priority:l.status==='new'?'today':'upcoming',title,detail:l.customer+' · '+l.kind.replaceAll('_',' '),target:'Sales',recordId:l.id});
 }
 if(state.stock<=1)rows.push({id:'stock:low',area:'Stock',priority:state.stock===0?'urgent':'today',title:'Review low parts stock',detail:state.stock+' example units on hand',target:'Parts'});
 if(state.received<state.ordered)rows.push({id:'stock:delivery',area:'Stock',priority:'upcoming',title:'Supplier delivery outstanding',detail:(state.ordered-state.received)+' example units remaining',target:'Parts'});
 for(const c of state.cars.filter(c=>c.status==='preparation'))rows.push({id:c.id+':prep',area:'Sales',priority:'upcoming',title:'Prepare trade-in for showroom',detail:c.name+' · '+c.registration,target:'Showroom',recordId:c.id});
 for(const t of state.tasks.filter(t=>!t.done))rows.push({id:t.id,area:'Tasks',priority:t.due<today?'urgent':t.due===today?'today':'upcoming',title:t.title,detail:t.owner+' · '+t.due,target:'Actions',recordId:t.id,due:t.due});
 const order={urgent:0,today:1,upcoming:2};
 return rows.sort((a,b)=>order[a.priority]-order[b.priority]||(a.due||today).localeCompare(b.due||today)||a.id.localeCompare(b.id));
}

export function demoWorkshop(state:DemoState){
 const staff=Object.entries(state.capacity).map(([technician,available])=>{
 const jobs=state.jobs.filter(j=>j.technician===technician&&j.status!=='requested');
 const planned=jobs.reduce((n,j)=>n+j.estimatedMinutes,0),actualSeconds=jobs.reduce((n,j)=>n+j.labourSeconds,0);
 return {technician,available,planned,actualSeconds,remaining:available-planned,running:jobs.some(j=>j.timerStarted!==null)}
 });
 return {staff,unallocated:state.jobs.filter(j=>j.status!=='invoiced'&&j.technician==='Unassigned').length};
}
export function demoJobContribution(j:DemoJob){
 if(j.status!=='invoiced'||j.labourSeconds<=0)return null;
 // Fictional standard cost assumptions, not customer charge rates or accounting profit.
 const labourCost=Math.round(j.labourSeconds*2500/3600),partsCost=j.partUsed?1000:0;
 return {labourCost,partsCost,contribution:j.amount+j.approvedExtra-labourCost-partsCost}
}
