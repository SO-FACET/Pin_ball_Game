import assert from 'node:assert/strict';
import test from 'node:test';
import {createFlipperReview} from '../flipper-review.mjs';
import {addTouch, cleanTouchGrid, GRID_SIZE} from '../shared/touch-grid.js';
import {connectTouchHeatmap} from '../game-source/src/touch-heatmap.ts';

test('timing review counts edges by side and excludes holds and gaps across lives', () => {
  const review = createFlipperReview();
  for (const [bits, playing] of [[1,true],[1,true],[0,true],[2,true],[0,true],[1,true],[0,false],[1,true]]) review.input(bits,playing);
  const {flippers, flags} = review.finish();
  assert.equal(flippers.left.presses, 3);
  assert.deepEqual(flippers.left.holds, {count:1,medianMs:17,p90Ms:17});
  assert.equal(flippers.left.intervals.count, 1);
  assert.equal(flippers.right.presses, 1);
  assert.deepEqual(flags, []);
});

test('regularity needs a sustained sample and is specific to the flipper', () => {
  const review = createFlipperReview();
  const press = () => { review.input(2,true); for(let n=1;n<24;n++)review.input(0,true) };
  for(let i=0;i<48;i++)press();
  assert.deepEqual(review.finish().flags, []);
  press();
  assert.deepEqual(review.finish().flags, ['regular_right_flipper']);
});

test('post-hit flag requires repeated independent cues, includes misses, and excludes anticipation', () => {
  function sample(delays) {
    const review = createFlipperReview();
    for (const delay of delays) {
      for(let i=0;i<121;i++)review.input(0,true);
      review.scoringHit();
      for(let t=1;t<=61;t++)review.input(t===delay?1:0,true);
    }
    return review.finish();
  }
  const fast = sample(Array(12).fill(4));
  assert.equal(fast.postHit.fastResponses, 12);
  assert.ok(fast.flags.includes('fast_post_hit_presses'));
  assert.ok(!sample(Array(11).fill(4)).flags.includes('fast_post_hit_presses'));
  const missed = sample([...Array(10).fill(4),null,61]);
  assert.equal(missed.postHit.eligibleCues, 12);
  assert.equal(missed.postHit.count, 10);
  assert.ok(!missed.flags.includes('fast_post_hit_presses'));
  const prior = createFlipperReview();
  prior.input(1,true); prior.scoringHit(); prior.input(0,true); prior.scoringHit();
  assert.equal(prior.finish().postHit.eligibleCues, 0);
});

test('only bounded orientation grids survive validation', () => {
  const grid = {};
  for(let i=0;i<300;i++) addTouch(grid,99,199,100,200);
  addTouch(grid,0,0,200,100); addTouch(grid,200,100,200,100); addTouch(grid,-1,0,1,2);
  assert.equal(grid.portrait.at(-1),255);
  assert.equal(grid.landscape.reduce((a,b)=>a+b),1);
  assert.deepEqual(cleanTouchGrid({...grid,raw:[44,133]}), grid);
  assert.equal(cleanTouchGrid({portrait:[12],landscape:Array(GRID_SIZE**2).fill(-1)}),undefined);
});

test('heatmap resets on withdrawal or new game, ignores mouse and never persists a refused touch', t => {
  let consent = false;
  const host = new EventTarget();
  host.top=host; host.sofacetCookiePreferences={allows:()=>consent};
  for(const [k,v] of Object.entries({window:host,innerWidth:100,innerHeight:200})) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>previous ? Object.defineProperty(globalThis,k,previous) : delete globalThis[k]);
  }
  const toggle=new EventTarget(),overlay={getContext:()=>({clearRect(){},fillRect(){}})};
  const map=connectTouchHeatmap(toggle,overlay);
  const tap={pointerType:'touch',clientX:25,clientY:150};
  map.record(tap); assert.equal(map.snapshot(),undefined);
  const preferences=v=>{consent=v;host.dispatchEvent(new Event('sofacet:cookie-preferences'))};
  preferences(true); map.record({...tap,pointerType:'mouse'}); assert.equal(map.snapshot(),undefined);
  map.record(tap); assert.equal(map.snapshot().portrait.reduce((a,b)=>a+b),1);
  toggle.checked=true;toggle.dispatchEvent(new Event('change'));assert.equal(overlay.hidden,false);
  preferences(false);preferences(true);assert.equal(overlay.hidden,true);assert.equal(map.snapshot(),undefined);
  map.record(tap);map.reset();assert.equal(map.snapshot(),undefined);
});
