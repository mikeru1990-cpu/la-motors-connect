'use strict';
// Evidence triage only. Never declares a production release safe.
const fs = require('node:fs');
const arrays = ['coverage','relations','row_counts','columns','policies','constraints','indexes','effective_grants','public_grants','column_only_grants','functions'];
const identity = x => x.schema_name + '.' + x.name;
function review(report) {
  if (!report || report.format_version !== 344 || report.transaction_read_only !== true ||
      !report.checks || !arrays.every(key => Array.isArray(report[key])) ||
      !report.coverage.length || !report.checks || !Object.hasOwn(report.checks,'matching_active_tenant_one') ||
      !Object.hasOwn(report.checks,'tenant_one_active_owners')) {
    throw new Error('Incomplete or unsupported preflight evidence; production HOLD.');
  }
  const blockers = [], reviewItems = [];
  if (report.checks.matching_active_tenant_one !== 1) blockers.push('Expected active L.A Motors tenant not independently established.');
  if (!Number.isInteger(report.checks.tenant_one_active_owners) || report.checks.tenant_one_active_owners < 1) blockers.push('No confirmed active L.A Motors owner.');
  if (!report.checks.recorded_migration_versions) reviewItems.push('Migration ledger absent or not readable; reconcile manual SQL history.');
  const coverage = report.coverage;
  for (const table of coverage) {
    if (table.present !== true) blockers.push('Candidate schema missing ' + identity(table) + ' (' + table.stage + ').');
  }
  const counts = new Map(report.row_counts.map(r=>[identity(r),r]));
  for(const table of coverage.filter(t=>t.present === true && t.schema_name==='public')) {
    const count = counts.get(identity(table));
    if (!count || !Number.isInteger(count.total_rows)) blockers.push('Missing aggregate row evidence for ' + identity(table));
    if(table.has_garage_id && (!count || !Number.isInteger(count.null_garage_rows) || !Number.isInteger(count.orphan_garage_rows))) blockers.push('Incomplete garage ownership evidence for ' + identity(table));
  }
  for (const r of report.row_counts) {
    if (r.null_garage_rows > 0) blockers.push(identity(r) + ': ' + r.null_garage_rows + ' null garage links; review before cutover.');
    if (r.orphan_garage_rows > 0) blockers.push(identity(r) + ': ' + r.orphan_garage_rows + ' orphan garage links.');
  }
  const access = new Set([...report.effective_grants.filter(g=>g.granted===true && g.schema_usage===true), ...report.column_only_grants].map(identity));
  for (const r of report.relations) {
    if (['r','p'].includes(r.kind) && r.rls_enabled!==true && access.has(identity(r))) blockers.push(identity(r) + ': client privileges on a table without RLS.');
    if (['v','m','f'].includes(r.kind) && access.has(identity(r)) && !(r.kind==='v' && r.options?.includes('security_invoker=true'))) reviewItems.push(identity(r)+': client-accessible non-invoker view or foreign table; review.');
  }
  for (const fn of report.functions) {
    if (fn.security_definer && (fn.public_execute || fn.anon_execute)) reviewItems.push(identity(fn)+'('+fn.arguments+'): elevated function callable by PUBLIC or anon; independently review authorization and schema exposure.');
    if (fn.security_definer && !fn.settings?.some(s=>s.startsWith('search_path='))) reviewItems.push(identity(fn)+'('+fn.arguments+'): elevated function without configured search_path.');
  }
  for(const g of report.public_grants) reviewItems.push(identity(g)+': explicit or default PUBLIC '+g.privilege_type+' grant.');
  for(const c of report.constraints) if(c.validated === false) reviewItems.push(identity(c)+': unvalidated constraint '+c.conname+'.');
  return {decision:'HOLD',blockers:[...new Set(blockers)].sort(),reviewItems:[...new Set(reviewItems)].sort(),remainingGates:[
    'Independently confirm database project, backup and restore.',
    'Reconcile duplicate and cross-tenant business links using the original preflight and review of foreign keys.',
    'Prove actual Supabase REST, Auth, storage, revoked roles and tenant/customer isolation on restored staging.',
    'Verify exact release SHA, real device behavior, commercial terms, and owner cutover approval.'
  ]};
}
if (require.main === module) {
  try {
    const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    console.log(JSON.stringify(review(report),null,2));
  } catch (err) { console.error('Preflight evidence rejected: '+err.message); process.exitCode=1; }
}
module.exports={review};
