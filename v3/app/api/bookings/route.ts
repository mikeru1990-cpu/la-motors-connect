import {NextResponse} from 'next/server';
import {getSupabase} from '../../../lib/supabase';

const legacyServices=new Set(['Car Keys','Air-Con','Diagnostics','Servicing & Repairs','MOT Interest']);
const salesServices=new Set(['Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation']);
// Compatibility is only for the original unscoped L.A Motors website, never a tenant route.
function isMissingSchema(code?:string){return ['42P01','42703','PGRST204','PGRST205'].includes(code||'')}
function londonToday(){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';return `${get('year')}-${get('month')}-${get('day')}`}
function text(value:unknown,max:number){return String(value??'').trim().slice(0,max)}

export async function POST(request:Request){
  if(process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1')return NextResponse.json({ok:false,error:'Test preview only. No booking has been sent or saved.'},{status:503});
  try{
    const body=await request.json();
    const service=text(body.service,80),registration=text(body.registration,24).toUpperCase(),preferredDate=text(body.preferred_date,10),customerName=text(body.customer_name,120),phone=text(body.phone,40),vehicle=text(body.vehicle,160),notes=text(body.notes,2000),garageSlug=text(body.garage_slug,64);
    if(!service||!registration||!preferredDate||!customerName||!phone)return NextResponse.json({ok:false,error:'Please complete all required booking details.'},{status:400});
    if(!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate))return NextResponse.json({ok:false,error:'Please choose a valid preferred date.'},{status:400});
    if(preferredDate<londonToday())return NextResponse.json({ok:false,error:'Please choose today or a future date.'},{status:400});
    if(customerName.length<2)return NextResponse.json({ok:false,error:'Please enter your name.'},{status:400});
    if(phone.replace(/\D/g,'').length<7)return NextResponse.json({ok:false,error:'Please enter a valid contact number.'},{status:400});
    if(service!=='Vehicle Viewing'&&registration.length<5)return NextResponse.json({ok:false,error:'Please enter a valid vehicle registration.'},{status:400});
    if(service==='Vehicle Viewing'&&!vehicle)return NextResponse.json({ok:false,error:'Please select or enter the vehicle you want to view.'},{status:400});
    if(service==='Vehicle Sourcing'&&!vehicle)return NextResponse.json({ok:false,error:'Please tell us what type of vehicle you are looking for.'},{status:400});

    const anon=getSupabase();
    if(!anon)return NextResponse.json({ok:false,error:'Booking service is temporarily unavailable. Please call Liam on 07484 770941.'},{status:503});

    const targetGarage=garageSlug||'la-motors-stroud';
    const garageLookup=await anon.from('garages').select('id,name,phone,public_booking,public_showroom,vehicle_sourcing,part_exchange,status').eq('slug',targetGarage).eq('status','active').maybeSingle();
    const legacyMode=!garageSlug&&!!garageLookup.error&&isMissingSchema(garageLookup.error.code);
    if(garageLookup.error&&!legacyMode)return NextResponse.json({ok:false,error:'This garage workspace is not available yet.'},{status:503});
    if(!garageLookup.error&&!garageLookup.data)return NextResponse.json({ok:false,error:'This garage could not be found or is not currently accepting enquiries.'},{status:404});
    const garage=garageLookup.data as any;
    const garageId=garage?.id||null;

    let validService=salesServices.has(service);
    if(garageId&&!salesServices.has(service)){
      const configured=await anon.from('garage_services').select('id').eq('garage_id',garageId).eq('booking_value',service).eq('enabled',true).eq('online_booking',true).limit(1);
      if(!configured.error&&configured.data?.length)validService=true;
      else if(configured.error)return NextResponse.json({ok:false,error:'This garage service catalogue is temporarily unavailable.'},{status:503});
    }else if(legacyMode&&legacyServices.has(service)){
      validService=true;
    }
    if(!validService)return NextResponse.json({ok:false,error:'Please choose a valid service from this garage.'},{status:400});

    if(garage){
      const enabled=(salesServices.has(service)?((service==='Vehicle Viewing'&&garage.public_showroom)||(service==='Vehicle Sourcing'&&garage.vehicle_sourcing)||(service==='Part Exchange Valuation'&&garage.part_exchange)):garage.public_booking);
      if(!enabled)return NextResponse.json({ok:false,error:'This enquiry type is not currently enabled by '+garage.name+'.'},{status:400});
    }

    const authHeader=request.headers.get('authorization')||'';
    const token=authHeader.startsWith('Bearer ')?authHeader.slice(7).trim():'';
    let userId:string|null=null;
    let supabase=anon;
    if(token){
      const{data,error}=await anon.auth.getUser(token);
      if(!error&&data.user){
        userId=data.user.id;
        const authed=getSupabase(token);
        if(authed)supabase=authed;
      }
    }

    const payload={service,registration,vehicle,preferred_date:preferredDate,customer_name:customerName,phone,notes,status:'pending',user_id:userId,...(garageId?{garage_id:garageId}:{})};
    let result=await supabase.from('bookings').insert(payload);
    if(legacyMode&&!garageId&&(result.error?.code==='42703'||result.error?.code==='PGRST204')){
      const legacy={service,registration,vehicle,preferred_date:preferredDate,customer_name:customerName,phone,notes,status:'pending'};
      result=await anon.from('bookings').insert(legacy);
    }
    if(result.error){
      console.error('Booking insert failed',{code:result.error.code,message:result.error.message,details:result.error.details,hint:result.error.hint});
      const policy=result.error.code==='42501';
      const contact=garage?.phone?' Please call '+garage.phone+'.':' Please contact the garage directly.';
      return NextResponse.json({ok:false,error:policy?'Online booking permission needs refreshing.'+contact:'We could not save the request just now. Please try again.'+contact,code:result.error.code},{status:500});
    }
    return NextResponse.json({ok:true,message:'Booking request received.',linkedToGarage:!!userId,garageName:garage?.name||'L.A Motors'});
  }catch(error){
    console.error('Booking request failed',error);
    return NextResponse.json({ok:false,error:'We could not send that request. Please try again or contact the garage directly.'},{status:400});
  }
}
