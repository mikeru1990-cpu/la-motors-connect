export type PlatformGarage={garage_id:string;slug:string;name:string;status:'trial'|'active'|'suspended'|'cancelled';plan:'starter'|'professional'|'premium'|'enterprise';created_at:string;trial_ends_at:string|null};
export const demoPlatformGarages:PlatformGarage[]=[
 {garage_id:'demo-la',slug:'la-motors-stroud',name:'L.A Motors (demo)',status:'active',plan:'premium',created_at:'2026-08-29T00:00:00Z',trial_ends_at:null},
 {garage_id:'demo-two',slug:'demo-garage-two',name:'Example Garage 002',status:'trial',plan:'professional',created_at:'2026-12-01T00:00:00Z',trial_ends_at:'2026-12-31T00:00:00Z'},
 {garage_id:'demo-three',slug:'demo-garage-three',name:'Example Garage 003',status:'suspended',plan:'starter',created_at:'2026-11-01T00:00:00Z',trial_ends_at:null}
];
export function platformCounts(garages:PlatformGarage[]){return {total:garages.length,active:garages.filter(g=>g.status==='active').length,trial:garages.filter(g=>g.status==='trial').length,suspended:garages.filter(g=>g.status==='suspended').length,cancelled:garages.filter(g=>g.status==='cancelled').length}}
export function filterPlatformGarages(garages:PlatformGarage[],query:string,status:string){const q=query.trim().toLowerCase();return garages.filter(g=>(status==='all'||g.status===status)&&(!q||g.name.toLowerCase().includes(q)||g.slug.toLowerCase().includes(q)))}
