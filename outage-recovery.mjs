// This window is deliberately limited to the reviewed WhatsApp outage.
export const OUTAGE_START = Date.parse('2026-12-05T15:30:00Z');
export const OUTAGE_END = Date.parse('2026-12-05T17:21:07Z');
export function outageRecovery(store, playerId, customerId) {
  const owned = new Set(Object.entries(store.players || {}).filter(([id, p]) =>
    id === playerId || p.profile?.customerId === customerId).map(([id]) => id));
  const eligible = Object.values(store.games || {}).filter(game => {
    const time = Number(game.finishedAt);
    return owned.has(game.player) && game.verified === true &&
      Number.isSafeInteger(game.score) && game.score >= 10 &&
      Number.isFinite(time) && time >= OUTAGE_START && time <= OUTAGE_END &&
      (!game.rewardCustomer || game.rewardCustomer === customerId) &&
      (!game.startedByCustomer || game.startedByCustomer === customerId) &&
      (!game.rewardRequestedCustomer || game.rewardRequestedCustomer === customerId);
  });
  const best = Math.max(0, ...eligible.map(game => game.score));
  const ledger = store.rewardAccounts?.[customerId];
  return { best, eligibleRuns: eligible.length,
    missingCoins: Math.max(0, Math.floor(best / 10) - (ledger?.creditedUnits || 0)) };
}
