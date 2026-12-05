import {claimInput,queueOutageClaim,publicClaim} from './outage-claims.mjs';
import {outageRecovery} from './outage-recovery.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { ServiceError, rewardsScore, rewardsProfile, awardPoints } from './rewards.mjs';
import { otpProvider } from './membership-otp.mjs';
import { isAdult } from './membership-source/src/api.js';
import { validPlayerName, validPublicName } from './game-source/src/player-copy.ts';
import {POINTS_PER_RUPEE,rewardFromPoints} from './shared/reward-value.js';

const fail = (status, message) => { throw new ServiceError(status, message); };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function text(value, max, label) {
  if (typeof value !== 'string') fail(400, 'Please enter ' + label + '.');
  const clean = value.trim().replace(/\s+/g, ' ');
  if (!clean || clean.length > max || /[\x00-\x1f\x7f]/.test(clean)) fail(400, 'Please check ' + label + '.');
  return clean;
}
function publicUrl(value) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}

export function createMembershipApi({ getStore, commit, phone, publicPlayer, provider = otpProvider, score = rewardsScore, profile = rewardsProfile, award = awardPoints, now = Date.now }) {
  const challenges = new Map(), proofs = new Map(), sessions = new Map(), cooldowns = new Map(), jobs = new Map();
  const policies = () => ({ terms: publicUrl(process.env.MEMBERSHIP_TERMS_URL), privacy: publicUrl(process.env.MEMBERSHIP_PRIVACY_URL) });
  const configured = () => typeof provider.request === 'function' && typeof provider.verify === 'function' && (!provider.configured || provider.configured());
  const requireVerification = () => { throw new ServiceError(401, 'Please verify your phone again to save your SO/ COINS.', 'rewards_verification_required'); };
  function cleanup() {
    for (const map of [challenges, proofs, sessions]) for (const [key, item] of map) if (item.expiresAt <= now()) map.delete(key);
    for (const [key, until] of cooldowns) if (until <= now()) cooldowns.delete(key);
  }
  function session(id, customerId, normalized) {
    const saved = sessions.get(id);
    if (!saved || saved.expiresAt <= now() || saved.customer_id !== customerId || saved.phone !== normalized) requireVerification();
    return saved;
  }
  function cachedProfile(id, remote) {
    commit(() => {
      const player = getStore().players[id];
      player.name = remote.leaderboard_name || player.name;
      player.profile = { customerId: remote.customer_id, phone: phone(remote.phone) };
    });
  }
  async function remoteProfile(id, customer, values) {
    try {
      const result = await profile(customer.token, values);
      if (result.customer_id !== customer.customer_id || phone(result.phone) !== customer.phone) fail(503, 'Your account could not be confirmed. Please try again.');
      return result;
    } catch (error) { if (error.code === 'invalid_token') sessions.delete(id); throw error; }
  }
  const registrationProfile = (details, policy) => ({ name: details.name, email: details.email, leaderboard_name: details.leaderboardName,
    marketing_consent: details.marketingConsent, terms_accepted: true, adult_confirmed: true, terms_url: policy.terms, privacy_url: policy.privacy,
    ...(details.dateOfBirth || details.birthDate ? { dob: details.dateOfBirth || details.birthDate } : {}), ...(details.city ? { city: details.city } : {}) });
  async function readAccount(id, confirmedProfile) {
    const saved = getStore().players[id]?.profile;
    if (!saved?.customerId || !saved.phone) fail(401, 'Please sign in to view your account.');
    const customer = session(id, saved.customerId, phone(saved.phone));
    let remote = confirmedProfile || await remoteProfile(id, customer);
    // Migrate a previously local profile only after fresh ownership verification,
    // and only when Medusa has no completed profile. Never overwrite central edits.
    if (!remote.profile_complete && saved.email && saved.name && saved.memberConsent) {
      remote = await remoteProfile(id, customer, registrationProfile(saved, { terms: saved.termsUrl, privacy: saved.privacyUrl }));
    }
    if (!remote.profile_complete) throw new ServiceError(409, 'Please save your profile details from the game first.', 'profile_required');
    let standing;
    try { standing = await score(customer.token); } catch (error) { if (error.code === 'invalid_token') sessions.delete(id); throw error; }
    cachedProfile(id, remote);
    const ledger = getStore().rewardAccounts?.[customer.customer_id], player = getStore().players[id];
    return { name: remote.name, leaderboardName: remote.leaderboard_name, email: remote.email, phoneNumber: remote.phone,
      outageClaim: publicClaim(Object.values(getStore().outageClaims || {}).find(c=>c.customerId===customer.customer_id)),
      recoveryAvailable: outageRecovery(getStore(), id, customer.customer_id).missingCoins > 0,
      marketingConsent: remote.marketing_consent, savedPoints: standing.balance * POINTS_PER_RUPEE + (ledger && !ledger.pending ? ledger.bestScore % POINTS_PER_RUPEE : 0),
      bestPoints: Math.max(ledger?.bestScore || 0, player.bestVerified ? player.best : 0) };
  }
  function gameFor(gameId, id, customerId) {
    const game = getStore().games[gameId];
    if (!game || game.player !== id || !game.verified || !Number.isSafeInteger(game.score) || game.score < 10) fail(409, 'You need at least 10 SO/ COINS to save your score.');
    if (game.rewardCustomer && game.rewardCustomer !== customerId) fail(409, 'This game has already been saved to another membership.');
    return game;
  }
  async function updateReward(customerId, prepare, credit, preview = false) {
    const previous = jobs.get(customerId) || Promise.resolve();
    const job = previous.catch(() => {}).then(async () => {
      const { bestScore, game, outcome, support } = prepare();
      if (preview || (outcome && outcome.status !== 'ready')) return outcome;
      commit(() => {
        const store = getStore(); store.rewardAccounts ??= {};
        store.rewardAccounts[customerId] ??= { bestScore: 0, creditedUnits: 0 };
        store.rewardAccounts[customerId].bestScore = Math.max(store.rewardAccounts[customerId].bestScore, bestScore);
        if (game) game.rewardCustomer = customerId;
      });
      let ledger = getStore().rewardAccounts[customerId], newCredit = 0;
      // The supplied API grants only whole rupee units; keep the remainder in bestScore.
      while (ledger.pending || Math.floor(rewardFromPoints(ledger.bestScore)) > ledger.creditedUnits) {
        if (!ledger.pending) commit(() => {
          const current = getStore().rewardAccounts[customerId], target = Math.floor(rewardFromPoints(current.bestScore));
          current.pending = { eventId: 'best:' + customerId + ':' + target, points: target - current.creditedUnits, target };
        });
        const pending = getStore().rewardAccounts[customerId].pending;
        const result = await credit({ customerId, points: pending.points, eventId: pending.eventId });
        if (result.replayed !== true) newCredit += pending.points;
        commit(() => {
          const current = getStore().rewardAccounts[customerId];
          current.creditedUnits = pending.target; current.balance = result.balance;
          delete current.pending;
        });
        ledger = getStore().rewardAccounts[customerId];
      }
      if (support && bestScore > (ledger.leaderboardAdjustment?.score ?? 0)) {
        commit(() => {
          getStore().rewardAccounts[customerId].leaderboardAdjustment = { ...support, score: bestScore };
        });
      }
      if (outcome) return {...outcome, status: 'credited', savedBest: ledger.bestScore, creditedUnits: ledger.creditedUnits, newCredit};
      return { pointsSaved: true, savedPoints: ledger.bestScore, bestPoints: ledger.bestScore, remainingPoints: ledger.bestScore % POINTS_PER_RUPEE };
    });
    jobs.set(customerId, job);
    try { return await job; } finally { if (jobs.get(customerId) === job) jobs.delete(customerId); }
  }
  function saveReward(customerId, normalized, gameId, id) {
    return updateReward(customerId, () => {
      const game = gameFor(gameId, id, customerId);
      session(id, customerId, normalized);
      return { game, bestScore: game.score };
    }, async ({ points, eventId }) => {
      try { return await award({ token: session(id, customerId, normalized).token, points, eventId }); }
      catch (error) { if (error.code === 'invalid_token') sessions.delete(id); throw error; }
    });
  }
  function recoverReward({ customerId, score: bestScore, maxCredit, support }, credit, preview) {
    return updateReward(customerId, () => {
      const store = getStore();
      if (!support && !Object.values(store.players).some(player =>
        player.profile?.customerId === customerId && player.bestVerified === true &&
        Number.isSafeInteger(player.best) && player.best >= bestScore
      )) return { outcome: { customerId, status: 'unverified_account_best' } };
      const ledger = store.rewardAccounts?.[customerId] || { bestScore: 0, creditedUnits: 0 };
      const target = Math.floor(rewardFromPoints(bestScore));
      const needsAdjustment = support && (ledger.leaderboardAdjustment?.score ?? 0) < bestScore;
      if (ledger.bestScore >= bestScore && ledger.creditedUnits >= target && !ledger.pending && !needsAdjustment) {
        return { outcome: { customerId, status: 'already_credited', savedBest: ledger.bestScore, creditedUnits: ledger.creditedUnits, credit: 0 } };
      }
      const delta = target - ledger.creditedUnits;
      // A newer pending award may include additional gameplay beyond this approved recovery.
      if (delta < 0 || delta > maxCredit || ledger.bestScore > bestScore ||
          ledger.pending && (ledger.pending.target > target || ledger.pending.points > delta ||
          ledger.pending.eventId !== 'best:' + customerId + ':' + ledger.pending.target)) {
        return { outcome: { customerId, status: 'ledger_needs_review' } };
      }
      return { bestScore, support, outcome: { customerId, status: 'ready', previousBest: ledger.bestScore, targetBest: bestScore, credit: delta } };
    }, credit, preview);
  }
  const api = async (path, data, id) => {
    cleanup();
    if (path === '/api/account/outage-claim') {
      await readAccount(id); // Requires a complete account and fresh OTP session.
      const saved = getStore().players[id].profile;
      let input;try { input=claimInput(data); } catch(error) { fail(400,error.message); }
      let claim;
      commit(()=>{claim=queueOutageClaim(getStore(),saved.customerId,id,input,now());});
      return {claim:publicClaim(claim)};
    }
    if (path === '/api/account/recover-outage') {
      // readAccount requires a live OTP-authenticated session and a complete profile.
      await readAccount(id);
      const saved = getStore().players[id].profile;
      const customer = session(id, saved.customerId, phone(saved.phone));
      const candidate = outageRecovery(getStore(), id, customer.customer_id);
      if (!candidate.best) return { recovered: false, status: 'ownership_evidence_required', account: await readAccount(id) };
      const result = await recoverReward({ customerId: customer.customer_id, score: candidate.best,
        maxCredit: candidate.missingCoins }, async ({points, eventId}) =>
        award({token: session(id, customer.customer_id, customer.phone).token, points, eventId}), false);
      return { recovered: result.status === 'credited', status: result.status, account: await readAccount(id) };
    }
    if (path === '/api/account/session') {
      const current = sessions.get(id), saved = getStore().players[id]?.profile;
      const signedIn = Boolean(current && saved?.customerId === current.customer_id && saved.phone === current.phone);
      return { signedIn, expiresIn: signedIn ? Math.max(0, current.expiresAt - now()) : null };
    }
    if (path === '/api/account') return readAccount(id);
    if (path === '/api/analytics-identity') {
      const saved = getStore().players[id]?.profile;
      if (!saved?.customerId || !saved.phone) requireVerification();
      session(id, saved.customerId, phone(saved.phone));
      return { customerId: saved.customerId };
    }
    if (path === '/api/account/signout') {
      sessions.delete(id);
      for (const map of [challenges, proofs]) for (const [key, value] of map) if (value.player === id) map.delete(key);
      return { success: true };
    }
    const signingIn = path.startsWith('/api/account/otp/');
    if (signingIn) path = path.replace('/api/account/otp/', '/api/membership/otp/');
    if (path === '/api/membership/config') return { otpAvailable: configured(), policies: policies(), pointsPerRupee: POINTS_PER_RUPEE };
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Please send valid membership details.');
    if (path === '/api/account/details') {
      const current = getStore().players[id]?.profile;
      if (!current?.customerId || !current.phone) fail(401, 'Please sign in to manage your account.');
      if (Object.keys(data).some(key => !['name','leaderboardName','email','phoneNumber','marketingConsent'].includes(key))) fail(400, 'Please submit profile details only.');
      const name = text(data.name, 80, 'your name'), leaderboardName = text(data.leaderboardName, 30, 'your leaderboard name');
      if (!validPlayerName(name) || !validPublicName(leaderboardName)) fail(400, 'Please use letters for your name and leaderboard name.');
      const email = text(data.email, 254, 'your email address');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Please enter a valid email address.');
      if (phone(data.phoneNumber) !== current.phone) fail(409, 'Your verified phone number cannot be changed here. Please contact SO FACET.');
      if (typeof data.marketingConsent !== 'boolean') fail(400, 'Please check your contact preferences.');
      const customer = session(id, current.customerId, phone(current.phone));
      const remote = await remoteProfile(id, customer, { name, email, leaderboard_name: leaderboardName, marketing_consent: data.marketingConsent });
      cachedProfile(id, remote);
      return { success: true };
    }
    if (path === '/api/membership/rewards') {
      if (Object.keys(data).some(key => key !== 'gameId') || typeof data.gameId !== 'string' || !uuid.test(data.gameId)) fail(400, 'Submit the completed game ID only.');
      const profile = getStore().players[id]?.profile;
      if (typeof profile?.customerId !== 'string' || !profile.customerId || typeof profile.phone !== 'string') fail(401, 'Please complete your membership first.');
      session(id,profile.customerId,phone(profile.phone));
      const game=getStore().games[data.gameId];
      if(game?.player===id&&!game.verified&&game.submittedHash){
        if(game.rewardRequestedCustomer&&game.rewardRequestedCustomer!==profile.customerId)fail(409,'This game belongs to another membership.');
        commit(()=>{game.rewardRequestedCustomer=profile.customerId});
        return {success:true,pointsSaved:false,verificationPending:true,gameId:data.gameId};
      }
      return { success: true, ...await saveReward(profile.customerId, phone(profile.phone), data.gameId, id) };
    }
    if (!configured()) fail(503, 'Phone verification is not connected yet. Your SO/ COINS have not been saved. Please try again later.');
    if (path === '/api/membership/otp/request') {
      const normalized = phone(data.phoneNumber), name = signingIn ? undefined : text(data.name, 80, 'your name');
      const member = getStore().players[id]?.profile;
      if (member && member.phone !== normalized) fail(409, 'Please verify the phone number belonging to your current membership.');
      if (!signingIn && data.consent !== true) fail(400, 'Please agree to receive a verification code.');
      if (data.dateOfBirth !== undefined && (typeof data.dateOfBirth !== 'string' || !isAdult(data.dateOfBirth))) fail(400, 'You must be at least 18 years old to participate.');
      if (!signingIn && (!policies().terms || !policies().privacy)) fail(503, 'Membership terms are not available yet. Please try again later.');
      const wait = Math.ceil((Math.max(cooldowns.get(id) || 0, cooldowns.get(normalized) || 0) - now()) / 1000);
      if (wait > 0) throw new ServiceError(429, 'Please wait before requesting another code.', 'rate_limited', wait);
      cooldowns.set(id, now() + 60000); cooldowns.set(normalized, now() + 60000);
      let result;
      try { result = await provider.request({ phone: normalized, consent: true, name, ...(data.dateOfBirth ? { dob: data.dateOfBirth } : {}) }); }
      catch (error) {
        const delay = Math.max(60, error.retryAfter || 0);
        cooldowns.set(id, now() + delay * 1000); cooldowns.set(normalized, now() + delay * 1000);
        if (error instanceof ServiceError) error.retryAfter = delay;
        throw error;
      }
      if (!result || typeof result.challengeId !== 'string' || !result.challengeId || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0) fail(503, 'We couldn’t send your code. Please try again.');
      const challengeId = randomUUID(), expiresIn = Math.min(300, result.expiresIn), resendAfter = Math.max(60, result.resendAfter || 0);
      cooldowns.set(id, now() + resendAfter * 1000); cooldowns.set(normalized, now() + resendAfter * 1000);
      for (const [key, item] of challenges) if (item.player === id) challenges.delete(key);
      for (const [key, item] of proofs) if (item.player === id) proofs.delete(key);
      challenges.set(challengeId, { player: id, phone: normalized, name, signingIn, dob: data.dateOfBirth, providerId: result.challengeId, attempts: 0, expiresAt: now() + expiresIn * 1000 });
      return { success: true, challengeId, expiresIn, resendAfter, deliveryChannel: result.deliveryChannel };
    }
    if (path === '/api/membership/otp/verify') {
      const normalized = phone(data.phoneNumber), challenge = challenges.get(data.challengeId);
      if (!challenge || challenge.player !== id || challenge.phone !== normalized || challenge.expiresAt <= now()) fail(410, 'This code expired. Please request a new one.');
      if (challenge.signingIn !== signingIn) fail(400, 'Please use the verification flow that requested this code.');
      if (typeof data.otp !== 'string' || !/^\d{6}$/.test(data.otp)) fail(400, 'Enter the six-digit code.');
      if (challenge.verifying) fail(409, 'Your code is already being verified. Please wait.');
      if (!challenge.customer && challenge.attempts >= 5) { challenges.delete(data.challengeId); fail(429, 'Too many attempts. Please request a new code.'); }
      challenge.verifying = true;
      let result;
      try {
        // Retain a successful exchange if the subsequent score lookup fails; never reuse a consumed OTP.
        if (!challenge.customer) {
          challenge.attempts++;
          challenge.customer = await provider.verify({ otp: data.otp, challengeId: challenge.providerId });
        }
        result = challenge.customer;
        if (result?.verified !== true || typeof result.token !== 'string' || !result.token || typeof result.customer_id !== 'string' || !result.customer_id || !Number.isFinite(result.expiresAt) || result.expiresAt <= now()) {
          delete challenge.customer;
          fail(400, 'That code doesn’t match. Check it and try again.');
        }
        const existing = getStore().players[id]?.profile;
        if (existing && (existing.customerId !== result.customer_id || existing.phone !== normalized)) fail(409, 'Please verify the phone number belonging to your current membership.');
        if (!signingIn) await score(result.token);
        if (challenges.get(data.challengeId) !== challenge || challenge.expiresAt <= now()) fail(410, 'This code expired or was replaced. Please request a new one.');
      } catch (error) {
        if (['otp_expired','otp_attempts_exceeded','invalid_token'].includes(error.code)) challenges.delete(data.challengeId);
        throw error;
      } finally { challenge.verifying = false; }
      const token = randomBytes(32).toString('hex');
      sessions.set(id, { ...result, phone: normalized });
      if (signingIn) {
        const remote = await remoteProfile(id, sessions.get(id));
        const legacy = getStore().players[id]?.profile;
        if (!remote.profile_complete && !legacy?.email) throw new ServiceError(409, 'Please save your profile details from the game first.', 'profile_required');
        if (remote.profile_complete) cachedProfile(id, remote);
        await readAccount(id, remote);
        challenges.delete(data.challengeId);
        return { verified: true };
      }
      const remote = await remoteProfile(id, sessions.get(id));
      if (remote.profile_complete) cachedProfile(id, remote);
      challenges.delete(data.challengeId);
      proofs.set(token, { player: id, phone: normalized, customerId: result.customer_id, name: challenge.name, dob: challenge.dob, expiresAt: Math.min(result.expiresAt, now() + 15 * 60000) });
      return { verified: true, verificationToken: token, existingMember: remote.profile_complete };
    }
    if (path === '/api/membership') {
      if (!data || typeof data !== 'object' || Object.keys(data).some(key => !['name','leaderboardName','email','dateOfBirth','city','termsAccepted','marketingConsent','phoneNumber','verificationToken','gameId'].includes(key))) fail(400, 'Please submit membership details and the game ID only.');
      const normalized = phone(data.phoneNumber), proof = proofs.get(data.verificationToken);
      if (!proof || proof.player !== id || proof.phone !== normalized || proof.expiresAt <= now()) requireVerification();
      const details = { name: text(data.name, 80, 'your name'), leaderboardName: text(data.leaderboardName, 30, 'your leaderboard name') };
      if (data.city !== undefined) details.city = text(data.city, 100, 'your city');
      if (typeof data.email !== 'string' || data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) fail(400, 'Please enter a valid email address.');
      // The single-screen form uses the required 18+ declaration; validate dates from older clients when supplied.
      if (data.dateOfBirth !== undefined) {
        if (typeof data.dateOfBirth !== 'string' || !isAdult(data.dateOfBirth)) fail(400, 'You must be at least 18 years old to participate.');
        details.birthDate = data.dateOfBirth;
      }
      if (data.termsAccepted !== true || typeof data.marketingConsent !== 'boolean') fail(400, 'Please accept the terms and check your contact preferences.');
      if (data.gameId === undefined && !data.marketingConsent) fail(400, 'Please opt in to updates to join THE SO/ COLLECTIVE.');
      const policy = policies(); if (!policy.terms || !policy.privacy) fail(503, 'Membership terms are not available yet. Please try again later.');
      if (data.gameId !== undefined) {
        if (typeof data.gameId !== 'string' || !uuid.test(data.gameId)) fail(400, 'This game session is invalid.');
        const game = getStore().games[data.gameId];
        if (!game || game.player !== id || (!game.verified&&!game.submittedHash)) fail(409, 'Your score has not been submitted for verification. Please return to the game and retry.');
      }
      if (proof.name !== details.name || proof.dob !== data.dateOfBirth) fail(400, 'Your details changed. Please request a new verification code.');
      const customer = session(id, proof.customerId, normalized);
      if (data.gameId && getStore().games[data.gameId].rewardCustomer && getStore().games[data.gameId].rewardCustomer !== customer.customer_id) fail(409, 'This game has already been saved to another membership.');
      const remote = await remoteProfile(id, customer, registrationProfile({ ...details, email: data.email.trim(), marketingConsent: data.marketingConsent }, policy));
      if (!remote.profile_complete) fail(503, 'Your profile has not been confirmed as saved. Please try again.');
      cachedProfile(id, remote);
      const pendingGame=data.gameId&&getStore().games[data.gameId];
      if(pendingGame&&!pendingGame.verified){
        if(pendingGame.rewardRequestedCustomer&&pendingGame.rewardRequestedCustomer!==customer.customer_id)fail(409,'This game belongs to another membership.');
        commit(()=>{pendingGame.rewardRequestedCustomer=customer.customer_id});
        return {success:true,player:publicPlayer(getStore().players[id]),pointsSaved:false,verificationPending:true,gameId:data.gameId};
      }
      const reward = data.gameId ? await saveReward(customer.customer_id, normalized, data.gameId, id) : { pointsSaved: false, savedPoints: 0, bestPoints: 0, remainingPoints: 0 };
      return { success: true, player: publicPlayer(getStore().players[id]), ...reward };
    }
    fail(404, 'This endpoint was not found.');
  };
  api.recoverReward = recoverReward;
  return api;
}
