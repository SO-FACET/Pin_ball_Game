import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AnimationMixer,Box3,LoopOnce,Vector3,PerspectiveCamera,Quaternion} from 'three';
import {JOURNEY_START_FRAME} from '../entrance-source/journey-scroll.mjs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createAssemblyPlayback,createAssemblyPoses,findAssemblyObjects} from '../entrance-source/assembly-poses.mjs';
import {createDoorwayPlates} from '../entrance-source/doorway-plates.mjs';
import {createOpeningFraming} from '../entrance-source/opening-framing.mjs';
import {framePlacement} from '../frame-placement.js';

test('the actual compressed model supplies animated facet wrappers and a seamless relocated final pose',async()=>{
 const bytes=await readFile(new URL('../assets/entrance-3d/journey-compact.glb',import.meta.url));
 const length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length);
 // Geometry, hierarchy and animation stay unchanged. Texture loading needs a
 // browser and is irrelevant to validating the exported animation wrappers.
 json.materials=json.materials.map(material=>({name:material.name}));json.images=[];json.textures=[];
 const raw=Buffer.from(JSON.stringify(json)),padded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(padded);
 const glb=Buffer.alloc(28+padded.length+bin.length);
 glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
 glb.writeUInt32LE(padded.length,12);glb.writeUInt32LE(0x4e4f534a,16);padded.copy(glb,20);
 glb.writeUInt32LE(bin.length,20+padded.length);glb.writeUInt32LE(0x004e4942,24+padded.length);bin.copy(glb,28+padded.length);
 const data=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
 const mixer=new AnimationMixer(data.scene);
 for(const clip of data.animations){const action=mixer.clipAction(clip);action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play()}
 const selected=findAssemblyObjects(data.scene);assert.ok(selected.objects.length>30);assert.ok(selected.anchor);
 assert.ok(selected.objects.every(object=>!object.isMesh),'Animated wrappers must be selected instead of primitive children');
 let samples=0;const sample=frame=>{samples++;mixer.setTime(frame/60);data.scene.updateMatrixWorld(true)};
 sample(JOURNEY_START_FRAME);const expected=selected.objects.map(object=>object.matrix.clone());
 const positions=expected.map(matrix=>new Vector3().setFromMatrixPosition(matrix));
 const poses=createAssemblyPoses({...selected,sample,targetFrame:JOURNEY_START_FRAME}),preparedSamples=samples;
 poses.apply(120);assert.ok(selected.objects.some((object,index)=>object.position.distanceToSquared(positions[index])>.01));
 poses.apply(240);
 selected.objects.forEach((object,index)=>object.matrix.elements.forEach((value,j)=>assert.ok(Math.abs(value-expected[index].elements[j])<1e-4)));
 assert.equal(samples,preparedSamples);assert.ok(poses.byteLength<1024*1024);
 // Project the real exported emblem and ball, including short landscape and
 // ultrawide screens where a ball-centred cover crop previously hid the logo.
 sample(JOURNEY_START_FRAME);
 const fit=createOpeningFraming(data.scene,selected);
 const motion=JSON.parse(await readFile(new URL('../assets/entrance-3d/camera-motion.json',import.meta.url)));
 const framing=JSON.parse(await readFile(new URL('../assets/ball-framing.json',import.meta.url)));
 for(const frame of [334,390,450,460])for(const [width,height] of [[1288,770],[1440,900],[1920,1080],[2560,1080],[393,852],[375,667],[320,568],[844,390]]){
  sample(frame);
  const a=motion.camera.findLast(point=>point.frame<=frame),b=motion.camera.find(point=>point.frame>frame),t=(frame-a.frame)/(b.frame-a.frame);
  const camera=new PerspectiveCamera(a.fov+(b.fov-a.fov)*t,16/9,a.near,a.far);
  camera.position.fromArray(a.position).lerp(new Vector3().fromArray(b.position),t);
  camera.quaternion.fromArray(a.quaternion).slerp(new Quaternion().fromArray(b.quaternion),t);
  const originalPosition=camera.position.clone(),p=framePlacement(width,height,framing.points[frame],true);
  const view={fullWidth:p.width,fullHeight:p.height,x:-p.x,y:-p.y,width,height};
  const fitted=fit(camera,view,frame);
  assert.equal(fit(camera,view,frame),fitted,'Assembly must reuse the fixed framing');
  camera.setViewOffset(fitted.fullWidth,fitted.fullHeight,fitted.x,fitted.y,width,height);camera.updateMatrixWorld(true);
  let ballVertices=0,logoVertices=0;
  data.scene.traverse(object=>{
   if(!object.isMesh||!(object.material?.name==='Porcelain white emblem'||object.material?.name.startsWith('SOFACET ball |')))return;
   if(!selected.objects.some(parent=>object.parent===parent)){
    if(object.material.name!=='Porcelain white emblem')return;
   }
   const position=object.geometry.attributes.position,v=new Vector3();
   if(object.material.name==='Porcelain white emblem')logoVertices+=position.count;else ballVertices+=position.count;
   for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld).project(camera);
    const x=(v.x+1)*width/2,y=(1-v.y)*height/2,context=`${frame} at ${width}x${height}`;
    assert.ok(x>=-1&&x<=width+1,`horizontal clipping: ${context}`);
    assert.ok(y>=Math.max(64,Math.min(88,height*.08))-1&&y<=height-Math.min(64,height*.1)+1,`vertical clipping: ${context}`);
   }
  });
  assert.ok(ballVertices>100&&logoVertices>100,'Check both the real ball and emblem geometry');
  assert.ok(camera.position.equals(originalPosition),'Framing must retain the closer world position');
  assert.equal(fit(camera,view,640),null,'Opening fit must release before the doorway');
 }
 sample(JOURNEY_START_FRAME);
 const key=motion.camera.findLast(point=>point.frame<=JOURNEY_START_FRAME);
 const camera=new PerspectiveCamera(key.fov,16/9,key.near,key.far);
 camera.position.fromArray(key.position);camera.quaternion.fromArray(key.quaternion);camera.updateMatrixWorld(true);
 const hoverSpec=JSON.parse(await readFile(new URL('../assets/hover-spec.json',import.meta.url)));
 const hover=createDoorwayPlates(selected,poses,hoverSpec);
 const rect={width:1920,height:1080,left:0,top:0},stage={getBoundingClientRect:()=>rect};
 const center=selected.anchor.getWorldPosition(new Vector3()).project(camera);
 const pointer={x:(center.x+1)*rect.width/2,y:(1-center.y)*rect.height/2};
 const lifted=()=>selected.objects.filter((object,index)=>object.position.distanceTo(positions[index])>.01);
 const currentPose=()=>selected.objects.map(object=>object.position.toArray());
 const update=(input,elapsed,now,strength)=>{
  poses.apply(240);data.scene.updateMatrixWorld(true);
  hover.apply(input,camera,stage,elapsed,now,strength);
 };
 const assertLocalLift=()=>{
  assert.ok(lifted().length>0&&lifted().length<selected.objects.length/2,'The lift affects a local group');
  assert.ok(!lifted().includes(selected.anchor),'The core remains in place');
 };

 const ballBytes=await readFile(new URL('../assets/entrance-3d/doorway-ball.glb',import.meta.url));
 const compactBall=await new GLTFLoader().parseAsync(Uint8Array.from(ballBytes).buffer,'');
 const ballParts=findAssemblyObjects(compactBall.scene);
 const motionView=compactBall.parser.json.extras.openingPoseView;
 const packedPoses=createAssemblyPlayback(ballParts.objects,new Float32Array(await compactBall.parser.getDependency('bufferView',motionView)));
 const fullParts=new Map(selected.objects.map(object=>[object.userData.source_name,object]));
 for(const frame of [1,60,120,180,240]){
  packedPoses.apply(frame);
  poses.apply(frame);
  for(const object of ballParts.objects){
   const authored=fullParts.get(object.userData.source_name);
   assert.ok(object.position.distanceTo(authored.position)<1e-4);
   assert.ok(object.quaternion.angleTo(authored.quaternion)<1e-3);
   assert.ok(object.scale.distanceTo(authored.scale)<1e-4);
  }
 }

 update(null,0,0,0);
 assert.equal(lifted().length,0,'The doorway starts assembled while it blends in');
 const seenPlates=new Set();
 const screenCenters=selected.objects.map(object=>new Box3().setFromObject(object,true).getCenter(new Vector3()).project(camera).x);
 const sideLift=(side)=>selected.objects.reduce((sum,object,index)=>{
  return side*(screenCenters[index]-center.x)>.035?sum+object.position.distanceTo(positions[index]):sum;
 },0);
 const frontCenters=new Set(['01','03','05','07','09','10','22','33']);
 const isFrontCenter=selected.objects.map(object=>frontCenters.has(/Panel_(\d+)/.exec(object.userData.source_name)?.[1]));
 let previousPose,peakPlateCount=0,frontMotion=0,totalMotion=0,minimumFrontLift=Infinity;
 const frontAtStart=selected.objects.map((_,index)=>index).filter(index=>isFrontCenter[index]);
 const waveSamples=['11','07','36'].map(number=>({
  index:selected.objects.findIndex(object=>object.userData.source_name.includes('Panel_'+number)),
  time:0,lift:0,
 }));
 // Exercise the staggered startup and then two loops at the render loop rate.
 for(let now=0;now<=23000;now+=16){
  update(null,now===0?0:16,now);
  const moving=lifted();
  if(now>=5000)assert.ok(moving.length>=1,'The travelling wave keeps the idle ball in motion');
  const left=sideLift(-1),right=sideLift(1);
  if(now>=5000)assert.ok(Math.min(left,right)>.2*Math.max(left,right),`Idle motion stays visible on both sides at ${now}ms (${left}, ${right})`);
  peakPlateCount=Math.max(peakPlateCount,moving.length);
  if(now>=9000&&now<18000)for(const sample of waveSamples){
   const lift=selected.objects[sample.index].position.distanceTo(positions[sample.index]);
   if(lift>sample.lift){sample.time=now;sample.lift=lift;}
  }
  for(const object of moving)seenPlates.add(object);
  const pose=currentPose();
  const frontLift=frontAtStart.reduce((sum,index)=>sum+selected.objects[index].position.distanceTo(positions[index]),0);
  if(now>=5000)minimumFrontLift=Math.min(minimumFrontLift,frontLift);
  if(previousPose)pose.forEach((position,index)=>{
   const distance=new Vector3().fromArray(position).distanceTo(new Vector3().fromArray(previousPose[index]));
   if(now>=5000){
    assert.ok(distance<.02,'The looping lift moves continuously between frames');
    totalMotion+=distance;
    if(isFrontCenter[index])frontMotion+=distance;
   }
  });
  previousPose=pose;
 }
 assert.equal(seenPlates.size,31);
 const [leftPeak,frontPeak,rightPeak]=waveSamples.map(sample=>sample.time);
 const leftToFront=(frontPeak-leftPeak+9000)%9000,rightAfterFront=(rightPeak-frontPeak+9000)%9000;
 assert.ok(leftToFront>500&&rightAfterFront>500&&leftToFront+rightAfterFront<4500,
  `The crest crosses the front between the left and right plates (${leftPeak}, ${frontPeak}, ${rightPeak})`);
 const frontShare=frontMotion/totalMotion;
 assert.ok(frontShare>=.20&&frontShare<=.33,`The front participates without dominating the wave (${frontShare})`);
 assert.ok(minimumFrontLift>.15,`The front stays active as the emphasis moves across the sides (${minimumFrontLift})`);
 assert.ok(peakPlateCount>=30&&peakPlateCount<=32,`About 72% of the 43 plates lift together (peak ${peakPlateCount})`);
 const beforeHover=currentPose();
 update(pointer,0,23000);
 assert.deepEqual(currentPose(),beforeHover,'Taking over with the cursor preserves the current pose');
 for(let now=23016;now<=23900;now+=16)update(pointer,16,now);
 assertLocalLift();
 const beforeRelease=currentPose();
 update(null,0,23896);
 assert.deepEqual(currentPose(),beforeRelease,'Releasing the cursor preserves the current pose');
 for(let now=23912;now<=24900;now+=16)update(null,16,now);
 assert.ok(lifted().length>=1&&lifted().length<=peakPlateCount,'Releasing the cursor returns to the softer idle motion');
 mixer.stopAllAction();mixer.uncacheRoot(data.scene);
});
