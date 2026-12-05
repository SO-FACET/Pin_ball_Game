import {Box3, MathUtils, Quaternion, Raycaster, Vector2, Vector3} from 'three';

const idlePlateNumbers=new Set(['01','02','03','04','05','06','07','08','09','10','11','12',
  '13','14','15','16','22','23','24','25','26','27','30','33','34','35','36','37','38','39','40']);
const idlePeriod=9000,idleLift=.72;
const idleDriftPeriod=15000,idleDriftLift=.045;
const waveWidth=.42; // Fraction of the loop for the crest to cross the ball.
const idleBase=.23; // A little lift keeps the side behind the crest active.
const idleStartDuration=1200;
const hoverEnterDuration=640,hoverExitDuration=820;
const hoverStagger=.34; // Fraction of the handoff spent spreading across the shell.

export function createDoorwayPlates({objects,anchor},poses,hoverSpec){
  poses.apply(240);
  anchor.parent.updateWorldMatrix(true,true);
  const ball=new Box3(),meshes=[];
  const parts=objects.map(object=>({
    object,rest:object.position.clone(),restRotation:object.quaternion.clone(),restScale:object.scale.clone(),
  }));
  const panels=parts.filter(({object})=>object!==anchor).map((part,index)=>{
    const bounds=new Box3().setFromObject(part.object,true);
    ball.union(bounds);
    part.object.traverse(child=>{if(child.isMesh)meshes.push(child);});
    return Object.assign(part,{center:bounds.getCenter(new Vector3()),weight:0,phase:index*.8,
      peak:part.rest.clone(),rotation:part.restRotation.clone(),hoverDelay:0});
  });
  const center=ball.getCenter(new Vector3());
  const radius=ball.getSize(new Vector3()).length()/(2*Math.sqrt(3));
  for(const panel of panels){
    const {source_name,doorwayPeak}=panel.object.userData;
    if(doorwayPeak){
      panel.peak.fromArray(doorwayPeak.position);
      panel.rotation.fromArray(doorwayPeak.quaternion);
    }else{
      const frame=hoverSpec.plates?.[source_name]?.peakFrame;
      if(frame===undefined)continue;
      poses.apply(frame);
      panel.peak.copy(panel.object.position);
      panel.rotation.copy(panel.object.quaternion);
    }
    const maxLift=radius*.48/panel.object.parent.matrixWorld.getMaxScaleOnAxis();
    panel.peak.sub(panel.rest).clampLength(0,maxLift).add(panel.rest);
  }
  poses.apply(240);

  const idlePanels=panels.filter(({object})=>
    idlePlateNumbers.has(/Panel_(\d+)/.exec(object.userData.source_name)?.[1]));
  let waveAligned=false;
  const ray=new Raycaster(),intersections=[];
  const pointerAim=new Vector2(),aim=new Vector2();
  const hoverPosition=new Vector3(),hoverRotation=new Quaternion();
  let idleTime=0,idleDriftTime=0,idleAge=0,hoverProgress=0,hasAim=false;

  function aimAt(pointer,stage){
    const rect=stage.getBoundingClientRect();
    if(!rect.width||!rect.height)return false;
    pointerAim.set((pointer.x-rect.left)/rect.width*2-1,1-(pointer.y-rect.top)/rect.height*2);
    return Math.abs(pointerAim.x)<=1&&Math.abs(pointerAim.y)<=1;
  }
  function hitAt(screenPoint,camera){
    ray.setFromCamera(screenPoint,camera);
    intersections.length=0;
    ray.intersectObjects(meshes,false,intersections);
    return intersections[0]?.point;
  }

  return {
    containsPointer(pointer,camera,stage){
      if(!aimAt(pointer,stage))return false;
      ray.setFromCamera(pointerAim,camera);
      return ray.ray.distanceSqToPoint(center)<=radius*radius;
    },
    apply(pointer,camera,stage,elapsed,now,strength=1){
      let impact;
      if(pointer){
        camera.updateMatrixWorld(true);
        if(aimAt(pointer,stage)&&hitAt(pointerAim,camera)){
          if(hasAim)aim.lerp(pointerAim,1-Math.exp(-elapsed/85));
          else aim.copy(pointerAim);
          impact=hitAt(aim,camera);
        }
      }
      hasAim=!!impact;
      // Keep the same wave origin until the handoff finishes, even if the cursor moves.
      if(impact&&hoverProgress===0){
        for(const panel of panels){
          const distance=panel.center.distanceTo(impact);
          panel.hoverDelay=hoverStagger*MathUtils.clamp(distance/(2*radius),0,1);
        }
      }
      const progressStep=impact?elapsed/hoverEnterDuration:-elapsed/hoverExitDuration;
      hoverProgress=MathUtils.clamp(hoverProgress+progressStep,0,1);
      const hoverBlend=MathUtils.smoothstep(hoverProgress,0,1);
      // Ease the wave to a pause as the cursor takes over, then ease it back in.
      const idleStep=elapsed*(1-hoverBlend);
      idleTime=(idleTime+idleStep)%idlePeriod;
      idleDriftTime+=idleStep;
      idleAge=Math.min(idlePeriod*waveWidth+idleStartDuration,idleAge+idleStep);
      poses.apply(240);
      if(!waveAligned){
        camera.updateMatrixWorld(true);
        const right=new Vector3().setFromMatrixColumn(camera.matrixWorld,0).normalize();
        for(const panel of idlePanels){
          const across=.5+(panel.center.dot(right)-center.dot(right))/(2*radius);
          panel.waveDelay=waveWidth*MathUtils.clamp(across,0,1);
          panel.startDelay=panel.waveDelay*idlePeriod;
          const number=Number(/Panel_(\d+)/.exec(panel.object.userData.source_name)?.[1]||0);
          panel.driftPhase=number*2.399963229728653;
        }
        waveAligned=true;
      }
      for(const {object,rest,restRotation,peak,rotation,waveDelay,startDelay,driftPhase} of idlePanels){
        const phase=idleTime/idlePeriod-waveDelay;
        const crest=(1+Math.cos(2*Math.PI*phase))*.5;
        const start=MathUtils.smoothstep(idleAge-startDelay,0,idleStartDuration);
        const waveLift=idleLift*MathUtils.lerp(idleBase,1,crest);
        const drift=idleDriftLift*Math.sin(2*Math.PI*idleDriftTime/idleDriftPeriod+driftPhase);
        const lift=MathUtils.clamp(waveLift+drift,0,idleLift)*start;
        object.position.copy(rest).lerp(peak,lift);
        object.quaternion.copy(restRotation).slerp(rotation,lift);
      }
      const response=1-Math.exp(-hoverSpec.response*elapsed/1000);
      for(const panel of panels){
        if(impact){
          const target=1-MathUtils.smoothstep(panel.center.distanceTo(impact)/radius,.2,.92);
          panel.weight=MathUtils.lerp(panel.weight,target,response);
        }else if(hoverProgress===0){
          // Keep the last local lift until the wave has fully taken over.
          panel.weight=0;
        }
        const lift=panel.weight*(.94+.06*Math.sin(now*.0028+panel.phase));
        hoverPosition.copy(panel.rest).lerp(panel.peak,lift);
        hoverRotation.copy(panel.restRotation).slerp(panel.rotation,lift);
        // Local plates take over first. Running this in reverse brings idle back from the outside in.
        const panelBlend=MathUtils.smootherstep(hoverProgress,panel.hoverDelay,panel.hoverDelay+1-hoverStagger);
        panel.object.position.lerp(hoverPosition,panelBlend);
        panel.object.quaternion.slerp(hoverRotation,panelBlend);
      }
      for(const part of parts){
        const {object,rest,restRotation,restScale}=part;
        const assemblyStrength=part.object===anchor?strength*(1-hoverBlend):strength;
        object.position.lerp(rest,1-assemblyStrength);
        object.quaternion.slerp(restRotation,1-assemblyStrength);
        object.scale.lerp(restScale,1-strength*(1-hoverBlend));
        object.updateMatrix();
      }
    },
    captureSettle(){
      // Use the pose the visitor just saw, even when they scroll during hover.
      const starts=parts.map(({object})=>({
        position:object.position.clone(),
        rotation:object.quaternion.clone(),
        scale:object.scale.clone(),
      }));
      return progress=>{
        parts.forEach(({object,rest,restRotation,restScale},index)=>{
          const {position,rotation,scale}=starts[index];
          object.position.lerpVectors(position,rest,progress);
          object.quaternion.slerpQuaternions(rotation,restRotation,progress);
          object.scale.lerpVectors(scale,restScale,progress);
          object.updateMatrix();
        });
      };
    },
    restore(){poses.apply(240);},
    reset(){
      idleTime=0;idleDriftTime=0;idleAge=0;hoverProgress=0;hasAim=false;
      for(const panel of panels)panel.weight=0;
    },
  };
}
