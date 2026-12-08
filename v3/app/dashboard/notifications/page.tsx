'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {getBrowserSupabase} from '../../../lib/supabase-browser';
import {getActiveStaffGarage,roleCan,type GarageProfile,type GarageMembership} from '../../../lib/garage-os';

type Notice={id:string;garage_id:string;audience:string;kind:string;title:string;body:string;link:string|null;source_type:string|null;source_id:string|null;created_at:string};
type ReadRow={notification_id:string;read_at:string};
function ago(v:string){const ms=Date.now()-new Date(v).getTime(),m=Math.max(0,Math.floor(ms/60000));if(m<1)return 'Just now';if(m<60)return m+'m ago';const h=Math.floor(m/60);if(h<24)return h+'h ago';const d=Math.floor(h/24);return d+'d ago'}

export default function Notifications(){
 const supabase=useMemo(()=>getBrowserSupabase(),[]);
 const[ready,setReady]=useState(false),[garage,setGarage]=useState<GarageProfile|null>(null),[membership,setMembership]=useState<GarageMembership|null>(null),[items,setItems]=useState<Notice[]>([]),[reads,setReads]=useState<Set<string>>(new Set()),[available,setAvailable]=useState(true),[filter,setFilter]=useState('all'),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pushState,setPushState]=useState<'unknown'|'enabled'|'blocked'|'unsupported'>('unknown');
 const allowed=roleCan(membership?.role,'dashboard');

 useEffect(()=>{(async()=>{if(!supabase){setReady(true);return}const{data:{session}}=await supabase.auth.getSession();if(!session){setReady(true);return}const base=await getActiveStaffGarage(supabase);setGarage(base.garage);setMembership(base.membership);if(base.membership&&roleCan(base.membership.role,'dashboard'))await load();detectPush();setReady(true)})()},[supabase]);

 function detectPush(){if(typeof window==='undefined'||!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window)){setPushState('unsupported');return}if(Notification.permission==='denied')setPushState('blocked');else if(Notification.permission==='granted')setPushState('enabled');else setPushState('unknown')}

 async function load(){
  if(!supabase)return;setError('');setMessage('');
  const{data,error}=await supabase.from('garage_notifications').select('*').eq('audience','staff').order('created_at',{ascending:false}).limit(150);
  if(error){if(error.code==='42P01'||/garage_notifications/i.test(error.message)){setAvailable(false);return}setError(error.message);return}
  setAvailable(true);const rows=(data||[]) as Notice[];setItems(rows);
  if(rows.length){const ids=rows.map(n=>n.id);const r=await supabase.from('garage_notification_reads').select('notification_id,read_at').in('notification_id',ids);if(!r.error)setReads(new Set(((r.data||[]) as ReadRow[]).map(x=>x.notification_id)))}
 }

 async function mark(id:string){if(!supabase||reads.has(id))return;const{data:{user}}=await supabase.auth.getUser();if(!user)return;const{error}=await supabase.from('garage_notification_reads').upsert({notification_id:id,user_id:user.id},{onConflict:'notification_id,user_id'});if(error)return setError(error.message);setReads(v=>new Set([...v,id]))}
 async function markAll(){if(!supabase)return;setBusy(true);const{data:{user}}=await supabase.auth.getUser();if(!user){setBusy(false);return}const unread=items.filter(n=>!reads.has(n.id)).map(n=>({notification_id:n.id,user_id:user.id}));if(unread.length){const{error}=await supabase.from('garage_notification_reads').upsert(unread,{onConflict:'notification_id,user_id'});if(error){setBusy(false);return setError(error.message)}}setReads(new Set(items.map(n=>n.id)));setBusy(false);setMessage('All notifications marked read.')}

 function vapidKey(value:string){const padding='='.repeat((4-value.length%4)%4),base64=(value+padding).replace(/-/g,'+').replace(/_/g,'/'),raw=atob(base64);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
 async function enablePush(){
  if(!supabase||pushState==='unsupported')return;const key=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;if(!key){setMessage('In-app notifications are active. Device push delivery will be enabled when the production push key is connected.');return}
  setBusy(true);setError('');try{const permission=await Notification.requestPermission();if(permission!=='granted'){setPushState(permission==='denied'?'blocked':'unknown');setBusy(false);return}const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vapidKey(key)});const json=sub.toJSON(),{data:{user}}=await supabase.auth.getUser();if(!user)throw new Error('Session expired');const payload={user_id:user.id,garage_id:garage?.id||null,endpoint:sub.endpoint,p256dh:json.keys?.p256dh||'',auth_key:json.keys?.auth||'',user_agent:navigator.userAgent,active:true};const{error}=await supabase.from('push_subscriptions').upsert(payload,{onConflict:'endpoint'});if(error)throw error;setPushState('enabled');setMessage('Device alerts enabled for this account.')}catch(e:any){setError(e?.message||'Could not enable device alerts.')}finally{setBusy(false)}
 }

 const kinds=Array.from(new Set(items.map(n=>n.kind)));const shown=items.filter(n=>filter==='all'||filter==='unread'?!reads.has(n.id):n.kind===filter);const unread=items.filter(n=>!reads.has(n.id)).length;
 if(!ready)return <main className="dashLoading">Loading notifications…</main>;
 if(!membership||!allowed)return <main className="dashLogin"><div className="customerCard"><h1>Staff access required</h1><Link className="customerPrimary" href="/dashboard">Back to Dashboard</Link></div></main>;

 return <main className="notificationsPage"><header className="workshopJobsTop"><div><Link href="/dashboard">← Today</Link><span className="premiumEyebrow">Garage OS · Alerts</span><h1>Notifications</h1><p>{garage?.name||'Garage'} · bookings, sales and operational updates in one queue.</p></div><div><button onClick={load}>↻ Refresh</button><button onClick={enablePush}>{pushState==='enabled'?'Device Alerts On':pushState==='blocked'?'Alerts Blocked':'Enable Device Alerts'}</button></div></header><div className="notificationsShell">{message&&<div className="workshopNotice">{message}</div>}{error&&<div className="workshopNotice error">{error}</div>}
 {!available&&<section className="garageSettingsActivation"><b>Notification foundation activation needed.</b><span>The notification centre is built, but event tables are part of the Garage OS commercial foundation.</span><code>v3/supabase/garage-os-commercial-foundation.sql</code></section>}
 <section className="notificationStats"><article className={unread?'alert':''}><small>UNREAD</small><b>{unread}</b><span>need your attention</span></article><article><small>TOTAL</small><b>{items.length}</b><span>recent events</span></article><article><small>DEVICE</small><b>{pushState==='enabled'?'ON':pushState==='blocked'?'BLOCKED':'IN-APP'}</b><span>{pushState==='enabled'?'push subscription active':'notification centre active'}</span></article></section>
 <section className="notificationToolbar"><div><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All</button><button className={filter==='unread'?'active':''} onClick={()=>setFilter('unread')}>Unread {unread}</button>{kinds.map(k=><button key={k} className={filter===k?'active':''} onClick={()=>setFilter(k)}>{k}</button>)}</div><button disabled={busy||unread===0} onClick={markAll}>Mark all read</button></section>
 <section className="notificationList">{shown.length===0?<div className="notificationEmpty"><b>Nothing in this view.</b><span>New bookings, sales enquiries and system events will appear here.</span></div>:shown.map(n=><article key={n.id} className={reads.has(n.id)?'read':'unread'} onClick={()=>mark(n.id)}><i className={'notificationKind kind-'+n.kind}>{n.kind==='sales'?'◇':n.kind==='booking'?'✉':n.kind==='finance'?'£':n.kind==='job'?'🔧':'●'}</i><div><div className="notificationTitle"><b>{n.title}</b><time>{ago(n.created_at)}</time></div><p>{n.body}</p><span>{n.kind}</span></div>{n.link?<Link href={n.link} onClick={()=>mark(n.id)}>Open →</Link>:<em>{reads.has(n.id)?'Read':'New'}</em>}</article>)}</section>
 </div><nav className="ownerMobileNav"><Link href="/dashboard"><b>⌂</b><span>Today</span></Link><Link href="/dashboard/notifications"><b>●</b><span>Alerts</span></Link><Link href="/dashboard/jobs"><b>🔧</b><span>Jobs</span></Link><Link href="/dashboard/sales"><b>◇</b><span>Sales</span></Link><Link href="/dashboard/settings"><b>⚙</b><span>Settings</span></Link></nav></main>
}
