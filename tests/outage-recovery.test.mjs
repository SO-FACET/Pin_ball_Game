import test from 'node:test';
import assert from 'node:assert/strict';
import {outageRecovery,OUTAGE_START,OUTAGE_END} from '../outage-recovery.mjs';
const run=(extra={})=>({player:'browser',verified:true,score:199000,finishedAt:OUTAGE_START,...extra});
const store=(games)=>({players:{browser:{},other:{profile:{customerId:'someone-else'}}},games,rewardAccounts:{}});
test('same-browser verified outage run is eligible, even after normal claim expiry',()=>{
 assert.deepEqual(outageRecovery(store({a:run()}),'browser','customer'),{best:199000,eligibleRuns:1,missingCoins:19900});
});
test('unverified, foreign-owned, out-of-window and malformed runs never recover',()=>{
 for(const extra of [{verified:false},{player:'other'},{finishedAt:OUTAGE_START-1},{finishedAt:OUTAGE_END+1},{finishedAt:undefined},{score:Infinity},{score:'199000'},{rewardCustomer:'someone-else'},{rewardRequestedCustomer:'someone-else'},{startedByCustomer:'someone-else'}])
  assert.equal(outageRecovery(store({a:run(extra)}),'browser','customer').best,0);
});
test('already phone-linked browsers share only verified account evidence; no match by time alone',()=>{
 const s=store({a:run({player:'other'})});assert.equal(outageRecovery(s,'browser','customer').best,0);
 s.players.other.profile.customerId='customer';assert.equal(outageRecovery(s,'browser','customer').best,199000);
});
test('credits only the missing best-score difference, never sums games or double-credits',()=>{
 const s=store({a:run(),b:run({score:1000})});s.rewardAccounts.customer={creditedUnits:19000};
 assert.equal(outageRecovery(s,'browser','customer').missingCoins,900);
 s.rewardAccounts.customer.creditedUnits=19900;assert.equal(outageRecovery(s,'browser','customer').missingCoins,0);
});
