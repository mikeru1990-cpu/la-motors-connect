'use client';
import {useEffect,useRef,useState,useMemo,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import Link from 'next/link';
import {getBrowserSupabase} from '../../lib/supabase-browser';
import {visibleNavigation,primaryNavigation,currentNavigation,type NavItem} from '../../lib/dashboard-navigation';
import type {Workspace} from '../../lib/garage-os';
import WorkspaceSwitcher from './workspace-switcher';

const paths:Record<string,string>={
 home:'M3 10 12 3l9 7v10h-6v-6H9v6H3z',calendar:'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4',wrench:'M14 4a5 5 0 0 0-6 6L3 15a3 3 0 0 0 4 4l5-5a5 5 0 0 0 7-6l-3 3-3-3z',money:'M4 4h16v16H4z M15 8h-3a3 3 0 0 0-3 3v5 M7 16h9 M7 12h7',bell:'M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3z M10 21h4',users:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-2a8 8 0 0 1 16 0v2',box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',tag:'M3 3h9l9 9-9 9-9-9z M7 7h.1',car:'M4 10l2-6h12l2 6 M3 10h18v7H3z M5 17v3 M19 17v3 M7 13h1 M16 13h1',inbox:'M4 4h16l2 11v5H2v-5z M2 15h6l2 3h4l2-3h6',camera:'M3 6h5l2-3h4l2 3h5v15H3z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',checklist:'M9 5h12 M9 12h12 M9 19h12 M3 5l1 1 2-3 M3 12l1 1 2-3 M3 19l1 1 2-3',calculator:'M5 3h14v18H5z M8 7h8 M8 12h1 M15 12h1 M8 16h1 M15 16h1',chart:'M3 3v18h18 M7 16v-5 M12 16V8 M17 16V5',download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',clipboard:'M8 5H4v16h16V5h-4 M8 3h8v5H8z M8 12h8 M8 16h8',settings:'M12 3l3 3 4 1 1 4-1 4-4 1-3 4-3-4-4-1-1-4 1-4 4-1z M12 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',more:'M4 6h16 M4 12h16 M4 18h16'};
function Glyph({name}:{name:string}){return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.more}/></svg>}
export default function StaffShell({scope,children}:{scope:Workspace;children:ReactNode}){
 const pathname=usePathname(),db=useMemo(()=>getBrowserSupabase(),[]);
 const groups=visibleNavigation(scope),all=groups.flatMap(g=>g.items),primary=primaryNavigation(scope),active=currentNavigation(pathname,all);
 const dialog=useRef<HTMLDialogElement>(null),moreButton=useRef<HTMLButtonElement>(null);
 const [menuOpen,setMenuOpen]=useState(false),[signingOut,setSigningOut]=useState(false),[error,setError]=useState('');
 const name=scope.garage?.name||'L.A Motors';
 useEffect(()=>{if(dialog.current?.open)dialog.current.close();setMenuOpen(false)},[pathname]);
 function openMenu(){if(dialog.current&&!dialog.current.open){dialog.current.showModal();setMenuOpen(true)}}
 function closeMenu(){dialog.current?.close();setMenuOpen(false)}
 async function signOut(){if(!db||signingOut)return;setSigningOut(true);setError('');try{const r=await db.auth.signOut();if(r.error)throw Error(r.error.message);window.location.assign('/dashboard')}catch(e){setError(e instanceof Error?e.message:'Sign out failed');setSigningOut(false)}}
 function navLink(i:NavItem,mobile=false){const selected=active===i.href;return <Link key={i.href} href={i.href} className={selected?'gosNavActive':''} aria-current={selected?'page':undefined} onClick={()=>{if(dialog.current?.open)closeMenu()}}><Glyph name={i.icon}/><span>{mobile?i.short:i.label}</span></Link>}
 function menu(){return <>{groups.map(g=><section className="gosNavGroup" key={g.label}><h2>{g.label}</h2>{g.items.map(i=>navLink(i))}</section>)}<div className="gosNavGroup"><button className="gosSignOut" type="button" disabled={signingOut} onClick={signOut}>{signingOut?'Signing out…':'Sign out'}</button>{error&&<p role="alert">{error}</p>}</div></>}
 return <div className="gosStaffShell"><a href="#gos-main-content" className="gosSkip">Skip to page content</a>
 <aside className="gosDesktopSide"><div className="gosBrand"><b>GOS</b><div><strong>Garage OS</strong><small>{name}</small></div></div><WorkspaceSwitcher/><nav aria-label="Staff modules">{menu()}</nav></aside>
 <div className="gosStaffMain"><header className="gosMobileHead"><Link href="/dashboard" className="gosBrand"><b>GOS</b><div><strong>Garage OS</strong><small>{name}</small></div></Link><span className="gosRole">{scope.role.replaceAll('_',' ')}</span></header><div id="gos-main-content" tabIndex={-1} className="gosStaffContent">{children}</div></div>
 <nav className="gosBottomNav" aria-label="Staff mobile navigation" style={{gridTemplateColumns:'repeat('+(primary.length+1)+', minmax(0,1fr))'}}>{primary.map(i=>navLink(i,true))}<button ref={moreButton} className={menuOpen||!!active&&!primary.some(i=>i.href===active)?'gosNavActive':''} aria-haspopup="dialog" aria-expanded={menuOpen} onClick={openMenu}><Glyph name="more"/><span>More</span></button></nav>
 <dialog ref={dialog} className="gosMoreDialog" aria-label="All staff modules" onClose={()=>{setMenuOpen(false);moreButton.current?.focus()}}><div className="gosDialogHeader"><div className="gosBrand"><b>GOS</b><div><strong>{name}</strong><small>All staff modules</small></div></div><button type="button" onClick={closeMenu} aria-label="Close menu">×</button></div><WorkspaceSwitcher/><nav aria-label="All staff modules">{menu()}</nav></dialog>
 </div>
}
