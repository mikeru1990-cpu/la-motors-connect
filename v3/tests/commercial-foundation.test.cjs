// Source-level safeguards only. Real RLS behavior must be verified on a disposable database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const sql=fs.readFileSync(path.join(__dirname,'../supabase/garage-os-commercial-foundation.sql'),'utf8');

test('one canonical services definition and no legacy public policy recreated',()=>{
  assert.equal((sql.match(/create table if not exists public\.garage_services\s*\(/gi)||[]).length,1);
  assert.match(sql,/drop policy if exists "public read active garage services"/);
  assert.doesNotMatch(sql,/create policy "public read active garage services"/);
});
test('bootstrap preserves existing branding and services',()=>{
  assert.match(sql,/on conflict \(slug\) do nothing;/);
  assert.match(sql,/if to_regclass\('public\.garage_services'\) is null then\s+create table/);
  assert.match(sql,/on conflict \(garage_id,code\) do nothing;/);
  assert.match(sql,/Legacy or partial garage_services schema: reconcile existing catalogue before activation/);
});
test('bootstrap refuses existing additional tenants and unexpected seed identity',()=>{
  assert.match(sql,/where slug <> 'la-motors-stroud'/);
  assert.match(sql,/Existing L\.A Motors tenant ID differs/);
  assert.match(sql,/\bbegin;[\s\S]*\bcommit;\s*$/);
});
test('invite policy matches target membership garage and role explicitly',()=>{
  assert.match(sql,/i\.garage_id=garage_memberships\.garage_id/);
  assert.match(sql,/i\.role=garage_memberships\.role/);
});
test('booking RLS checks tenant catalogue and booking availability',()=>{
  const policy=sql.split('create policy "public can create booking requests"')[1].split('drop policy')[0];
  assert.match(policy,/s\.garage_id=bookings\.garage_id/);
  assert.match(policy,/s\.booking_value=bookings\.service/);
  assert.match(policy,/s\.enabled=true and s\.online_booking=true/);
  assert.match(policy,/g\.public_booking=true/);
  assert.match(policy,/g\.public_showroom=true/);
  assert.match(policy,/g\.vehicle_sourcing=true/);
  assert.match(policy,/g\.part_exchange=true/);
});
test('anonymous default path does not invoke authenticated-only helper',()=>{
  const fn=sql.split('create or replace function public.default_garage_id()')[1].split('grant execute')[0];
  assert.match(fn,/if current_user <> 'anon' and \(select auth\.uid\(\)\) is not null then\s+selected_garage := private\.active_garage_id\(\);/);
});
test('legacy null ownership backfill does not depend on current session workspace',()=>{
  assert.doesNotMatch(sql,/set garage_id=public\.default_garage_id\(\) where garage_id is null/);
  assert.match(sql,/update public\.bookings set garage_id=\(select id from public\.garages where slug='la-motors-stroud'\) where garage_id is null/);
});
