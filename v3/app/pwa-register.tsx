'use client';
import {useEffect} from 'react';

export default function PwaRegister(){
 useEffect(()=>{
  if(process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1')return;
  if(!('serviceWorker' in navigator))return;
  const register=()=>navigator.serviceWorker.register('/sw.js').catch(()=>{});
  if(document.readyState==='complete')register();
  else window.addEventListener('load',register,{once:true});
 },[]);
 return null;
}
