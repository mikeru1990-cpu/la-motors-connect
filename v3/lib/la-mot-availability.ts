// Compatibility presentation for L.A Motors' confirmed MOT launch only.
// Do not change service workflow keys, actual prices or visibility/booking flags.
export const LA_MOT_SLUG='la-motors-stroud';
export const motDescription='MOTs are now available. Request your preferred date and the garage will contact you to confirm your appointment.';
export const motPrice=(value:string|null|undefined)=>!value?.trim()||/^coming soon$/i.test(value.trim())?'Price on request':value;
export function currentLaMot<T extends {code:string;description:string;price_label:string;secondary_label?:string;cta_label?:string}>(service:T,slug:string,bookable=true):T{
 if(slug!==LA_MOT_SLUG||service.code.toUpperCase()!=='MOT')return service;
 return {...service,description:/MOT testing is planned|register for future MOT bookings|coming soon|contact you when bookings open/i.test(service.description)?(bookable?motDescription:'MOTs are now available. Contact the garage to arrange your appointment.'):service.description,price_label:motPrice(service.price_label),secondary_label:/register interest|coming soon/i.test(service.secondary_label||'')?(bookable?'Now taking MOT bookings':'Contact the garage'):service.secondary_label,cta_label:/register interest|coming soon/i.test(service.cta_label||'')?(bookable?'Book Your MOT':'Contact the garage'):service.cta_label};
}
export const legacyMot={code:'MOT',booking_value:'MOT Interest',description:motDescription,price_label:'Price on request',secondary_label:'Now taking MOT bookings',cta_label:'Book Your MOT',online_booking:true};
export const missingMotSchema=(code?:string)=>['42P01','42703','PGRST204','PGRST205'].includes(code||'');
