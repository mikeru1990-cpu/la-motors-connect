import type {GaragePermission} from './garage-os';

// Exact route registry; unknown paths and malformed document links fail closed.
const routes:Record<string,GaragePermission[]> = {
 '/dashboard':['dashboard'], '/dashboard/bookings':['workshop'], '/dashboard/schedule':['workshop'], '/dashboard/jobs':['workshop'],
 '/dashboard/check-in':['workshop'], '/dashboard/health-check':['workshop'], '/dashboard/customers':['customers'],
 '/dashboard/sales':['sales'], '/dashboard/stock':['stock'], '/dashboard/demo-stock':['stock','settings'],
 '/dashboard/finance':['finance'], '/dashboard/finance/approved-repairs':['finance'],
 '/dashboard/finance/payments':['finance'], '/dashboard/finance/job-billing':['finance','workshop'],
 '/dashboard/parts':['parts'], '/dashboard/purchasing':['purchasing'], '/dashboard/purchasing/orders':['purchasing'],
 '/dashboard/costing':['workshop','finance'], '/dashboard/performance':['performance'], '/dashboard/reminders':['follow_up'],
 '/dashboard/notifications':['dashboard'], '/dashboard/settings':['settings'], '/dashboard/services':['settings'], '/dashboard/team':['team']
};
export function dashboardPermissions(path:string):GaragePermission[]|null{
 const clean=path.replace(/\/$/,'');
 if(Object.hasOwn(routes,clean))return routes[clean];
 if(/^\/dashboard\/finance\/document\/(?:quote|invoice)\/[^/?#]+$/.test(clean))return ['finance'];
 return null;
}
