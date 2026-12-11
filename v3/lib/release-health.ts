export const repo='mikeru1990-cpu/la-motors-connect';
export const reviewBranch='garage-os-313-tenant-safety';
export const liveUrl='https://la-motors-connect-v3.mikeru1990.workers.dev/';
export const stagingUrl='https://la-motors-connect-staging.mikeru1990.workers.dev/';
export const requiredChecks=[
 {path:'.github/workflows/garage-os-313-validation.yml',label:'Application validation'},
 {path:'.github/workflows/garage-os-database-validation.yml',label:'Database integration'},
 {path:'.github/workflows/garage-os-browser-validation.yml',label:'Browser smoke'},
 {path:'.github/workflows/garage-os-release-validation.yml',label:'Packaging and dependency security'},
 {path:'.github/workflows/garage-os-staging.yml',label:'Staging deployment'}
] as const;
export type Run={id:number;path:string;head_sha:string;status:string;conclusion:string|null;created_at:string;run_attempt?:number};
export function shaValid(s:unknown):s is string{return typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)}
export function releaseIdentity(){
 const sha=process.env.NEXT_PUBLIC_GARAGE_OS_RELEASE_SHA;
 const run=process.env.NEXT_PUBLIC_GARAGE_OS_RELEASE_RUN;
 return {environment:process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1'?'staging':'production',sha:shaValid(sha)?sha:null,run:run&&/^\d+$/.test(run)?run:null,database:process.env.NEXT_PUBLIC_GARAGE_OS_PREVIEW==='1'?'intentionally disconnected':'not checked'};
}
export function exactChecks(sha:string,runs:Run[]){return requiredChecks.map(c=>{
 const r=runs.filter(r=>r.head_sha===sha&&typeof r.path==='string'&&r.path.split('@')[0]===c.path&&Number.isSafeInteger(r.id)&&r.id>0).sort((a,b)=>b.created_at.localeCompare(a.created_at)||(b.run_attempt||0)-(a.run_attempt||0)||b.id-a.id)[0];
 return {label:c.label,status:r?(r.status==='completed'?r.conclusion||'unknown':r.status):'not reported',runId:r?.id??null}
})}
export function deploymentRun(runs:Run[]){const r=runs.filter(r=>typeof r.path==='string'&&r.path.split('@')[0]==='.github/workflows/deploy-cloudflare.yml'&&r.status==='completed'&&r.conclusion==='success'&&shaValid(r.head_sha)&&Number.isSafeInteger(r.id)&&r.id>0).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id-a.id)[0];return r?{sha:r.head_sha,runId:r.id,recordedAt:r.created_at}:null}
