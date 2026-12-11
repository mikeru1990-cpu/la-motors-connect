export type PlatformGarage={garage_id:string;slug:string;name:string;status:'trial'|'active'|'suspended'|'cancelled';plan:'starter'|'professional'|'premium'|'enterprise';created_at:string;trial_ends_at:string|null};
export const demoPlatformGarages:PlatformGarage[]=[
 {garage_id:'demo-la',slug:'la-motors-stroud',name:'L.A Motors (demo)',status:'active',plan:'premium',created_at:'2026-08-29T00:00:00Z',trial_ends_at:null},
 {garage_id:'demo-two',slug:'demo-garage-two',name:'Example Garage 002',status:'trial',plan:'professional',created_at:'2026-12-01T00:00:00Z',trial_ends_at:'2026-12-31T00:00:00Z'},
 {garage_id:'demo-three',slug:'demo-garage-three',name:'Example Garage 003',status:'suspended',plan:'starter',created_at:'2026-11-01T00:00:00Z',trial_ends_at:null}
];
export function platformCounts(garages:PlatformGarage[]){return {total:garages.length,active:garages.filter(g=>g.status==='active').length,trial:garages.filter(g=>g.status==='trial').length,suspended:garages.filter(g=>g.status==='suspended').length,cancelled:garages.filter(g=>g.status==='cancelled').length}}
export function filterPlatformGarages(garages:PlatformGarage[],query:string,status:string){const q=query.trim().toLowerCase();return garages.filter(g=>(status==='all'||g.status===status)&&(!q||g.name.toLowerCase().includes(q)||g.slug.toLowerCase().includes(q)))}

export type LifecycleAction='activate'|'suspend'|'reactivate';
export type PlatformChange={id:string;garage_id:string;action:'create_trial'|LifecycleAction;status:'recorded'|'pending'|'withdrawn';reason:string;created_at:string;withdrawn_at:string|null};
export function lifecycleAction(status:PlatformGarage['status']):LifecycleAction|null{return status==='trial'?'activate':status==='active'?'suspend':status==='suspended'?'reactivate':null}
export function validTrial(name:string,slug:string,reason:string){return name.trim().length>=3&&name.trim().length<=100&&slug.length>=3&&slug.length<=50&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)&&validReason(reason)}
export function validReason(reason:string){return reason.trim().length>=5&&reason.trim().length<=500}
