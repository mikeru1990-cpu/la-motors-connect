'use client';
import Link from 'next/link';
import {useEffect,useMemo,useRef,useState} from 'react';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {demoPlatformGarages,platformCounts,filterPlatformGarages,type PlatformGarage} from '../../../lib/platform-directory';
import './platform.css';
const preview=process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1';
export default function Platform(){
 const db=useMemo(()=>getBrowserSupabase(),[]),epoch=useRef(0);
 const [rows,setRows]=useState<PlatformGarage[]>(preview?demoPlatformGarages:[]),[state,setState]=useState(preview?'ready':'loading'),[message,setMessage]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[factor,setFactor]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[status,setStatus]=useState('all'),[selected,setSelected]=useState('');
 async function load(){
  const seq=++epoch.current;if(preview)return;setRows([]);setSelected('');setFactor('');setMessage('');setState('loading');
  if(!db){setState('blocked');setMessage('Platform database is unavailable.');return}
  const auth=await db.auth.getUser();if(seq!==epoch.current)return;if(auth.error||!auth.data.user){setState('login');return}
  const aal=await db.auth.mfa.getAuthenticatorAssuranceLevel();if(seq!==epoch.current)return;
  if(aal.error){setState('blocked');setMessage('Unable to verify multi-factor authentication.');return}
  if(aal.data.currentLevel!=='aal2'||aal.data.nextLevel!=='aal2'){
   const factors=await db.auth.mfa.listFactors();if(seq!==epoch.current)return;
   const totp=factors.data?.totp.find(f=>f.status==='verified');if(!factors.error&&totp){setFactor(totp.id);setState('mfa')}else{setState('blocked');setMessage('A verified authenticator factor is required. Contact the platform account administrator for secure enrollment.')}return
  }
  const result=await db.rpc('platform_directory');if(seq!==epoch.current)return;
  if(result.error){setState('blocked');setMessage('Platform access could not be verified. A garage owner account is not sufficient.');return}
  setRows((result.data||[]) as PlatformGarage[]);setState('ready')
 }
 useEffect(()=>{if(preview)return;void load();if(!db)return;const {data}=db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'||event==='USER_UPDATED'||event==='TOKEN_REFRESHED'){++epoch.current;setRows([]);setSelected('');setState('loading');setTimeout(()=>void load(),0)}});return()=>{++epoch.current;data.subscription.unsubscribe()}},[db]);
 async function login(e:React.FormEvent){e.preventDefault();if(!db||busy)return;setBusy(true);setMessage('');try{const r=await db.auth.signInWithPassword({email:email.trim(),password});setPassword('');if(r.error){setMessage('Sign-in failed.');return}await load()}finally{setBusy(false)}}
 async function verify(e:React.FormEvent){e.preventDefault();if(!db||busy||!factor||!/^\d{6}$/.test(code))return;setBusy(true);setMessage('');try{const r=await db.auth.mfa.challengeAndVerify({factorId:factor,code});setCode('');if(r.error){setMessage('Verification failed. Try a current code.');return}await load()}finally{setBusy(false)}}
 async function logout(){++epoch.current;setRows([]);setSelected('');setState('login');if(db)await db.auth.signOut()}
 const counts=platformCounts(rows),visible=filterPlatformGarages(rows,query,status),detail=rows.find(g=>g.garage_id===selected);
 return <main className="platformShell"><header><div><small>GARAGE OS · PLATFORM ADMINISTRATION</small><h1>Developer control centre</h1><p>{preview?'Fictional platform preview — no live administrator access.':'Restricted platform metadata. No garage customer or financial records.'}</p></div><div className="platformActions">{preview?<Link className="btn ghost" href="/demo">Staff demo</Link>:<button className="btn ghost" onClick={logout}>Sign out</button>}</div></header>
 {state==='loading'&&<section className="panel"><p>Verifying platform access…</p></section>}
 {state==='login'&&<section className="panel"><h2>Platform sign-in</h2><form onSubmit={login}><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="btn" disabled={busy}>Sign in</button></form></section>}
 {state==='mfa'&&<section className="panel"><h2>Verify authenticator</h2><form onSubmit={verify}><label>Six-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/></label><button className="btn" disabled={busy||code.length!==6}>Verify</button></form></section>}
 {state==='blocked'&&<section className="panel"><h2>Platform access unavailable</h2><p>No platform data has been loaded.</p><button className="btn ghost" onClick={()=>void load()}>Retry access check</button></section>}
 {message&&<p role="alert">{message}</p>}
 {state==='ready'&&<><section className="platformMetrics">{[['Registered garages',counts.total],['Active',counts.active],['Trial',counts.trial],['Suspended',counts.suspended],['Cancelled',counts.cancelled]].map(([label,value])=><article className="panel" key={label}><small>{label}</small><h2>{value}</h2></article>)}</section><section className="panel"><div className="platformActions"><h2>Garage directory</h2>{!preview&&<button className="btn ghost" onClick={()=>void load()}>Refresh directory</button>}</div><label>Search garages<input aria-label="Search garages" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Garage status<select aria-label="Garage status" value={status} onChange={e=>setStatus(e.target.value)}>{['all','active','trial','suspended','cancelled'].map(s=><option key={s}>{s}</option>)}</select></label><p>{visible.length} matching garages</p>{visible.map(g=><article key={g.garage_id} className="platformRow"><div><b>{g.name}</b><p>{g.slug} · {g.plan} · {g.status}</p></div><button className="btn ghost" onClick={()=>setSelected(g.garage_id)}>View profile</button></article>)}{detail&&<section className="platformDetail"><h3>{detail.name}</h3><p>Plan: {detail.plan} · Status: {detail.status}</p><p>Registered: {detail.created_at.slice(0,10)}</p><p>Trial ends: {detail.trial_ends_at?.slice(0,10)||'Not set'}</p><p>Read-only directory. No tenant impersonation or private records.</p></section>}</section><section className="panel"><h2>Platform operations</h2><div className="platformCards">{[['Garage administration','Read-only directory available'],['Subscriptions & licensing','Not activated'],['Feature management','Not activated'],['Release and monitoring','Not connected'],['Support & security audit','Access auditing implemented in database candidate; no audit viewer yet']].map(([t,d])=><article key={t}><b>{t}</b><p>{d}</p></article>)}</div><p>Platform roles are independent of garage memberships. Changes to tenant status, plan or privileges require separately reviewed controls.</p></section></>}
 </main>
}
