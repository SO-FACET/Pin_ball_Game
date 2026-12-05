import {parentPort,workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {PinballPhysics} from './game-source/src/physics.ts';
import {unpackInput} from './game-source/src/simulation.ts';
import {createFlipperReview} from './flipper-review.mjs';
const assets=new URL('./assets/',import.meta.url);
const json=name=>JSON.parse(readFileSync(new URL(name,assets),'utf8'));
const binary=name=>{const buffer=readFileSync(new URL(name,assets));return buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)};
let physics;
try{
 physics=await PinballPhysics.create(json('manifest.json'),new Float32Array(binary('collision-vertices.bin')),new Uint32Array(binary('collision-indices.bin')),json('collider-entities.json'));
 physics.start(workerData.seed);
 const review = createFlipperReview();
 for(const [bits,count] of workerData.inputs){const input=unpackInput(bits);for(let tick=0;tick<count;tick++){
  if(physics.state==='finished')throw new Error('The replay contains controls after the game ended.');
  const hits = physics.hits;
  review.input(bits, physics.state === 'playing');
  physics.tick(input);
  if (physics.hits > hits && physics.state === 'playing') review.scoringHit();
 }}
 if(physics.state!=='finished'||physics.lives!==0||physics.drains!==3)throw new Error('The replay does not use all 3 lives.');
 parentPort.postMessage({score:physics.score,ticks:Math.round(physics.time*120),inputReview:review.finish()});
}catch(error){parentPort.postMessage({error:error.message})}finally{physics?.dispose()}
