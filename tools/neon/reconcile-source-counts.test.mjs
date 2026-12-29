import assert from "node:assert/strict";
import {compareCounts} from "./reconcile-source-counts.mjs";
assert.equal(compareCounts({accounts:"1"},{accounts:"1"},"4","4","4").countsMatch,true);
assert.deepEqual(compareCounts({audit_logs:"237",transactions:"16"},{audit_logs:"126"},"4","4","4").discrepancies,[
 {relation:"audit_logs",source:"237",target:"126"},{relation:"transactions",source:"16",target:null}
]);
assert.equal(compareCounts({accounts:"1"},{accounts:"1"},"4","4","3").countsMatch,false);
console.log("PASS source/target count mismatches, missing relations and identity count gate");
