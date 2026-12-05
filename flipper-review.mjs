import {DT} from './game-source/src/physics.ts';

const ms = ticks => Math.round(ticks * DT * 1000);

function distribution(samples) {
  if (!samples.length) return {count: 0, medianMs: null, p90Ms: null};
  samples.sort((a, b) => a - b);
  const quantile = fraction => ms(samples[Math.ceil(samples.length * fraction) - 1]);
  return {count: samples.length, medianMs: quantile(.5), p90Ms: quantile(.9)};
}

function sideState() {
  return {presses: 0, lastPress: null, heldSince: null, intervals: [], holds: []};
}

// Inputs are sampled *before* the physics step. The hit it produces becomes a cue
// only for subsequent input. All positions in time are active simulation ticks.
export function createFlipperReview() {
  const sides = {left: sideState(), right: sideState()};
  const responses = [];
  let tick = 0, previous = 0, lastPress = -Infinity, lastHit = -Infinity;
  let pendingCue = null, eligibleCues = 0, fastResponses = 0, wasPlaying = false;

  function input(bits, playing) {
    tick++;
    const down = bits & 3;
    if (!playing) {
      if (wasPlaying) {
        for (const side of Object.values(sides)) side.lastPress = side.heldSince = null;
        wasPlaying = false;
      }
      previous = down;
      pendingCue = null;
      return;
    }
    wasPlaying = true;
    if (down === previous) return;
    const pressed = down & ~previous;
    if (pressed) {
      lastPress = tick;
      if (pendingCue !== null) {
        const delay = tick - pendingCue;
        if (delay <= 60) {
          responses.push(delay);
          if (delay <= 4) fastResponses++;
        }
        pendingCue = null;
      }
    }
    for (const [name, mask] of [['left', 1], ['right', 2]]) {
      const side = sides[name];
      if (pressed & mask) {
        if (side.lastPress !== null) side.intervals.push(tick - side.lastPress);
        side.lastPress = side.heldSince = tick;
        side.presses++;
      } else if (!(down & mask) && side.heldSince !== null) {
        side.holds.push(tick - side.heldSince);
        side.heldSince = null;
      }
    }
    previous = down;
  }

  function scoringHit() {
    // Exclude clusters, held flippers and sequences of ongoing taps.
    if (tick - lastHit >= 120 && tick - lastPress >= 30 && previous === 0) {
      pendingCue = tick;
      eligibleCues++;
    }
    lastHit = tick;
  }

  function finish() {
    const flags = [], flippers = {};
    for (const [name, side] of Object.entries(sides)) {
      const intervals = distribution(side.intervals);
      const median = side.intervals[Math.floor(side.intervals.length / 2)];
      const regular = side.intervals.filter(t => Math.abs(t - median) <= 1).length;
      if (intervals.count >= 48 && median >= 9 && median <= 120 && regular >= intervals.count * .92) {
        flags.push('regular_' + name + '_flipper');
      }
      flippers[name] = {presses: side.presses, intervals, holds: distribution(side.holds), nearMedian: regular};
    }
    if (eligibleCues >= 12 && fastResponses >= eligibleCues * .9) flags.push('fast_post_hit_presses');
    return {version: 1, flags, flippers, postHit: {eligibleCues, fastResponses, ...distribution(responses)}};
  }
  return {input, scoringHit, finish};
}
