export const healthItems=[['tyres','Tyres & wheels'],['brakes','Brakes'],['steering','Steering'],['suspension','Suspension'],['lights','Exterior lights'],['fluids','Fluid levels & leaks'],['battery','Battery & charging'],['exhaust','Exhaust'],['visibility','Glass, wipers & visibility'],['warning_lights','Dashboard warning lights']] as const;
export type HealthKey=typeof healthItems[number][0];
export type HealthRating='unchecked'|'green'|'amber'|'red'|'not_applicable';
export type HealthItems=Record<HealthKey,{rating:HealthRating;notes:string}>;
export const ratingLabels:Record<HealthRating,string>={unchecked:'Not checked',green:'Satisfactory',amber:'Attention advised',red:'Urgent attention',not_applicable:'Not applicable'};
export function blankHealthItems():HealthItems{return Object.fromEntries(healthItems.map(([key])=>[key,{rating:'unchecked',notes:''}])) as HealthItems}
export function healthSummary(items:HealthItems){const summary={unchecked:0,green:0,amber:0,red:0,not_applicable:0};for(const [key] of healthItems){const rating=items[key]?.rating||'unchecked';summary[rating]++}return summary}
export function completionIssues(items:HealthItems):string[]{return healthItems.flatMap(([key,label])=>{const item=items[key];if(!item||item.rating==='unchecked')return [label+': not checked'];if(['red','amber','not_applicable'].includes(item.rating)&&!item.notes.trim())return [label+': explanation required'];return []})}
