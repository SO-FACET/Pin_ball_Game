import {REPLAY_VERSION} from '../../game-source/src/simulation.ts';

// Rendering and analytics checks need a playable table. This synthetic game
// exists only in the browser fixture and cannot submit a score or earn rewards.
export async function provideTestGame(context) {
 await context.route('**/api/games/start', route=>route.fulfill({
  status:201, json:{id:'00000000-0000-4000-8000-000000000000',seed:7,version:REPLAY_VERSION}
 }));
}
