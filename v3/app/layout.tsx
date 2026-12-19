import './globals.css';
import './dashboard.css';
import './photo.css';
import './showroom.css';
import './premium.css';
import './unified.css';
import './operations.css';
import './customer-portal.css';
import './services/services.css';
import './mobile-refinement.css';
import './quality-pass.css';
import './premium-v2.css';
import './navigation-system.css';
import './staff-shell.css';
import './home-mot.css';
import SiteChrome from './site-chrome';
import PwaRegister from './pwa-register';
import type {Metadata,Viewport} from 'next';

const preview=process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1';
export const metadata:Metadata={...(preview?{robots:{index:false,follow:false}}:{}),title:{default:preview?'Garage OS — test preview':'L.A Motors Stroud Ltd',template:preview?'%s | TEST PREVIEW':'%s | L.A Motors'},description:'Automotive specialists, workshop services and quality used vehicles in Stroud.',applicationName:'Garage OS',...(preview?{}:{manifest:'/manifest.webmanifest'}),icons:{icon:'/garage-os-icon.svg'},appleWebApp:{capable:true,title:'Garage OS',statusBarStyle:'black-translucent'},formatDetection:{telephone:true}};
export const viewport:Viewport={themeColor:'#07111A',viewportFit:'cover'};

export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body>{preview&&<div role="status" data-preview-banner="true" style={{background:'#fbbf24',color:'#111827',padding:'12px 16px',textAlign:'center',fontSize:14,fontWeight:700}}>GARAGE OS TEST PREVIEW · No live bookings, accounts or customer data. Use fictional details only. <a href="/demo" style={{color:'#111827',textDecoration:'underline',marginLeft:8}}>Open interactive staff demo →</a></div>}<PwaRegister/><SiteChrome>{children}</SiteChrome></body></html>
}
