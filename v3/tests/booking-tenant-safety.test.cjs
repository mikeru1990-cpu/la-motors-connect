// Regression tests for production booking route; no network or real database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');

const source=fs.readFileSync(path.join(__dirname,'../app/api/bookings/route.ts'),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const garage={id:'garage-test',name:'Test Garage',public_booking:true,public_showroom:true,vehicle_sourcing:true,part_exchange:true,status:'active'};
const normal={data:garage,error:null};
const enabled={data:[{id:'service-test'}],error:null};
const missing={data:null,error:{code:'PGRST205'}};

async function run(options={}){
  const writes=[];
  const results=[...(options.inserts||[{error:null}])];
  const db={from(table){
    if(table==='bookings')return {async insert(payload){writes.push(JSON.parse(JSON.stringify(payload)));return results.shift()||{error:null}}};
    const chain={select(){return chain},eq(){return chain},async maybeSingle(){return options.lookup||normal},async limit(){return options.catalogue||enabled}};
    return chain;
  }};
  const exports={};
  vm.runInNewContext(compiled,{exports,require(name){
    if(name==='next/server')return {NextResponse:{json:(body,init)=>({body,status:init?.status||200})}};
    if(name==='../../../lib/supabase')return {getSupabase:()=>db};
    throw new Error('Unexpected import: '+name);
  },console:{error(){}},Date,Intl,process:{env:{NEXT_PUBLIC_GARAGE_OS_PREVIEW:options.preview?'1':''}}});
  const body={service:'Car Keys',registration:'AB12CDE',preferred_date:'2099-01-01',customer_name:'Test User',phone:'07000000000',...options.body};
  const response=await exports.POST({json:async()=>body,headers:{get:()=>null}});
  return {status:response.status,writes,body:response.body};
}

test('tenant booking always carries garage id',async()=>{
  const r=await run({body:{garage_slug:'test-garage'}});
  assert.equal(r.status,200);assert.equal(r.writes.length,1);assert.equal(r.writes[0].garage_id,garage.id);
});
for(const code of ['42703','PGRST204']){
  test('tenant insert '+code+' never retries unscoped',async()=>{
    const r=await run({body:{garage_slug:'test-garage'},inserts:[{error:{code}}]});
    assert.equal(r.status,500);assert.equal(r.writes.length,1);assert.equal(r.writes[0].garage_id,garage.id);
  });
  test('original root route with known garage never retries unscoped '+code,async()=>{
    const r=await run({inserts:[{error:{code}}]});
    assert.equal(r.status,500);assert.equal(r.writes.length,1);assert.equal(r.writes[0].garage_id,garage.id);
  });
  test('legacy root fallback preserved '+code,async()=>{
    const r=await run({lookup:missing,inserts:[{error:{code}},{error:null}]});
    assert.equal(r.status,200);assert.equal(r.writes.length,2);assert.equal('garage_id' in r.writes[1],false);assert.equal('user_id' in r.writes[1],false);
  });
}
test('unknown garage cannot write',async()=>{
  const r=await run({body:{garage_slug:'unknown'},lookup:{data:null,error:null}});
  assert.equal(r.status,404);assert.equal(r.writes.length,0);
});
test('root garage missing from existing schema cannot write',async()=>{
  const r=await run({lookup:{data:null,error:null}});
  assert.equal(r.status,404);assert.equal(r.writes.length,0);
});
test('explicit tenant with legacy database cannot write',async()=>{
  const r=await run({body:{garage_slug:'test-garage'},lookup:missing});
  assert.equal(r.status,503);assert.equal(r.writes.length,0);
});
test('permission failure does not activate legacy mode',async()=>{
  const r=await run({lookup:{data:null,error:{code:'42501'}}});
  assert.equal(r.status,503);assert.equal(r.writes.length,0);
});
test('catalogue error fails closed',async()=>{
  const r=await run({catalogue:missing});
  assert.equal(r.status,503);assert.equal(r.writes.length,0);
});
test('disabled or unavailable service cannot write',async()=>{
  const r=await run({catalogue:{data:[],error:null}});
  assert.equal(r.status,400);assert.equal(r.writes.length,0);
});
test('garage public booking disabled cannot write',async()=>{
  const r=await run({lookup:{data:{...garage,public_booking:false},error:null}});
  assert.equal(r.status,400);assert.equal(r.writes.length,0);
});
test('sales enquiry stays assigned to tenant',async()=>{
  const r=await run({body:{garage_slug:'test-garage',service:'Vehicle Sourcing',vehicle:'Test vehicle'}});
  assert.equal(r.status,200);assert.equal(r.writes[0].garage_id,garage.id);
});

test('preview rejects all booking writes even with a configured database',async()=>{const r=await run({preview:true});assert.equal(r.status,503);assert.equal(r.writes.length,0);assert.match(r.body.error,/Test preview only/)});
