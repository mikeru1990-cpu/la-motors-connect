import type {SupabaseClient,PostgrestError} from '@supabase/supabase-js';

export const DEFAULT_GARAGE_SLUG='la-motors-stroud';

export type GarageRole='owner'|'manager'|'service_advisor'|'technician'|'sales'|'staff'|'viewer';

export type GarageProfile={
 id:string;
 slug:string;
 name:string;
 legal_name:string|null;
 tagline:string;
 status:'trial'|'active'|'suspended'|'cancelled';
 plan:'starter'|'professional'|'premium'|'enterprise';
 timezone:string;
 currency:string;
 phone:string|null;
 email:string|null;
 address_line_1:string|null;
 address_line_2:string|null;
 town:string|null;
 postcode:string|null;
 country:string;
 website:string|null;
 facebook_url:string|null;
 logo_url:string|null;
 primary_color:string;
 accent_color:string;
 public_showroom:boolean;
 public_booking:boolean;
 customer_portal:boolean;
 vehicle_sourcing:boolean;
 part_exchange:boolean;
 feature_flags:Record<string,boolean>|null;
 trial_ends_at:string|null;
};

export type GarageMembership={
 garage_id:string;
 role:GarageRole;
 active:boolean;
 garages:GarageProfile|GarageProfile[]|null;
};

export function oneGarage(value:GarageProfile|GarageProfile[]|null|undefined){
 if(!value)return null;
 return Array.isArray(value)?value[0]||null:value;
}

export async function getPublicGarage(supabase:SupabaseClient<any,any,any>,slug=DEFAULT_GARAGE_SLUG){
 const{data,error}=await supabase.from('garages').select('*').eq('slug',slug).in('status',['trial','active']).maybeSingle();
 if(error)return {garage:null as GarageProfile|null,error};
 return {garage:(data||null) as GarageProfile|null,error:null};
}

export async function getStaffGarages(supabase:SupabaseClient<any,any,any>){
 const auth=await supabase.auth.getUser();
 if(auth.error||!auth.data.user)return {memberships:[] as GarageMembership[],error:workspaceError('Staff sign-in required','WORKSPACE_AUTH')};
 const{data,error}=await supabase
  .from('garage_memberships')
  .select('garage_id,role,active,garages(*)')
  .eq('user_id',auth.data.user.id)
  .eq('active',true)
  .order('created_at',{ascending:true});
 if(error)return {memberships:[] as GarageMembership[],error};
 return {memberships:(data||[]) as GarageMembership[],error:null};
}

export async function getPrimaryStaffGarage(supabase:SupabaseClient<any,any,any>){
 const{memberships,error}=await getStaffGarages(supabase);
 if(error)return {garage:null as GarageProfile|null,membership:null as GarageMembership|null,error};
 const membership=memberships[0]||null;
 return {garage:membership?oneGarage(membership.garages):null,membership,error:null};
}

export function featureEnabled(garage:GarageProfile|null|undefined,key:string,fallback=true){
 const value=garage?.feature_flags?.[key];
 return typeof value==='boolean'?value:fallback;
}

export function garageAddress(garage:GarageProfile|null|undefined){
 if(!garage)return '';
 return [garage.address_line_1,garage.address_line_2,garage.town,garage.postcode].filter(Boolean).join(', ');
}


export type GaragePermission=
 'dashboard'|'workshop'|'customers'|'sales'|'stock'|'finance'|'parts'|'purchasing'|'follow_up'|'performance'|'settings'|'team';

const rolePermissions:Record<GarageRole,GaragePermission[]>={
 owner:['dashboard','workshop','customers','sales','stock','finance','parts','purchasing','follow_up','performance','settings','team'],
 manager:['dashboard','workshop','customers','sales','stock','finance','parts','purchasing','follow_up','performance','settings','team'],
 service_advisor:['dashboard','workshop','customers','finance','parts','purchasing','follow_up'],
 technician:['dashboard','workshop','customers','parts'],
 sales:['dashboard','customers','sales','stock','follow_up'],
 staff:['dashboard','workshop','customers','parts','follow_up'],
 viewer:['dashboard']
};

export function roleCan(role:GarageRole|undefined|null,permission:GaragePermission){
 if(!role||!Object.hasOwn(rolePermissions,role))return false;
 return rolePermissions[role]?.includes(permission)||false;
}

export const ACTIVE_GARAGE_KEY='garage-os-active-garage';

export function getStoredGarageId(){
 if(typeof window==='undefined')return '';
 return window.localStorage.getItem(ACTIVE_GARAGE_KEY)||'';
}

export function storeGarageId(id:string){
 if(typeof window==='undefined')return;
 if(id)window.localStorage.setItem(ACTIVE_GARAGE_KEY,id);
 else window.localStorage.removeItem(ACTIVE_GARAGE_KEY);
}

function workspaceError(message:string,code:string):PostgrestError{return {message,code,details:'',hint:''} as PostgrestError}
export function usableGarage(g:GarageProfile|null){return !!g&&['active','trial'].includes(g.status)}
export function missingWorkspaceTable(code?:string){return code==='42P01'||code==='PGRST205'}
export async function getActiveStaffGarage(supabase:SupabaseClient<any,any,any>){
 const{memberships,error}=await getStaffGarages(supabase);
 const empty={garage:null as GarageProfile|null,membership:null as GarageMembership|null,memberships};
 if(error)return {...empty,error};
 if(!memberships.length){storeGarageId('');return {...empty,error:null}}
 const rpc=await supabase.rpc('active_garage_id');
 if(rpc.error){storeGarageId('');return {...empty,error:rpc.error}}
 const membership=memberships.find(m=>m.active&&m.garage_id===rpc.data)||null;
 const garage=oneGarage(membership?.garages);
 if(!membership||!garage||garage.id!==membership.garage_id||!usableGarage(garage)){
  storeGarageId('');return {...empty,error:workspaceError('Active garage could not be verified or is unavailable.','WORKSPACE_INVALID')}
 }
 storeGarageId(membership.garage_id);
 return {garage,membership,memberships,error:null};
}

export type Workspace={mode:'commercial';id:string;garage:GarageProfile;role:GarageRole}|{mode:'legacy';id:null;garage:null;role:'owner'};
export function workspaceCan(scope:Workspace|null,permission:GaragePermission){return !!scope&&roleCan(scope.role,permission)&&(scope.mode==='legacy'||featureEnabled(scope.garage,permission))}
export async function resolveWorkspace(supabase:SupabaseClient<any,any,any>,permission:GaragePermission='dashboard'){
 const base=await getActiveStaffGarage(supabase);
 if(!base.error){
  if(!base.garage||!base.membership||(!roleCan(base.membership.role,permission)||!featureEnabled(base.garage,permission)))return {scope:null as Workspace|null,error:workspaceError('Your garage role or module entitlement does not permit this action.','WORKSPACE_DENIED')};
  return {scope:{mode:'commercial',id:base.garage.id,garage:base.garage,role:base.membership.role} as Workspace,error:null};
 }
 // Only a genuinely pre-commercial installation can use the original single-garage staff flow.
 if(missingWorkspaceTable(base.error.code)){
  const probe=await supabase.from('garages').select('id').limit(1);
  if(missingWorkspaceTable(probe.error?.code)){
   const legacy=await supabase.rpc('is_staff');
   if(!legacy.error&&legacy.data===true)return {scope:{mode:'legacy',id:null,garage:null,role:'owner'} as Workspace,error:null};
  }
 }
 return {scope:null as Workspace|null,error:base.error};
}
export async function setActiveStaffGarage(supabase:SupabaseClient<any,any,any>,garageId:string){
 const result=await supabase.rpc('set_active_garage',{target_garage:garageId});
 if(result.error)return {ok:false,error:result.error};
 const active=await supabase.rpc('active_garage_id');
 if(active.error||active.data!==garageId)return {ok:false,error:active.error||workspaceError('Workspace switch could not be confirmed.','WORKSPACE_INVALID')};
 storeGarageId(garageId);
 return {ok:true,error:null};
}
