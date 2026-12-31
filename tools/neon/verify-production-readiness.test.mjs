import assert from 'node:assert/strict';
import { verifyReadiness } from './verify-production-readiness.mjs';
const pass=Object.fromEntries(['auth_schema_present','required_tables_present','required_functions_present','all_public_tables_rls','no_direct_table_grants','identity_mapping_present','latest_queue_schema_present'].map(k=>[k,true]));
assert.equal(verifyReadiness(pass,5,5).readyForFurtherVerification,true);
assert.deepEqual(verifyReadiness({...pass,required_tables_present:false},0,5).blockers,['required_tables_present','auth_user_count_mismatch']);
assert.equal(verifyReadiness({},5,5).readyForFurtherVerification,false);
assert.equal(verifyReadiness(pass,0,0).readyForFurtherVerification,false);
console.log('PASS Neon readiness gate: schema, permissions, nonempty matching identity counts');
