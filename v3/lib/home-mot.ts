export type HomeMot={booking_value:string;price_label:string;enabled:boolean;online_booking:boolean};
export const legacyMot:HomeMot={booking_value:'MOT Interest',price_label:'Price on request',enabled:true,online_booking:true};
export function homeMot(service:HomeMot|null|undefined,publicBooking:boolean){
 if(!publicBooking||!service?.enabled||!service.online_booking||!service.booking_value.trim())return null;
 const label=service.price_label?.trim();
 return {...service,price_label:!label||/^coming soon$/i.test(label)?'Price on request':label};
}
export function motBookingUrl(service:HomeMot,slug?:string){return '/booking?'+(slug?'garage='+encodeURIComponent(slug)+'&':'')+'service='+encodeURIComponent(service.booking_value)}
