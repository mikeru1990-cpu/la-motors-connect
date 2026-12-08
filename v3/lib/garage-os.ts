import type {SupabaseClient} from '@supabase/supabase-js';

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
 const{data,error}=await supabase
  .from('garage_memberships')
  .select('garage_id,role,active,garages(*)')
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
 viewer:['dashboard','performance']
};

export function roleCan(role:GarageRole|undefined|null,permission:GaragePermission){
 if(!role)return false;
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

export async function getActiveStaffGarage(supabase:SupabaseClient<any,any,any>){
 const{memberships,error}=await getStaffGarages(supabase);
 if(error)return {garage:null as GarageProfile|null,membership:null as GarageMembership|null,memberships,error};
 let active='';
 const rpc=await supabase.rpc('active_garage_id');
 if(!rpc.error&&rpc.data)active=String(rpc.data);
 if(!active)active=getStoredGarageId();
 const membership=memberships.find(m=>m.garage_id===active)||memberships[0]||null;
 if(membership)storeGarageId(membership.garage_id);
 return {garage:membership?oneGarage(membership.garages):null,membership,memberships,error:null};
}

export async function setActiveStaffGarage(supabase:SupabaseClient<any,any,any>,garageId:string){
 const result=await supabase.rpc('set_active_garage',{target_garage:garageId});
 if(result.error)return {ok:false,error:result.error};
 storeGarageId(garageId);
 return {ok:true,error:null};
}
