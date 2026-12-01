import { leaderboardName } from './game-source/src/player-copy.ts';

const verifiedBest = player => player?.bestVerified === true && Number.isSafeInteger(player.best) ? player.best : null;

export function playerBest(store, player) {
  const adjustment = store.rewardAccounts?.[player.profile?.customerId]?.leaderboardAdjustment;
  const verified = verifiedBest(player);
  return adjustment ? Math.max(verified ?? 0, adjustment.score) : verified;
}

const compare = (left, right) => right.points - left.points || left.playedAt - right.playedAt || left.key.localeCompare(right.key);

export function gameLeaderboard(store, playerId) {
  const adjustments = new Map();
  for (const [customerId, account] of Object.entries(store.rewardAccounts ?? {})) {
    const adjustment = account.leaderboardAdjustment;
    if (adjustment) adjustments.set(customerId, {
      key: customerId, customerId, points: adjustment.score,
      playedAt: adjustment.playedAt, name: adjustment.displayName, support: true,
    });
  }

  const rows = [];
  for (const [key, player] of Object.entries(store.players)) {
    const points = verifiedBest(player);
    if (points === null) continue;
    const customerId = player.profile?.customerId;
    const row = { key, points, name: player.name, playedAt: player.bestAt, member: !!player.profile };
    const adjusted = adjustments.get(customerId);
    if (!adjusted) rows.push(row);
    else if (compare(row, adjusted) < 0) adjustments.set(customerId, { ...row, customerId });
  }
  const ranked = rows.concat([...adjustments.values()]).sort(compare);
  const playerCustomer = store.players[playerId]?.profile?.customerId;
  const isMe = row => row.customerId ? row.customerId === playerCustomer : row.key === playerId;
  const entry = (row, index) => ({
    rank: index + 1,
    display_name: isMe(row) && !row.member && !row.customerId ? 'You' : leaderboardName(row.name),
    points: row.points,
    is_you: isMe(row),
    ...(row.support ? { score_source: 'support_adjustment' } : {}),
  });
  const index = ranked.findIndex(isMe);
  return { mode: 'game', saved: !!store.players[playerId]?.profile, entries: ranked.slice(0, 100).map(entry),
    me: index < 0 ? null : entry(ranked[index], index) };
}
