import {dashboardPermissions} from './dashboard-access';
import {workspaceCan,type Workspace} from './garage-os';

export type NavItem={href:string;label:string;short:string;icon:string};
const item=(path:string,label:string,short:string,icon:string):NavItem=>({href:path?'/dashboard/'+path:'/dashboard',label,short,icon});
export const navigationGroups=[
 {label:'Overview',items:[item('','Today','Today','home'),item('notifications','Notifications','Alerts','bell'),item('performance','Performance','Reports','chart')]},
 {label:'Workshop',items:[item('bookings','Booking requests','Requests','inbox'),item('schedule','Workshop diary','Diary','calendar'),item('jobs','Job cards','Jobs','wrench'),item('check-in','Vehicle check-in','Check-in','camera'),item('health-check','Vehicle health checks','Checks','checklist'),item('costing','Job costing','Costing','calculator')]},
 {label:'Customers & sales',items:[item('customers','Customers','Customers','users'),item('reminders','MOT & service follow-up','Follow-up','bell'),item('sales','Sales leads','Sales','tag'),item('stock','Vehicle stock','Cars','car'),item('demo-stock','Import vehicles','Import','download')]},
 {label:'Finance',items:[item('finance','Quotes & invoices','Money','money'),item('finance/approved-repairs','Approved repairs','Approvals','checklist'),item('finance/job-billing','Job billing review','Billing','calculator'),item('finance/payments','Payments & balances','Payments','money')]},
 {label:'Parts & purchasing',items:[item('parts','Parts stock','Parts','box'),item('purchasing','Reorder centre','Reorder','box'),item('purchasing/orders','Purchase orders','Orders','clipboard')]},
 {label:'Garage settings',items:[item('services','Services & pricing','Services','tag'),item('team','Team & roles','Team','users'),item('settings','Garage settings','Settings','settings')]}
];
export function visibleNavigation(scope:Workspace){return navigationGroups.map(g=>({...g,items:g.items.filter(i=>{const p=dashboardPermissions(i.href);return !!p&&p.every(k=>workspaceCan(scope,k))})})).filter(g=>g.items.length)}
export function primaryNavigation(scope:Workspace){
 const all=visibleNavigation(scope).flatMap(g=>g.items);
 const priorities=['/dashboard','/dashboard/schedule','/dashboard/jobs','/dashboard/finance','/dashboard/sales','/dashboard/customers','/dashboard/notifications','/dashboard/parts'];
 return priorities.map(h=>all.find(i=>i.href===h)).filter((x):x is NavItem=>!!x).slice(0,4)
}
export function currentNavigation(path:string,items:NavItem[]){return items.filter(i=>path===i.href||(i.href!=='/dashboard'&&path.startsWith(i.href+'/'))).sort((a,b)=>b.href.length-a.href.length)[0]?.href||null}
