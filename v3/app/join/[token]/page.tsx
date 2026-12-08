'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {getBrowserSupabase} from '../../../lib/supabase-browser';

type Invite={id:string;garage_id:string;email:string;role:string;status:string;expires_at:string;garages:any};
function garageName(v:any){const g=Array.isArray(v)?v[0]:v;return g?.name||'Garage OS'}
function roleName(v:string){return v.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())}

export default function JoinGarage(){
 const params=useParams<{token:string}>();const token=String(params?.token||'');const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[session,setSession]=useState<any>(null),[invite,setInvite]=useState<Invite|null>(null),[foundation,setFoundation]=useState(true),[mode,setMode]=useState<'login'|'signup'>('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[joined,setJoined]=useState(false);

 useEffect(()=>{if(!supabase){setReady(true);return}let mounted=true;supabase.auth.getSession().then(({data})=>{if(!mounted)return;setSession(data.session);if(data.session)loadInvite(data.session);else setReady(true)});const{data:l}=supabase.auth.onAuthStateChange((_event,s)=>{if(!mounted)return;setSession(s);if(s)loadInvite(s);else{setInvite(null);setReady(true)}});return()=>{mounted=false;l.subscription.unsubscribe()}},[supabase,token]);

 async function loadInvite(current:any){
  if(!supabase||!token)return;setError('');
  const{data,error}=await supabase.from('garage_invites').select('id,garage_id,email,role,status,expires_at,garages(name,slug)').eq('token',token).maybeSingle();
  if(error){if(error.code==='42P01'||/garage_invites/i.test(error.message)){setFoundation(false);setReady(true);return}setError(error.message);setReady(true);return}
  setFoundation(true);setInvite((data||null) as Invite|null);if(data)setEmail(data.email||current?.user?.email||'');setReady(true);
 }

 async function login(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');const{error}=await supabase.auth.signInWithPassword({email:email.trim(),password});setBusy(false);if(error)setError(error.message)}
 async function signup(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');const redirect=window.location.origin+'/join/'+token;const{data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:redirect,data:{name:name.trim()}}});setBusy(false);if(error){setError(error.message);return}if(!data.session)setMessage('Account created. Check your email, confirm the account, then this invite will reopen.');else setMessage('Account created. You can now accept the garage invite.')}
 async function logout(){if(supabase)await supabase.auth.signOut()}

 async function accept(){
  if(!supabase||!session?.user||!invite)return;setBusy(true);setError('');setMessage('');
  const user=session.user;const display=(user.user_metadata?.name||user.email?.split('@')[0]||'Staff').trim();
  const{error:memberError}=await supabase.from('garage_memberships').insert({garage_id:invite.garage_id,user_id:user.id,email:user.email||invite.email,display_name:display,role:invite.role,active:true});
  if(memberError&&memberError.code!=='23505'){setBusy(false);setError(memberError.message);return}
  const{error:inviteError}=await supabase.from('garage_invites').update({status:'accepted',accepted_by:user.id,accepted_at:new Date().toISOString()}).eq('id',invite.id);setBusy(false);
  if(inviteError){setError('Your garage access was created, but the invite could not be closed automatically. You can still open the staff dashboard.');setJoined(true);return}
  setJoined(true);setMessage('You have joined '+garageName(invite.garages)+'.');
 }

 if(!ready)return <main className="garageJoinPage"><section className="garageJoinCard"><p>Checking secure invite…</p></section></main>;
 if(!foundation)return <main className="garageJoinPage"><section className="garageJoinCard"><span>GARAGE OS</span><h1>Invite system not activated yet.</h1><p>The commercial foundation needs to be activated before team invites can be accepted.</p><Link href="/">Return to website</Link></section></main>;
 if(joined)return <main className="garageJoinPage"><section className="garageJoinCard success"><span>GARAGE OS TEAM</span><div className="bookingSuccessMark">✓</div><h1>Workspace access ready.</h1><p>{message||'Your staff membership is active.'}</p><Link className="garageJoinPrimary" href="/dashboard">Open Staff Dashboard →</Link></section></main>;

 if(!session)return <main className="garageJoinPage"><section className="garageJoinIntro"><span>SECURE GARAGE INVITE</span><h1>Join your Garage OS team.</h1><p>Use your own account. Staff passwords are never shared between team members.</p><div><b>1</b><span>Sign in or create your account</span></div><div><b>2</b><span>The invite email is verified against your signed-in account</span></div><div><b>3</b><span>Your role is added only to the invited garage</span></div></section><form className="garageJoinCard" onSubmit={mode==='login'?login:signup}><span>{mode==='login'?'STAFF SIGN IN':'CREATE STAFF ACCOUNT'}</span><h2>{mode==='login'?'Open your invite':'Create your own login'}</h2>{mode==='signup'&&<label>YOUR NAME<input required value={name} onChange={e=>setName(e.target.value)}/></label>}<label>INVITED EMAIL<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><label>PASSWORD<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='login'?'current-password':'new-password'}/></label>{error&&<p className="formError">{error}</p>}{message&&<p className="formNotice">{message}</p>}<button className="garageJoinPrimary" disabled={busy}>{busy?'Working…':mode==='login'?'Sign In to Invite':'Create Account'}</button><button type="button" className="garageJoinSwitch" onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');setMessage('')}}>{mode==='login'?'Need an account? Create one':'Already registered? Sign in'}</button></form></main>;

 if(!invite)return <main className="garageJoinPage"><section className="garageJoinCard"><span>GARAGE OS INVITE</span><h1>This invite isn’t available for {session.user.email}.</h1><p>It may have expired, already been used, or been sent to a different email address.</p><button className="garageJoinSwitch" onClick={logout}>Sign out and use another account</button><Link href="/">Return to website</Link></section></main>;

 return <main className="garageJoinPage"><section className="garageJoinIntro"><span>INVITED TO</span><h1>{garageName(invite.garages)}</h1><p>Your account matches this secure invite.</p><div><b>ROLE</b><span>{roleName(invite.role)}</span></div><div><b>EMAIL</b><span>{invite.email}</span></div><div><b>EXPIRES</b><span>{new Date(invite.expires_at).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}</span></div></section><section className="garageJoinCard"><span>READY TO JOIN</span><h2>Connect this account to the garage?</h2><p>This gives your signed-in account access only to the workspace and permissions assigned by the garage owner.</p>{error&&<p className="formError">{error}</p>}{message&&<p className="formNotice">{message}</p>}<button className="garageJoinPrimary" disabled={busy} onClick={accept}>{busy?'Joining…':'Accept Invite →'}</button><button className="garageJoinSwitch" onClick={logout}>Use a different account</button></section></main>
}
