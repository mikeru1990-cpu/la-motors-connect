// CI only: fail closed if any required check for this exact revision is missing or fails.
const required=['garage-os-313-validation.yml','garage-os-database-validation.yml','garage-os-browser-validation.yml','garage-os-release-validation.yml'];
function gate(sha,runs){
 return required.map(name=>{
  const path='.github/workflows/'+name;
  const r=runs.filter(r=>r.head_sha===sha&&typeof r.path==='string'&&r.path.split('@')[0]===path).sort((a,b)=>b.created_at.localeCompare(a.created_at)||(b.run_attempt||0)-(a.run_attempt||0)||b.id-a.id)[0];
  return {name,status:r?(r.status==='completed'?r.conclusion||'unknown':r.status):'missing'};
 })
}
async function main(){
 const {GITHUB_SHA:sha,GITHUB_TOKEN:token,GITHUB_REPOSITORY:repo,GITHUB_REF:ref}=process.env;
 if(!/^[0-9a-f]{40}$/.test(sha||'')||!token||repo!=='mikeru1990-cpu/la-motors-connect'||ref!=='refs/heads/garage-os-313-tenant-safety')throw Error('Release gate environment invalid');
 const url='https://api.github.com/repos/'+repo+'/actions/runs?head_sha='+sha+'&branch=garage-os-313-tenant-safety&per_page=100';
 for(let attempt=0;attempt<24;attempt++){
  const r=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','User-Agent':'Garage-OS-staging-release-gate'},signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error('Release validation API unavailable: HTTP '+r.status);
  const data=await r.json();if(!Array.isArray(data.workflow_runs))throw Error('Invalid release validation response');
  const status=gate(sha,data.workflow_runs);console.log(JSON.stringify(status));
  if(status.every(x=>x.status==='success'))return;
  if(status.some(x=>['failure','cancelled','timed_out','action_required','skipped','neutral','stale','startup_failure','unknown'].includes(x.status)))throw Error('Required validation did not pass');
  await new Promise(resolve=>setTimeout(resolve,10000));
 }
 throw Error('Required validation not completed for exact revision; no deployment');
}
module.exports={gate,required};if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
