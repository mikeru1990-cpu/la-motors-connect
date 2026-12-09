import type {GaragePermission} from './garage-os';

// All private dashboard routes use this registry. Unknown routes fail closed.
const routes:Record<string,GaragePermission[]> = {
 dashboard:['dashboard'], bookings:['workshop'], schedule:['workshop'], jobs:['workshop'],
 'check-in':['workshop'], 'health-check':['workshop'], customers:['customers'],
 sales:['sales'], stock:['stock'], 'demo-stock':['stock','settings'],
 finance:['finance'], parts:['parts'], purchasing:['purchasing'],
 costing:['workshop','finance'], performance:['performance'], reminders:['follow_up'],
 notifications:['dashboard'], settings:['settings'], services:['settings'], team:['team']
};
export function dashboardPermissions(path:string):GaragePermission[]|null{
 const p=path.split('/').filter(Boolean);
 if(p[0]!=='dashboard')return null;
 if(p.length===1)return routes.dashboard;
 if(p[1]==='finance'&&p[2]==='job-billing')return ['finance','workshop'];
 return routes[p[1]]||null;
}
