'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import Link from 'next/link';
import {getBrowserSupabase} from '../../lib/supabase-browser';
import {resolveWorkspace,workspaceCan,type Workspace} from '../../lib/garage-os';
import {dashboardPermissions} from '../../lib/dashboard-access';
import StaffShell from './staff-shell';

export default function DashboardLayout({children}:{children:ReactNode}){
 const pathname=usePathname(),db=useMemo(()=>getBrowserSupabase(),[]);
 const [access,setAccess]=useState<{path:string;scope:Workspace|null;error:string}|null>(null);
 const [revision,setRevision]=useState(0);
 const [epoch,setEpoch]=useState(0);
 useEffect(()=>{
  if(!db)return;
  // Do not run asynchronous Supabase calls inside the auth callback.
  const {data}=db.auth.onAuthStateChange((event)=>{if(['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event)){setAccess(null);setRevision(v=>v+1)}});
  const check=(event:StorageEvent)=>{if(event.key==='garage-os-active-garage'){setAccess(null);setRevision(v=>v+1)}};
  window.addEventListener('storage',check);
  return()=>{data.subscription.unsubscribe();window.removeEventListener('storage',check)};
 },[db]);
 useEffect(()=>{
  if(pathname==='/dashboard')return;
  let ignore=false;
  async function verify(){try{
   if(!db){if(!ignore)setAccess({path:pathname,scope:null,error:'Dashboard database is unavailable.'});return}
   const required=dashboardPermissions(pathname);
   if(!required){if(!ignore)setAccess({path:pathname,scope:null,error:'This dashboard route is not registered.'});return}
   const result=await resolveWorkspace(db,required[0]);
   const scope=result.scope;
   if(ignore)return;
   if(!scope||!required.every(p=>workspaceCan(scope,p))){setAccess({path:pathname,scope:null,error:result.error?.message||'Your role does not permit this page.'});return}
   setAccess({path:pathname,scope,error:''});setEpoch(v=>v+1)
  }catch{if(!ignore)setAccess({path:pathname,scope:null,error:'Could not verify your workspace. Please sign in again.'})}}
  void verify();return()=>{ignore=true}
 },[db,pathname,revision]);
 if(pathname==='/dashboard')return <>{children}</>;
 if(!access||access.path!==pathname)return <main className="dashLoading">Verifying garage workspace…</main>;
 if(!access.scope)return <main className="dashLogin"><div className="customerCard"><h1>Workspace access required</h1><p>{access.error}</p><Link className="customerPrimary" href="/dashboard">Return to dashboard</Link><button onClick={()=>{setAccess(null);setRevision(v=>v+1)}}>Retry</button></div></main>;
 return <StaffShell key={(access.scope.id||'legacy')+':'+epoch} scope={access.scope}>{children}</StaffShell>;
}
