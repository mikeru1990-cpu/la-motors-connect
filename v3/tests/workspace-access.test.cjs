const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
function load(file,context={}){const exp={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../'+file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exp,...context});return exp}
const stored=new Map([['garage-os-active-garage','wrong']]);
const {getActiveStaffGarage,resolveWorkspace,workspaceCan,setActiveStaffGarage,roleCan}=load('lib/garage-os.ts',{window:{localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)}}});
const {dashboardPermissions}=load('lib/dashboard-access.ts');
const membership=(id,role='owner',status='active')=>({garage_id:id,role,active:true,garages:{id,name:id,status}});
function db(opts={}){
 const calls=[];const memberships=opts.memberships??[membership('a'),membership('b','technician')];
 return {calls,auth:{getUser:async()=>({data:{user:opts.noUser?null:{id:'user-1'}},error:null})},from(table){const chain={select(){return chain},eq(k,v){calls.push([table,k,v]);return chain},order:async()=>({data:memberships,error:opts.membershipError||null}),limit:async()=>({data:[],error:opts.garageError||null})};return chain},rpc:async(name)=>{calls.push(['rpc',name]);if(name==='is_staff')return {data:true,error:null};if(name==='set_active_garage')return {data:'b',error:null};return {data:opts.active===undefined?'a':opts.active,error:opts.rpcError||null}}};
}
test('workspace is the server-selected membership and membership query is user filtered',async()=>{const d=db({active:'b'});const r=await getActiveStaffGarage(d);assert.equal(r.garage.id,'b');assert.equal(r.membership.role,'technician');assert.ok(d.calls.some(c=>c[0]==='garage_memberships'&&c[1]==='user_id'&&c[2]==='user-1'));assert.equal(stored.get('garage-os-active-garage'),'b')});
test('unknown, suspended or failed active workspace never falls back to another garage',async()=>{for(const opts of [{active:'unknown'},{active:null},{active:'a',memberships:[membership('a','owner','suspended')]},{rpcError:{code:'42501',message:'denied'}}]){const r=await resolveWorkspace(db(opts));assert.equal(r.scope,null);assert.ok(r.error)}});
test('role restrictions apply to finance, purchasing and owner-only pages',async()=>{const d=db({active:'b'});assert.equal((await resolveWorkspace(d,'finance')).scope,null);const r=await resolveWorkspace(d,'workshop');assert.ok(r.scope);assert.equal(workspaceCan(r.scope,'parts'),true);assert.equal(workspaceCan(r.scope,'settings'),false)});
test('legacy fallback requires both tables absent, not denied, missing column or partial schema',async()=>{const absent={code:'PGRST205',message:'missing'};const ok=await resolveWorkspace(db({membershipError:absent,garageError:absent}));assert.equal(ok.scope.mode,'legacy');for(const opts of [{membershipError:absent},{membershipError:{code:'42501'},garageError:absent},{membershipError:{code:'42703'},garageError:absent},{noUser:true}]){const d=db(opts);assert.equal((await resolveWorkspace(d)).scope,null);assert.equal(d.calls.some(x=>x[1]==='is_staff'),false)}});
test('workspace switching requires server confirmation',async()=>{assert.equal((await setActiveStaffGarage(db({active:'a'}),'b')).ok,false);assert.equal((await setActiveStaffGarage(db({active:'b'}),'b')).ok,true)});
test('route registry covers finance documents, inspections and nested billing',()=>{assert.equal(dashboardPermissions('/dashboard/finance/document/invoice/x')[0],'finance');assert.equal(dashboardPermissions('/dashboard/health-check')[0],'workshop');assert.deepEqual(Array.from(dashboardPermissions('/dashboard/finance/job-billing')),['finance','workshop']);assert.equal(dashboardPermissions('/dashboard/unknown'),null)});
test('commercial foundation has no malformed single-dollar delimiters',()=>{const sql=fs.readFileSync(path.join(__dirname,'../supabase/garage-os-commercial-foundation.sql'),'utf8');assert.doesNotMatch(sql,/^\s*(?:as|do)\s+\$\s*$|^\s*(?:end\s+)?\$;\s*$/im)});

test('unknown routes, prototype names, extra segments and malformed document types fail closed',()=>{for(const p of ['/dashboard/toString','/dashboard/jobs/unknown','/dashboard/purchasing/orders/other','/dashboard/finance/document/other/id','/dashboard/finance/document/invoice','/dashboard/finance/job-billing/extra'])assert.equal(dashboardPermissions(p),null,p);assert.equal(dashboardPermissions('/dashboard/purchasing/orders')[0],'purchasing');assert.equal(dashboardPermissions('/dashboard/finance/document/quote/id')[0],'finance');assert.equal(roleCan('toString','workshop'),false);assert.equal(roleCan('owner','unknown'),false)});

test('explicit module denial applies to owner route resolution and navigation, but not other garages',async()=>{
 const a=membership('a'),b=membership('b');a.garages.feature_flags={finance:false,customers:false};
 const opts={memberships:[a,b],active:'a'};
 assert.equal((await resolveWorkspace(db(opts),'finance')).scope,null);
 const {scope}=await resolveWorkspace(db(opts),'dashboard');assert.ok(scope);
 const nav=load('lib/dashboard-navigation.ts',{require:id=>id==='./dashboard-access'?{dashboardPermissions}:{workspaceCan}});
 const links=nav.visibleNavigation(scope).flatMap(g=>g.items.map(i=>i.href));
 assert.equal(links.includes('/dashboard/finance'),false);assert.equal(links.includes('/dashboard/customers'),false);
 assert.equal(links.includes('/dashboard/jobs'),true);
 assert.ok((await resolveWorkspace(db({...opts,active:'b'}),'finance')).scope);
});
