const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
function load(p,requires={}){const exp={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/'+p+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exp,require:k=>requires[k]});return exp}
const {homeMot,legacyMot,motBookingUrl}=load('home-mot');
const {cashEvents,outstandingTotal,latestServiceJobs}=load('business-reporting',{'./invoice-payments':load('invoice-payments')});
test('MOT homepage follows catalogue availability and published price',()=>{assert.equal(homeMot({...legacyMot,price_label:'£45'},true).price_label,'£45');assert.equal(homeMot({...legacyMot,price_label:'Coming soon'},true).price_label,'Price on request');assert.equal(homeMot({...legacyMot,enabled:false},true),null);assert.equal(homeMot({...legacyMot,online_booking:false},true),null);assert.equal(homeMot(legacyMot,false),null);assert.equal(homeMot(null,true),null)});
test('MOT link preserves existing workflow value and explicit garage',()=>{assert.equal(motBookingUrl(legacyMot),'\/booking?service=MOT%20Interest');assert.equal(motBookingUrl({...legacyMot,booking_value:'MOT Test'},'garage-two'),'/booking?garage=garage-two&service=MOT%20Test')});
const invoices=[{id:'a',amount:100,status:'unpaid',paid_at:null,recorded_payment_pence:4000},{id:'b',amount:75,status:'paid',paid_at:'2026-12-01T10:00:00Z',recorded_payment_pence:7500},{id:'c',amount:50,status:'paid',paid_at:'2026-12-02T10:00:00Z'},{id:'d',amount:90,status:'void',paid_at:null}];
test('cash events include partial receipts and legacy paid once, exclude void and unrelated receipts',()=>{const rows=cashEvents(invoices,[{invoice_id:'a',amount_pence:4000,received_on:'2026-12-03'},{invoice_id:'b',amount_pence:7500,received_on:'2026-12-04'},{invoice_id:'d',amount_pence:9000,received_on:'2026-12-04'},{invoice_id:'other',amount_pence:999,received_on:'2026-12-04'}]);assert.equal(rows.length,3);assert.equal(rows.reduce((n,x)=>n+x.pence,0),16500);assert.equal(rows.filter(x=>x.legacy).length,1)});
test('outstanding excludes paid and void invoices, deducts partial payment',()=>{assert.equal(outstandingTotal(invoices,'2026-12-09'),6000)});
test('service anniversary uses newest completed service per normalised registration',()=>{const job={registration:'AB12 CDE',job_type:'Servicing & Repairs',status:'completed',created_at:'2025-12-01',scheduled_date:'2025-12-01'};const result=latestServiceJobs([{...job,id:'old'},{...job,id:'new',registration:'ab12cde',scheduled_date:'2026-11-30'},{...job,id:'open',status:'booked',scheduled_date:'2026-12-09'}]);assert.equal(result.length,1);assert.equal(result[0].id,'new')});
