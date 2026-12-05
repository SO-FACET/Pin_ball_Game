import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {createAssemblyPlayback,findAssemblyObjects} from './assembly-poses.mjs';
import {createDoorwayPlates} from './doorway-plates.mjs';
import {cinematicGrade} from './cinematic-look.mjs';
import {createDoorwayReflection} from './doorway-reflection.mjs';

// Restrict the alpha canvas to the ball and its reflection.
const bounds={x:.35,y:.31,width:.31,height:.69};

function makeLight(data){
  const color=new THREE.Color().fromArray(data.color);
  let light;
  switch(data.type){
    case 'HemisphereLight':
      light=new THREE.HemisphereLight(color,new THREE.Color().fromArray(data.ground),data.intensity);
      break;
    case 'DirectionalLight':
      light=new THREE.DirectionalLight(color,data.intensity);
      break;
    case 'PointLight':
      light=new THREE.PointLight(color,data.intensity,data.distance,data.decay);
      break;
    case 'RectAreaLight':
      light=new THREE.RectAreaLight(color,data.intensity,data.width,data.height);
      break;
    default:
      throw Error('Unexpected doorway light: '+data.type);
  }
  light.position.fromArray(data.position);
  light.quaternion.fromArray(data.quaternion);
  return light;
}

function makeCoreGlow(material){
  const glow=material.clone();
  glow.emissive.set('#958cff');
  glow.emissiveIntensity=.85;
  return glow;
}

export async function createDoorwayRenderer({stage,signal,bytes,backdrop,floorReference}){
  signal.throwIfAborted();
  const {scene:model,parser}=await new GLTFLoader().parseAsync(bytes,'');
  signal.throwIfAborted();
  const data=parser.json.extras;
  const parts=findAssemblyObjects(model);
  parts.anchor.traverse(object=>{
    if(!object.isMesh)return;
    object.material=Array.isArray(object.material)
      ?object.material.map(makeCoreGlow):makeCoreGlow(object.material);
  });
  const rest=await parser.getDependency('bufferView',data.doorwayRestPoseView);
  signal.throwIfAborted();
  const poses=createAssemblyPlayback(parts.objects,new Float32Array(rest),1);
  const plates=createDoorwayPlates(parts,poses,{response:data.response});
  // Three only applies environment lighting when the model is inside a Scene.
  const scene=new THREE.Scene();
  scene.add(model);
  const camera=new THREE.PerspectiveCamera();
  camera.matrix.fromArray(data.camera.matrix).decompose(camera.position,camera.quaternion,camera.scale);
  camera.near=data.camera.near;
  camera.far=data.camera.far;
  const x=(bounds.x*2+bounds.width-1)/bounds.width;
  const y=(1-bounds.y*2-bounds.height)/bounds.height;
  // Crop the original projection in clip space so the still and ball stay
  // aligned even when the page crops the full 16:9 entrance frame.
  camera.projectionMatrix.set(1/bounds.width,0,0,-x,0,1/bounds.height,0,-y,0,0,1,0,0,0,0,1)
    .multiply(new THREE.Matrix4().fromArray(data.camera.projection));
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
  for(const light of data.lights)scene.add(makeLight(light));
  const materials=new Set(),geometries=new Set();
  scene.traverse(object=>{
    if(!object.isMesh)return;
    geometries.add(object.geometry);
    for(const material of [object.material].flat())materials.add(material);
  });
  const gradeView=new THREE.Vector4(bounds.x,1-bounds.y-bounds.height,0,0);
  const reflection=createDoorwayReflection(camera,data.camera.projection,gradeView,floorReference);
  for(const material of materials)material.onBeforeCompile=shader=>{
    shader.uniforms.doorwayGradeView={value:gradeView};
    shader.fragmentShader=`uniform vec4 doorwayGradeView;
${cinematicGrade}`+shader.fragmentShader
      .replace('#include <colorspace_fragment>',`#include <colorspace_fragment>
        vec2 frameUv=doorwayGradeView.xy+gl_FragCoord.xy*doorwayGradeView.zw;
        gl_FragColor.rgb=gradeCinematic(gl_FragColor.rgb,frameUv,.2,.04);`);
  };

  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  const canvas=renderer.domElement;
  renderer.setClearColor(0,0);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=data.exposure;
  RectAreaLightUniformsLib.init();
  const pmrem=new THREE.PMREMGenerator(renderer);
  const room=new RoomEnvironment();
  const environment=pmrem.fromScene(room,.04);
  room.dispose();
  pmrem.dispose();
  scene.environment=environment.texture;
  scene.environmentIntensity=data.environmentIntensity;
  Object.assign(canvas.style,{left:bounds.x*100+'%',top:bounds.y*100+'%',width:bounds.width*100+'%',height:bounds.height*100+'%'});
  stage.append(backdrop,canvas);
  function resize(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const ratio=Math.min(devicePixelRatio||1,1920*bounds.width/width);
    renderer.setDrawingBufferSize(width,height,ratio);
    gradeView.z=bounds.width/canvas.width;
    gradeView.w=bounds.height/canvas.height;
  }
  function draw(strength=0){
    reflection.render(renderer,scene,strength);
    renderer.autoClear=false;
    renderer.render(scene,camera);
    renderer.autoClear=true;
  }
  let lastStrength=0;
  resize();
  draw();
  return {
    renderer,resize,
    containsPointer:pointer=>plates.containsPointer(pointer,camera,canvas),
    renderDoorway(pointer,elapsed,now,strength=1){
      plates.restore();
      scene.updateMatrixWorld(true);
      plates.apply(pointer,camera,canvas,elapsed,now,strength);
      lastStrength=strength;
      draw(strength);
      return true;
    },
    captureSettle(){
      const apply=plates.captureSettle(),strength=lastStrength;
      return progress=>{
        apply(progress);
        draw(strength*(1-progress));
      };
    },
    resetDoorway:()=>plates.reset(),
    dispose(){
      geometries.forEach(geometry=>geometry.dispose());
      materials.forEach(material=>material.dispose());
      environment.dispose();
      reflection.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
