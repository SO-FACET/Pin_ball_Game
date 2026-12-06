import {readFile,writeFile} from 'node:fs/promises';
import {AnimationMixer,LoopOnce} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createAssemblyPoses,findAssemblyObjects} from '../entrance-source/assembly-poses.mjs';
import {JOURNEY_START_FRAME} from '../entrance-source/journey-scroll.mjs';

const directory=new URL('../assets/entrance-3d/',import.meta.url);
const frameCount=240;
const components=10; // position, quaternion and scale

function unpack(bytes){
  const jsonLength=bytes.readUInt32LE(12);
  return {json:JSON.parse(bytes.subarray(20,20+jsonLength)),body:bytes.subarray(28+jsonLength)};
}

function pack(json,body){
  const raw=Buffer.from(JSON.stringify(json)),length=Math.ceil(raw.length/4)*4;
  const header=Buffer.alloc(20+length+8);
  header.writeUInt32LE(0x46546c67,0);
  header.writeUInt32LE(2,4);
  header.writeUInt32LE(header.length+body.length,8);
  header.writeUInt32LE(length,12);
  header.writeUInt32LE(0x4e4f534a,16);
  header.fill(32,20,20+length);raw.copy(header,20);
  header.writeUInt32LE(body.length,20+length);
  header.writeUInt32LE(0x004e4942,24+length);
  return Buffer.concat([header,body]);
}

const source=unpack(await readFile(new URL('journey-compact.glb',directory)));
const ballPath=new URL('doorway-ball.glb',directory);
const ball=unpack(await readFile(ballPath));
// Node can sample the authored transforms without loading browser-only textures.
source.json.materials=source.json.materials.map(({name})=>({name}));
source.json.textures=[];source.json.images=[];
const model=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(pack(source.json,source.body)).buffer,'');
const mixer=new AnimationMixer(model.scene);
for(const clip of model.animations){
  const action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
}
const selection=findAssemblyObjects(model.scene);
const poses=createAssemblyPoses({...selection,targetFrame:JOURNEY_START_FRAME,sample:frame=>{
  mixer.setTime(frame/60);
  model.scene.updateMatrixWorld(true);
}});
const named=new Map(selection.objects.map(object=>[object.userData.source_name,object]));
const objects=ball.json.scenes[ball.json.scene].nodes.map(index=>{
  const name=ball.json.nodes[index].extras?.source_name;
  const object=named.get(name);
  if(!object)throw Error('Missing authored opening pose for '+name);
  return object;
});
const values=new Float32Array(frameCount*objects.length*components);
for(let frame=1;frame<=frameCount;frame++){
  poses.apply(frame);
  objects.forEach((object,index)=>{
    const offset=((frame-1)*objects.length+index)*components;
    object.position.toArray(values,offset);
    object.quaternion.toArray(values,offset+3);
    object.scale.toArray(values,offset+7);
  });
}
const existing=ball.json.extras.openingPoseView;
const offset=existing===undefined?ball.body.length:ball.json.bufferViews[existing].byteOffset;
const index=existing??ball.json.bufferViews.length;
ball.json.extras.openingPoseView=index;
ball.json.bufferViews[index]={buffer:0,byteOffset:offset,byteLength:values.byteLength};
const binary=Buffer.concat([ball.body.subarray(0,offset),Buffer.from(values.buffer)]);
ball.json.buffers[0].byteLength=binary.length;
const output=pack(ball.json,binary);
await writeFile(ballPath,output);
console.log('Packed '+frameCount+' doorway poses for '+objects.length+' parts ('+output.length+' bytes).');
