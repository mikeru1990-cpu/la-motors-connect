'use client';
import {useEffect,useMemo,useState} from 'react';
import {getBrowserSupabase} from '../../lib/supabase-browser';
import {getActiveStaffGarage,oneGarage,setActiveStaffGarage,type GarageMembership} from '../../lib/garage-os';

function roleLabel(v:string){return v.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())}

export default function WorkspaceSwitcher({compact=false}:{compact?:boolean}){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[memberships,setMemberships]=useState<GarageMembership[]>([]),[active,setActive]=useState(''),[changing,setChanging]=useState(false),[unavailable,setUnavailable]=useState(false);

 useEffect(()=>{(async()=>{
  if(!supabase){setReady(true);return}
  const result=await getActiveStaffGarage(supabase);
  if(result.error){
   const msg=result.error.message||'';
   if(result.error.code==='42P01'||/garage_memberships|active_garage/i.test(msg))setUnavailable(true);
   setReady(true);return
  }
  setMemberships(result.memberships);setActive(result.membership?.garage_id||'');setReady(true);
 })()},[supabase]);

 async function change(id:string){
  if(!supabase||!id||id===active)return;setChanging(true);
  const result=await setActiveStaffGarage(supabase,id);
  setChanging(false);
  if(!result.ok){alert(result.error?.message||'Could not switch garage.');return}
  setActive(id);window.location.reload();
 }

 if(!ready||unavailable||memberships.length===0)return null;
 const current=memberships.find(m=>m.garage_id===active)||memberships[0];
 const garage=oneGarage(current?.garages);

 if(compact&&memberships.length===1)return <div className="workspaceChip"><i>{(garage?.name||'G').slice(0,1)}</i><span><b>{garage?.name||'Garage'}</b><small>{roleLabel(current.role)}</small></span></div>;

 return <div className={'workspaceSwitcher '+(compact?'compact':'')}>
  <span className="workspaceLabel">ACTIVE GARAGE</span>
  <div className="workspaceSelectWrap">
   <i>{(garage?.name||'G').slice(0,1)}</i>
   <select aria-label="Active garage" value={active} disabled={changing||memberships.length===1} onChange={e=>change(e.target.value)}>
    {memberships.map(m=>{const g=oneGarage(m.garages);return <option key={m.garage_id} value={m.garage_id}>{g?.name||'Garage'} · {roleLabel(m.role)}</option>})}
   </select>
  </div>
  {memberships.length>1&&<small>{changing?'Switching workspace…':memberships.length+' garage workspaces'}</small>}
 </div>
}
