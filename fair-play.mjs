import {createHash} from 'node:crypto';
import {ServiceError} from './rewards.mjs';

const scriptedClient = /(?:^|[\s;(])(?:curl|Wget|python-requests|python-httpx|Go-http-client|GPTBot|Googlebot|bingbot|ClaudeBot)(?:[\s/;)]|$)/i;
const automationAgent = /HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium|WebDriver|agent[-_ /]?browser|browser[-_ /]?use|ChatGPT[-_ /](?:Agent|User)|Claude[-_ /]Computer[-_ /]Use/i;
const challengeAction = 'pinball_start';

export function rejectPlay(reason, status, message, gameId) {
  console.warn(JSON.stringify({event: 'game-fair-play', reason, gameId}));
  throw new ServiceError(status, message, 'game_fair_play');
}

export function checkBrowser(headers, webdriver) {
  // A Web Bot Auth declaration is enough to decline ranked play. A verified
  // signature would be needed to attribute it to a specific provider.
  const agent = headers['user-agent'] || '';
  if (headers['signature-agent'] || webdriver === true || automationAgent.test(agent) || scriptedClient.test(agent)) {
    rejectPlay('declared_automation', 403, 'Open the game in a regular browser to play for points.');
  }
}

// A rolling start limit counts distinct submitted games, including jobs awaiting
// verification. Retries of the same submission retain their first timestamp.
export function checkRecentGames(games, playerId, customerId, now) {
  const windowMs = 10 * 60_000, limit = 10;
  const recent = [];
  for (const game of Object.values(games)) {
    const sameCustomer = customerId && (game.startedByCustomer === customerId || game.rewardCustomer === customerId);
    if (game.player !== playerId && !sameCustomer) continue;
    const submitted = game.submittedAt ?? game.finishedAt;
    if (submitted > now - windowMs) recent.push(submitted);
  }
  if (recent.length < limit) return;
  recent.sort((a, b) => b - a);
  const seconds = Math.ceil((recent[limit - 1] + windowMs - now) / 1000);
  console.warn(JSON.stringify({event: 'game-fair-play', reason: 'rapid_submissions', games: recent.length, retryAfter: seconds}));
  throw new ServiceError(429, 'Several games were submitted in quick succession. Please try again in ' + seconds + ' seconds.', 'game_fair_play', seconds);
}

export async function checkChallenge(data, hostname, env = process.env, send = fetch) {
  const siteKey = env.TURNSTILE_SITE_KEY, secret = env.TURNSTILE_SECRET_KEY;
  if (!siteKey && !secret) return {};
  if (!siteKey || !secret) rejectPlay('challenge_configuration', 503, 'Player verification is unavailable. Please try again later.');
  if (data.token === undefined) return {challengeSiteKey: siteKey};
  if (typeof data.token !== 'string' || !data.token.length || data.token.length > 2048) {
    rejectPlay('challenge_invalid', 403, 'Please complete the player check again.');
  }
  let result;
  try {
    const response = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({secret, response: data.token}), signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw Error();
    result = await response.json();
  } catch {
    rejectPlay('challenge_unavailable', 503, 'Player verification is unavailable. Please try again.');
  }
  if (result?.success !== true || result.action !== challengeAction || result.hostname !== hostname) {
    rejectPlay('challenge_rejected', 403, 'Please complete the player check again.');
  }
  return {tokenHash: createHash('sha256').update(data.token).digest('hex')};
}
