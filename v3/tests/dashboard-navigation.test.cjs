const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const read=p=>fs.readFileSync(path.join(__dirname,'../'+p),'utf8');
function load(p,requires={}){const exp={};vm.runInNewContext(ts.transpileModule(read('lib/'+p+'.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exp,require:k=>requires[k]});return exp}
const roles=load('garage-os'),access=load('dashboard-access'),nav=load('dashboard-navigation',{'./garage-os':roles,'./dashboard-access':access});
const scope=role=>({mode:'commercial',id:'a',garage:{id:'a'},role});
test('owner mobile destinations are Today, Diary, Jobs and Money',()=>{assert.deepEqual(Array.from(nav.primaryNavigation(scope('owner')),x=>x.short),['Today','Diary','Jobs','Money'])});
test('technician navigation cannot expose finance, sales or management modules',()=>{const items=nav.visibleNavigation(scope('technician')).flatMap(g=>g.items);assert.ok(items.some(i=>i.href==='/dashboard/health-check'));assert.ok(items.some(i=>i.href==='/dashboard/parts'));assert.ok(!items.some(i=>i.href.startsWith('/dashboard/finance')||i.href==='/dashboard/settings'||i.href==='/dashboard/sales'))});
test('viewer receives only permitted navigation and notifications',()=>{assert.deepEqual(Array.from(nav.visibleNavigation(scope('viewer')).flatMap(g=>g.items),i=>i.href),['/dashboard','/dashboard/notifications'])});
test('all menu destinations use the existing route permission registry',()=>{for(const g of nav.navigationGroups)for(const i of g.items)assert.ok(access.dashboardPermissions(i.href),i.href)});
test('deep links select most specific permitted module',()=>{const items=nav.visibleNavigation(scope('owner')).flatMap(g=>g.items);assert.equal(nav.currentNavigation('/dashboard/finance/payments',items),'/dashboard/finance/payments');assert.equal(nav.currentNavigation('/dashboard/finance/document/invoice/123',items),'/dashboard/finance');assert.equal(nav.currentNavigation('/dashboard',items),'/dashboard')});
test('shared shell is mounted after workspace verification and on signed-in dashboard only',()=>{const l=read('app/dashboard/layout.tsx'),d=read('app/dashboard/page.tsx');assert.match(l,/<StaffShell key=.*scope=\{access\.scope\}/);assert.match(d,/<StaffShell scope=\{scope\}>/);assert.doesNotMatch(d,/<nav className="ownerMobileNav">/)});
test('mobile navigation supports safe area, large touch targets and hides when printing',()=>{const css=read('app/staff-shell.css');assert.match(css,/env\(safe-area-inset-bottom\)/);assert.match(css,/min-height:56px/);assert.match(css,/@media print\{[^\n]*\.gosBottomNav/);assert.match(read('app/dashboard/staff-shell.tsx'),/showModal\(\)/)});
