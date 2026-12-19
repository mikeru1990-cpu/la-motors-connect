'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {review}=require('../scripts/review-production-preflight.cjs');
function report() {
 return {format_version:344,transaction_read_only:true,checks:{matching_active_tenant_one:1,tenant_one_active_owners:1,recorded_migration_versions:null},
 coverage:[{schema_name:'public',name:'garages',stage:'commercial',present:true,has_garage_id:false}],
 relations:[{schema_name:'public',name:'garages',kind:'r',rls_enabled:true}],
 row_counts:[{schema_name:'public',name:'garages',total_rows:1,null_garage_rows:null,orphan_garage_rows:null}],
 columns:[],policies:[],constraints:[],indexes:[],effective_grants:[],public_grants:[],column_only_grants:[],functions:[]};
}
test('even clean-looking evidence cannot approve production',()=>{const r=review(report());assert.equal(r.decision,'HOLD');assert.deepEqual(r.blockers,[]);assert.ok(r.remainingGates.length);});
test('malformed or non-read-only evidence is rejected',()=>{assert.throws(()=>review({}));assert.throws(()=>review({...report(),transaction_read_only:false}));});
test('unknown tenant and missing owner remain blockers',()=>{const r=report();r.checks.matching_active_tenant_one=null;r.checks.tenant_one_active_owners=0;assert.equal(review(r).blockers.length,2);});
test('missing row counts and ownership evidence fail closed',()=>{const r=report();r.coverage[0].has_garage_id=true;r.row_counts=[];assert.equal(review(r).blockers.length,2);});
test('insecure table access, even inherited, and ownerless rows are surfaced',()=>{const r=report();r.relations[0].rls_enabled=false;r.effective_grants.push({schema_name:'public',name:'garages',granted:true,schema_usage:true});r.row_counts[0].orphan_garage_rows=3;assert.equal(review(r).blockers.length,2);});
test('elevated functions and PUBLIC grants require review',()=>{const r=report();r.functions.push({schema_name:'public',name:'fixture',arguments:'',security_definer:true,public_execute:true,settings:null});r.public_grants.push({schema_name:'public',name:'garages',privilege_type:'SELECT'});assert.ok(review(r).reviewItems.some(x=>x.includes('callable by PUBLIC')));assert.ok(review(r).reviewItems.some(x=>x.includes('PUBLIC SELECT')));});
