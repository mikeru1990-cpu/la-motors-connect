import type {MetadataRoute} from 'next';

export default function manifest():MetadataRoute.Manifest{
 return {
  name:'Garage OS',
  short_name:'Garage OS',
  description:'Workshop, customers, vehicle sales, finance, stock and follow-up in one garage operating system.',
  start_url:'/',
  display:'standalone',
  background_color:'#07111A',
  theme_color:'#07111A',
  orientation:'portrait',
  categories:['business','productivity','automotive'],
  icons:[
   {src:'/garage-os-icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'},
   {src:'/garage-os-icon.svg',sizes:'any',type:'image/svg+xml',purpose:'maskable'}
  ]
 };
}
