// Read a private snapshot and explicit reviewed ownership evidence; never writes to production.
import {readFileSync,writeFileSync} from 'node:fs';
import {proposeClaimRecovery} from '../outage-claims.mjs';
const [snapshot,evidenceFile,output]=process.argv.slice(2);
if(!snapshot||!evidenceFile||!output)throw Error('Usage: node scripts/prepare-outage-claim.mjs private-snapshot.json reviewed-evidence.json private-proposal.json');
const evidence=JSON.parse(readFileSync(evidenceFile,'utf8'));
const proposal=proposeClaimRecovery(JSON.parse(readFileSync(snapshot,'utf8')),evidence.claimId,evidence.gameId,evidence);
writeFileSync(output,JSON.stringify(proposal,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('Private proposal saved. Independent approval and fresh reconciliation required; no credit applied.');
