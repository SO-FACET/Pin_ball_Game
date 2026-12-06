import {HalfFloatType, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector2, Vector4, WebGLRenderTarget} from 'three';
import {cinematicGrade} from './cinematic-look.mjs';

const surfaceHeight=.85;
const crop={x:.36,y:.66,width:.30,height:.43};

// Keep the capture on the same plane as the opening's wet path. The mirrored
// view has a reversed right axis, so the composite samples it right to left.
export function createDoorwayReflection(camera,sourceProjection,frameView,referenceImage){
  const reflect=new Matrix4().makeScale(1,-1,1);
  reflect.elements[13]=2*surfaceHeight;
  const mirror=new PerspectiveCamera();
  mirror.matrix.copy(reflect).multiply(camera.matrixWorld).multiply(new Matrix4().makeScale(-1,1,1))
    .decompose(mirror.position,mirror.quaternion,mirror.scale);
  const x=(1-2*crop.x-crop.width)/crop.width;
  const y=(1-2*crop.y-crop.height)/crop.height;
  mirror.projectionMatrix.set(1/crop.width,0,0,-x,0,1/crop.height,0,-y,0,0,1,0,0,0,0,1)
    .multiply(new Matrix4().fromArray(sourceProjection));
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  mirror.updateMatrixWorld(true);

  const target=new WebGLRenderTarget(320,270,{type:HalfFloatType});
  const restTarget=target.clone();
  let capturedRest=false;
  const reference=new Texture(referenceImage);
  reference.minFilter=LinearFilter;
  reference.generateMipmaps=false;
  reference.needsUpdate=true;
  const geometry=new PlaneGeometry(2,2);
  const material=new ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{
      reflection:{value:target.texture},restReflection:{value:restTarget.texture},
      referenceFloor:{value:reference},frameView:{value:frameView},liftProgress:{value:0},
      referenceArea:{value:new Vector4(690/1920,0,580/1920,312/1080)},
      floorCrop:{value:new Vector4(crop.x,1-crop.y-crop.height,crop.width,crop.height)},
      pixelSize:{value:new Vector2(1/target.width,1/target.height)},
    },
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D reflection,restReflection,referenceFloor;
      uniform vec4 frameView,floorCrop,referenceArea;
      uniform vec2 pixelSize;
      uniform float liftProgress;
      ${cinematicGrade}
      vec4 floorSample(sampler2D capture,vec2 uv,vec2 frameUv){
        vec2 dx=vec2(pixelSize.x*1.6,0.);
        vec2 dy=vec2(0.,pixelSize.y*1.6);
        vec4 sampleColor=texture2D(capture,uv)*.40;
        sampleColor+=(texture2D(capture,uv+dx)+texture2D(capture,uv-dx)+
                      texture2D(capture,uv+dy)+texture2D(capture,uv-dy))*.15;
        vec3 reflected=sampleColor.rgb/max(sampleColor.a,.001);
        vec3 color=vec3(.0075,.007,.012)+reflected*vec3(.112,.084,.107);
        #if defined(TONE_MAPPING)
          color=toneMapping(color);
        #endif
        color=linearToOutputTexel(vec4(color,1.)).rgb;
        return vec4(gradeCinematic(color,frameUv,.2,.04),sampleColor.a*.88);
      }
      void main(){
        vec2 frameUv=frameView.xy+gl_FragCoord.xy*frameView.zw;
        vec2 uv=(frameUv-floorCrop.xy)/floorCrop.zw;
        if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))discard;
        uv.x=1.-uv.x;
        vec4 live=floorSample(reflection,uv,frameUv);
        vec4 composite=vec4(live.rgb*live.a,live.a);
        vec2 tileUv=(frameUv-referenceArea.xy)/referenceArea.zw;
        if(all(greaterThanEqual(tileUv,vec2(0.)))&&all(lessThanEqual(tileUv,vec2(1.)))){
          // Atlas columns: final opening floor, empty floor, and blurred tone offset.
          vec3 floor=texture2D(referenceFloor,vec2((1.+tileUv.x)/3.,tileUv.y)).rgb;
          vec3 liveFloor=mix(floor,live.rgb,live.a);
          vec3 tone=texture2D(referenceFloor,vec2((2.+tileUv.x)/3.,tileUv.y)).rgb-128./255.;
          vec3 correction=tone*smoothstep(0.,.6,live.a);
          // Only the closing frame needs its exact source detail. Fade that
          // detail out as the first plates lift and keep the broad floor tone.
          if(liftProgress<.16){
            vec3 source=texture2D(referenceFloor,vec2(tileUv.x/3.,tileUv.y)).rgb;
            vec4 rest=floorSample(restReflection,uv,frameUv);
            vec3 restFloor=mix(floor,rest.rgb,rest.a);
            correction=mix(source-restFloor,correction,smoothstep(0.,.16,liftProgress));
          }
          vec3 calibrated=clamp(liveFloor+correction,0.,1.);
          float edge=smoothstep(0.,.018,min(tileUv.x,1.-tileUv.x))
            *(1.-smoothstep(.94,1.,tileUv.y));
          composite=mix(composite,vec4(calibrated,1.),edge);
        }
        if(composite.a<.001)discard;
        gl_FragColor=vec4(composite.rgb/composite.a,composite.a);
      }
    `,
  });
  const composite=new Scene();
  composite.add(new Mesh(geometry,material));
  const screen=new OrthographicCamera(-1,1,1,-1,0,1);

  return {
    render(renderer,scene,liftProgress){
      material.uniforms.liftProgress.value=liftProgress;
      // The first draw uses the assembled pose before the doorway lift starts.
      if(!capturedRest){
        renderer.setRenderTarget(restTarget);
        renderer.render(scene,mirror);
        capturedRest=true;
      }
      renderer.setRenderTarget(target);
      renderer.render(scene,mirror);
      renderer.setRenderTarget(null);
      renderer.render(composite,screen);
    },
    dispose(){target.dispose();restTarget.dispose();reference.dispose();geometry.dispose();material.dispose();},
  };
}
