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
import SiteChrome from './site-chrome';
import PwaRegister from './pwa-register';
import type {Metadata,Viewport} from 'next';

export const metadata:Metadata={title:{default:'L.A Motors Stroud Ltd',template:'%s | L.A Motors'},description:'Automotive specialists, workshop services and quality used vehicles in Stroud.',applicationName:'Garage OS',manifest:'/manifest.webmanifest',icons:{icon:'/garage-os-icon.svg'},appleWebApp:{capable:true,title:'Garage OS',statusBarStyle:'black-translucent'},formatDetection:{telephone:true}};
export const viewport:Viewport={themeColor:'#07111A',viewportFit:'cover'};

export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body><PwaRegister/><SiteChrome>{children}</SiteChrome></body></html>
}
