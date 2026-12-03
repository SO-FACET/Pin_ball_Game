import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { recoverPoints, verifyRecoveryCredentials } from './rewards.mjs';

function validSupport(support) {
  return support === undefined || (support && typeof support === 'object' &&
    typeof support.caseId === 'string' && /^[a-z0-9-]{1,80}$/.test(support.caseId) &&
    Number.isSafeInteger(support.playedAt) && support.playedAt > 0 && support.playedAt <= Date.now() &&
    typeof support.displayName === 'string' && /^[\p{L}\p{M} .’'-]{1,60}$/u.test(support.displayName));
}

export function startRewardRecovery(directory, recoverReward) {
  const planFile = resolve(directory, 'rewards-recovery.json');
  if (!existsSync(planFile)) return;

  // Operations staff enable this from the volume. The socket is reachable only in this container.
  const socket = resolve(tmpdir(), 'sofacet-rewards-recovery.sock');
  const recovery = createServer(async (request, response) => {
    const reply = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(value));
    };
    if (!existsSync(planFile) || request.method !== 'POST' || !['/preview', '/apply'].includes(request.url)) {
      reply(404, { error: 'Recovery is not available.' });
      return;
    }
    const preview = request.url === '/preview';
    const internalSecret = request.headers['x-internal-secret'];
    if (!preview && (typeof internalSecret !== 'string' || !internalSecret)) {
      reply(401, { error: 'Recovery credentials are required.' });
      return;
    }
    try {
      const plan = JSON.parse(readFileSync(planFile, 'utf8'));
      if (!Array.isArray(plan) || plan.some(row => !/^cus_[0-9A-Z]+$/.test(row?.customerId) ||
          !Number.isSafeInteger(row.score) || row.score < 10 ||
          !Number.isSafeInteger(row.maxCredit) || row.maxCredit < 0 || !validSupport(row.support)) ||
          new Set(plan.map(row => row.customerId)).size !== plan.length) {
        reply(400, { error: 'Invalid recovery plan.' });
        return;
      }
      if (!preview) await verifyRecoveryCredentials(internalSecret);
      const results = [];
      for (const row of plan) {
        try {
          results.push(await recoverReward(row, award => recoverPoints({ ...award, internalSecret, support: Boolean(row.support) }), preview));
        } catch (error) {
          results.push({ customerId: row.customerId, status: 'error', httpStatus: error.status || 500 });
        }
      }
      reply(200, { results });
    } catch (error) {
      reply(error.status || 500, { error: 'Recovery plan could not be processed.' });
    }
  });
  recovery.on('error', error => console.error('Local reward recovery unavailable:', error.code));
  recovery.listen(socket, () => chmodSync(socket, 0o600));
  recovery.unref();
}
