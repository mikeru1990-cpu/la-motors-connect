import {NextResponse} from 'next/server';
import {repo,reviewBranch,liveUrl,shaValid,exactChecks,deploymentRun,releaseIdentity,type Run} from '../../../../lib/release-health';
export const dynamic='force-dynamic';
const base='https://api.github.com/repos/'+repo;
async function github(path:string){
 const r=await fetch(base+path,{headers:{Accept:'application/vnd.github+json','User-Agent':'Garage-OS-release-monitor'},cache:'no-store',signal:AbortSignal.timeout(7000),redirect:'error'});
 if(!r.ok)throw Error('GitHub unavailable');return r.json()
}
async function review(){
 const b=await github('/branches/'+reviewBranch);const sha=b?.commit?.sha;if(!shaValid(sha))throw Error('Invalid branch identity');
 const data=await github('/actions/runs?head_sha='+sha+'&branch='+reviewBranch+'&per_page=100');
 if(!Array.isArray(data.workflow_runs))throw Error('Invalid run response');
 return {sha,checks:exactChecks(sha,data.workflow_runs as Run[])};
}
async function production(){
 const data=await github('/actions/workflows/deploy-cloudflare.yml/runs?branch=main&status=success&per_page=20');
 if(!Array.isArray(data.workflow_runs))throw Error('Invalid deployment response');return deploymentRun(data.workflow_runs as Run[])
}
async function probe(){const start=Date.now();try{const r=await fetch(liveUrl,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(7000)});const result={status:r.ok?'reachable':'http error',http:r.status,elapsedMs:Date.now()-start};await r.body?.cancel();return result}catch{return {status:'check unavailable',http:null,elapsedMs:null}}}
export async function GET(){
 // Fixed public endpoints only. No tokens, arbitrary URLs, tenant records or logs.
 const [dev,prod,health]=await Promise.allSettled([review(),production(),probe()]);
 return NextResponse.json({checkedAt:new Date().toISOString(),running:releaseIdentity(),development:dev.status==='fulfilled'?dev.value:null,productionDeployment:prod.status==='fulfilled'?prod.value:null,productionHttp:health.status==='fulfilled'?health.value:null},{headers:{'Cache-Control':'no-store, max-age=0'}});
}
