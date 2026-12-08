'use client';
import Link from 'next/link';

export default function Offline(){
 return <main className="offlinePage"><section><span>GARAGE OS</span><h1>You’re offline.</h1><p>The live garage data needs a connection. Reconnect and try again; no data has been changed.</p><div><button onClick={()=>window.location.reload()}>Try Again</button><Link href="/">Home</Link></div></section></main>
}
