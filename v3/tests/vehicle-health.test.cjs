const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const exportsObject={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/vehicle-health.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsObject});
const {healthItems,blankHealthItems,healthSummary,completionIssues}=exportsObject;
function allGreen(){const items=blankHealthItems();for(const [k] of healthItems)items[k].rating='green';return items}
test('all ten inspection items start unchecked, with no implied pass',()=>{const items=blankHealthItems();assert.equal(healthItems.length,10);assert.equal(healthSummary(items).unchecked,10);assert.equal(healthSummary(items).green,0);assert.equal(completionIssues(items).length,10)});
test('blank checklists do not share mutable state',()=>{const a=blankHealthItems(),b=blankHealthItems();a.tyres.rating='red';assert.equal(b.tyres.rating,'unchecked')});
test('fully checked satisfactory inspection can be finalised',()=>{assert.equal(completionIssues(allGreen()).length,0)});
test('amber red and not applicable require explanations',()=>{for(const rating of ['amber','red','not_applicable']){const items=allGreen();items.tyres={rating,notes:'  '};assert.equal(completionIssues(items).length,1);items.tyres.notes='Recorded observation';assert.equal(completionIssues(items).length,0)}});
test('summary separates urgency and unchecked items',()=>{const items=allGreen();items.tyres.rating='red';items.brakes.rating='amber';items.steering.rating='unchecked';items.battery.rating='not_applicable';const s=healthSummary(items);assert.equal(s.red,1);assert.equal(s.amber,1);assert.equal(s.unchecked,1);assert.equal(s.not_applicable,1);assert.equal(s.green,6)});
const sql=fs.readFileSync(path.join(__dirname,'../supabase/vehicle-health-checks.sql'),'utf8');
test('schema enforces tenant-linked jobs and private access',()=>{assert.match(sql,/foreign key \(job_id,garage_id\) references public\.job_cards\(id,garage_id\)/);assert.match(sql,/alter table public\.vehicle_health_checks enable row level security/);assert.match(sql,/revoke all on public\.vehicle_health_checks from public,anon,authenticated/);assert.doesNotMatch(sql,/grant .* to anon/);assert.match(sql,/garage_id=private\.active_garage_id\(\) and private\.has_garage_permission\(garage_id,'workshop'\)/)});
test('completion guard locks history and stamps authenticated actor',()=>{assert.match(sql,/old\.status='completed'/);assert.match(sql,/new\.completed_by := auth\.uid\(\)/);assert.match(sql,/new\.created_by := auth\.uid\(\)/);assert.match(sql,/new\.job_id is distinct from old\.job_id/);assert.match(sql,/grant select,insert,update on public\.vehicle_health_checks to authenticated/)});
test('database validates completion and allows only one draft per job',()=>{assert.match(sql,/check \(private\.valid_vehicle_health_items\(items,status='completed'\)\)/);assert.match(sql,/where status='draft'/);assert.match(sql,/if finalised and \(rating='unchecked'/);for(const [k] of healthItems)assert.ok(sql.includes("'"+k+"'"))});
