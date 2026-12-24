'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getActiveStaffGarage,type GarageMembership,type GarageProfile,type GarageRole} from '../../../lib/garage-os';

type Member=GarageMembership&{id?:string;user_id:string;email:string|null;display_name:string|null;job_title:string|null;created_at?:string;updated_at?:string};
type SecurityEvent={id:string;actor_id:string|null;subject_id:string;event_type:string;previous_state:Record<string,unknown>|null;new_state:Record<string,unknown>;occurred_at:string};
type Invite={id:string;garage_id:string;email:string;role:GarageRole;token:string;status:string;expires_at:string;created_at:string};
const roles:[GarageRole,string,string][]=[['owner','Owner','Full business control'],['manager','Manager','Manage team and garage settings'],['service_advisor','Service Advisor','Bookings, customers, jobs and finance'],['technician','Technician','Workshop and job updates'],['sales','Sales','Showroom stock and sales leads'],['staff','Staff','General operational access'],['viewer','Viewer','Read-only style access for future reporting']];
function roleLabel(role:string){return roles.find(r=>r[0]===role)?.[1]||role.replaceAll('_',' ')}
function expires(v:string){const d=new Date(v);return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}

export default function TeamPage(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[staff,setStaff]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[members,setMembers]=useState<Member[]>([]),[invites,setInvites]=useState<Invite[]>([]),[foundation,setFoundation]=useState(true),[message,setMessage]=useState(''),[error,setError]=useState(''),[email,setEmail]=useState(''),[role,setRole]=useState<GarageRole>('staff'),[busy,setBusy]=useState(''),[lastInvite,setLastInvite]=useState('');
 const [events,setEvents]=useState<SecurityEvent[]>([]),[auditError,setAuditError]=useState(''),[auditFilter,setAuditFilter]=useState('all');
 const canManage=membership?.role==='owner'||membership?.role==='manager';
 const assignable=roles.filter(r=>r[0]!=='owner'&&(membership?.role==='owner'||r[0]!=='manager'));
 const canEdit=(m:Member)=>canManage&&m.role!=='owner'&&(membership?.role==='owner'||m.role!=='manager');

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}const{data:isStaff}=await supabase.rpc('is_staff');setStaff(!!isStaff);if(isStaff)await load();setReady(true)})()},[supabase]);

 async function load(){
  if(!supabase)return;setGarage(null);setMembership(null);setMembers([]);setInvites([]);setEvents([]);setAuditError('');setMessage('');setError('');setLastInvite('');
  const base=await getActiveStaffGarage(supabase);
  if(base.error){const m=base.error.message||'';if(base.error.code==='42P01'||/garage_memberships|garages/i.test(m)){setFoundation(false);return}setError(m);return}
  setFoundation(true);setGarage(base.garage);setMembership(base.membership);if(!base.garage||!['owner','manager'].includes(base.membership?.role||'')){setGarage(null);setMembers([]);setInvites([]);return;}
  const[membersResult,invitesResult,auditResult]=await Promise.all([
   supabase.from('garage_memberships').select('id,garage_id,user_id,email,display_name,job_title,role,active,created_at,updated_at').eq('garage_id',base.garage.id).order('created_at',{ascending:true}),
   supabase.from('garage_invites').select('id,garage_id,email,role,token,status,expires_at,created_at').eq('garage_id',base.garage.id).eq('status','pending').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}),
   supabase.from('garage_security_events').select('id,actor_id,subject_id,event_type,previous_state,new_state,occurred_at').eq('garage_id',base.garage.id).order('occurred_at',{ascending:false}).limit(100)
  ]);
  if(auditResult.error){setEvents([]);setAuditError('Security history unavailable. Check database activation or refresh.')}else setEvents((auditResult.data||[]) as SecurityEvent[]);
  if(membersResult.error){setError(membersResult.error.message);return}setMembers((membersResult.data||[]) as Member[]);
  if(invitesResult.error){setInvites([]);setError(invitesResult.error.message)}else setInvites((invitesResult.data||[]) as Invite[]);
 }

 async function invite(e:FormEvent){
  e.preventDefault();if(!supabase||!garage||!canManage||!assignable.some(r=>r[0]===role))return;setBusy('invite');setMessage('');setError('');
  const{data:{user}}=await supabase.auth.getUser();if(!user){setBusy('');return setError('Your staff session has expired.')}const clean=email.trim().toLowerCase();
  const{data,error}=await supabase.from('garage_invites').insert({garage_id:garage.id,email:clean,role,invited_by:user.id}).select('id,garage_id,email,role,token,status,expires_at,created_at').single();setBusy('');
  if(error){setError(error.message);return}const row=data as Invite;setInvites(v=>[row,...v]);const link=window.location.origin+'/join/'+row.token;setLastInvite(link);setEmail('');setMessage('Invite created. Copy the secure link and send it to '+row.email+'.');
 }

 async function copyInvite(link:string){try{await navigator.clipboard.writeText(link);setMessage('Invite link copied.')}catch{setError('Could not copy automatically. Press and hold the invite link to copy it.')}}
 async function revokeInvite(inv:Invite){if(!supabase||!canManage)return;setBusy(inv.id);const{error}=await supabase.from('garage_invites').update({status:'revoked'}).eq('id',inv.id).eq('garage_id',garage!.id).eq('status','pending').select('id').single();setBusy('');if(error)return setError(error.message);setInvites(v=>v.filter(x=>x.id!==inv.id));setMessage('Invite revoked.')}
 async function updateMember(member:Member,changes:Partial<Member>){if(!supabase||!garage||!canEdit(member)||member.garage_id!==garage.id||(changes.role&&!assignable.some(r=>r[0]===changes.role)))return;if(changes.active!==undefined&&!window.confirm(changes.active?'Restore access for this staff member?':'Remove access to this garage? Historical records will be retained.'))return;setBusy(member.user_id);setError('');const{error}=await supabase.from('garage_memberships').update(changes).eq('garage_id',member.garage_id).eq('user_id',member.user_id).eq('role',member.role).eq('active',member.active).select('id').single();setBusy('');if(error)return setError(error.message);setMembers(v=>v.map(x=>x.user_id===member.user_id?{...x,...changes}:x));setMessage(changes.active===false?'Garage access removed. Historical records retained.':changes.active===true?'Garage access restored.':'Team member updated.');}

 if(!ready)return <main className="dashLoading">Loading team…</main>;
 if(!staff)return <main className="dashLogin"><div className="customerCard"><h1>Staff sign-in required</h1><p>Garage team controls are private.</p><Link className="customerPrimary" href="/dashboard">Staff Login</Link></div></main>;
 if(!foundation)return <main className="garageTeamPage"><header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS</span><h1>Team & Roles</h1></div></header><section className="garageSettingsActivation"><b>Commercial foundation activation needed.</b><span>Team memberships and secure invite links are built but need the Garage OS foundation tables.</span><code>v3/supabase/garage-os-commercial-foundation.sql</code></section></main>;
 if(!garage)return <main className="garageTeamPage"><div className="garageSettingsActivation"><b>No garage workspace found.</b><span>This account needs a Garage OS membership before team controls are available.</span><Link href="/garage-os/start">Create Garage Workspace</Link></div></main>;

 return <main className="garageTeamPage">
  <header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS · People</span><h1>Team & Roles</h1><p>{garage.name} · control who can access the business workspace.</p></div><div><Link href="/dashboard/settings">Business Settings</Link><button onClick={load}>↻ Refresh</button></div></header>
  <div className="garageTeamShell">
   {message&&<div className="workshopNotice">{message}</div>}{error&&<div className="workshopNotice error">{error}</div>}
   <section className="garageTeamStats"><article><small>ACTIVE TEAM</small><b>{members.filter(m=>m.active).length}</b><span>workspace members</span></article><article><small>PENDING INVITES</small><b>{invites.length}</b><span>secure links waiting</span></article><article><small>YOUR ROLE</small><b>{roleLabel(membership?.role||'staff')}</b><span>{canManage?'team management enabled':'operational access'}</span></article></section>

   <div className="garageTeamGrid">
    <section className="garageTeamPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Current Team</span><h2>{members.length} member{members.length===1?'':'s'}</h2></div><div className="garageMemberList">{members.map(m=><article key={m.user_id} className={!m.active?'inactive':''}><div className="garageMemberIdentity"><i>{(m.display_name||m.email||'?').slice(0,1).toUpperCase()}</i><div><b>{m.display_name||m.email||'Staff member'}</b><span>{m.email||m.user_id}</span>{m.job_title&&<small>{m.job_title}</small>}</div></div><div className="garageMemberControls"><label>ROLE<select disabled={!canEdit(m)||!!busy} value={m.role} onChange={e=>updateMember(m,{role:e.target.value as GarageRole})}>{(canEdit(m)?assignable:roles.filter(r=>r[0]===m.role)).map(r=><option key={r[0]} value={r[0]}>{r[1]}</option>)}</select></label><label className="garageActiveToggle"><input disabled={!canEdit(m)||!!busy} type="checkbox" checked={m.active} onChange={e=>updateMember(m,{active:e.target.checked})}/><span>{m.active?'Active':'Disabled'}</span></label></div></article>)}</div></section>

    <aside className="garageTeamSide">
     <form className="garageInvitePanel" onSubmit={invite}><span className="premiumEyebrow">Invite Staff</span><h2>Create secure invite link</h2><p>The invited person signs in or creates their own account, then the link connects that account to {garage.name}. No password is shared.</p><label>EMAIL<input disabled={!canManage} required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="staff@example.com"/></label><label>ROLE<select disabled={!canManage} value={role} onChange={e=>setRole(e.target.value as GarageRole)}>{assignable.map(r=><option key={r[0]} value={r[0]}>{r[1]} — {r[2]}</option>)}</select></label><button disabled={!canManage||busy==='invite'}>{busy==='invite'?'Creating…':'Create Invite Link'}</button>{!canManage&&<small>Only an Owner or Manager can invite staff.</small>}</form>
     {lastInvite&&<section className="garageInviteResult"><small>NEW INVITE LINK</small><code>{lastInvite}</code><button onClick={()=>copyInvite(lastInvite)}>Copy Link</button></section>}
     <section className="garagePendingPanel"><span className="premiumEyebrow">Pending</span><h2>Invites</h2>{invites.length===0?<p>No pending invites.</p>:invites.map(inv=>{const link=typeof window!=='undefined'?window.location.origin+'/join/'+inv.token:'/join/'+inv.token;return <article key={inv.id}><div><b>{inv.email}</b><span>{roleLabel(inv.role)} · expires {expires(inv.expires_at)}</span></div><div><button onClick={()=>copyInvite(link)}>Copy</button>{canManage&&<button disabled={busy===inv.id} onClick={()=>revokeInvite(inv)}>Revoke</button>}</div></article>})}</section>
    </aside>
   </div>
   <section className="garageTeamPanel"><div className="garageSettingsHead"><span className="premiumEyebrow">Security & accountability</span><h2>Staff activity history</h2><p>Latest 100 recorded events. Refresh after making changes.</p></div><label>Activity type<select value={auditFilter} onChange={e=>setAuditFilter(e.target.value)}><option value="all">All activity</option><option value="membership">Staff access and roles</option><option value="invite">Invitations</option></select></label>{auditError?<p role="alert">{auditError}</p>:<div className="garageMemberList">{events.filter(e=>auditFilter==='all'||e.event_type.startsWith(auditFilter)).map(e=><article key={e.id}><div className="garageMemberIdentity"><div><b>{e.event_type.replaceAll('_',' ')}</b><span>{new Date(e.occurred_at).toLocaleString('en-GB')}</span><small>Actor: {members.find(m=>m.user_id===e.actor_id)?.display_name||members.find(m=>m.user_id===e.actor_id)?.email||e.actor_id||'System'}</small><small>Subject: {members.find(m=>m.id===e.subject_id)?.display_name||members.find(m=>m.id===e.subject_id)?.email||e.subject_id}</small><small>{e.previous_state?JSON.stringify(e.previous_state):'New record'} → {JSON.stringify(e.new_state)}</small></div></div></article>)}{events.filter(e=>auditFilter==='all'||e.event_type.startsWith(auditFilter)).length===0&&<p>No recorded events for this filter.</p>}</div>}</section>
  </div>
  <nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/team"><b>♙</b><span>Team</span></Link><Link href="/dashboard/settings"><b>⚙</b><span>Settings</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/performance"><b>▥</b><span>Performance</span></Link></nav>
 </main>
}
