import {createClient} from '@supabase/supabase-js';

export function getSupabase(accessToken?:string){
  if(process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1')return null;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)return null;
  return createClient(url,key,{
    global:accessToken?{headers:{Authorization:`Bearer ${accessToken}`}}:undefined,
    auth:{persistSession:false,autoRefreshToken:false}
  });
}
