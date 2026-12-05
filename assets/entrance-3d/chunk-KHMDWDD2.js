import{$ as re,F as N,L as $,N as J,P as K,Q as M,R as Q,S as X,T as Y,U as Z,_ as ee,ba as te,ca as oe,da as ie,ea as ae,f as _,ga as ne,h as W,ha as ce,k as j,ka as S,p as q,s as O,t as E,u as B,v as w,y as H,z as A}from"./chunk-IFBFB6MH.js";var me=.85,c={x:.36,y:.66,width:.3,height:.43};function se(r,i,m,U){let R=new w().makeScale(1,-1,1);R.elements[13]=2*me;let a=new M;a.matrix.copy(R).multiply(r.matrixWorld).multiply(new w().makeScale(-1,1,1)).decompose(a.position,a.quaternion,a.scale);let T=(1-2*c.x-c.width)/c.width,s=(1-2*c.y-c.height)/c.height;a.projectionMatrix.set(1/c.width,0,0,-T,0,1/c.height,0,-s,0,0,1,0,0,0,0,1).multiply(new w().fromArray(i)),a.projectionMatrixInverse.copy(a.projectionMatrix).invert(),a.updateMatrixWorld(!0);let d=new B(320,270,{type:j}),y=d.clone(),C=!1,p=new O(U);p.minFilter=W,p.generateMipmaps=!1,p.needsUpdate=!0;let f=new $(2,2),t=new J({transparent:!0,depthTest:!1,depthWrite:!1,uniforms:{reflection:{value:d.texture},restReflection:{value:y.texture},referenceFloor:{value:p},frameView:{value:m},liftProgress:{value:0},referenceArea:{value:new E(690/1920,0,580/1920,312/1080)},floorCrop:{value:new E(c.x,1-c.y-c.height,c.width,c.height)},pixelSize:{value:new q(1/d.width,1/d.height)}},vertexShader:"void main(){gl_Position=vec4(position.xy,0.,1.);}",fragmentShader:`
      uniform sampler2D reflection,restReflection,referenceFloor;
      uniform vec4 frameView,floorCrop,referenceArea;
      uniform vec2 pixelSize;
      uniform float liftProgress;
      ${S}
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
    `}),b=new A;b.add(new N(f,t));let F=new X(-1,1,1,-1,0,1);return{render(v,x,h){t.uniforms.liftProgress.value=h,C||(v.setRenderTarget(y),v.render(x,a),C=!0),v.setRenderTarget(d),v.render(x,a),v.setRenderTarget(null),v.render(b,F)},dispose(){d.dispose(),y.dispose(),p.dispose(),f.dispose(),t.dispose()}}}var o={x:.35,y:.31,width:.31,height:.69};function pe(r){let i=new H().fromArray(r.color),m;switch(r.type){case"HemisphereLight":m=new K(i,new H().fromArray(r.ground),r.intensity);break;case"DirectionalLight":m=new Y(i,r.intensity);break;case"PointLight":m=new Q(i,r.intensity,r.distance,r.decay);break;case"RectAreaLight":m=new Z(i,r.intensity,r.width,r.height);break;default:throw Error("Unexpected doorway light: "+r.type)}return m.position.fromArray(r.position),m.quaternion.fromArray(r.quaternion),m}function le(r){let i=r.clone();return i.emissive.set("#958cff"),i.emissiveIntensity=.85,i}async function Te({stage:r,signal:i,bytes:m,backdrop:U,floorReference:R}){i.throwIfAborted();let{scene:a,parser:T}=await new te().parseAsync(m,"");i.throwIfAborted();let s=T.json.extras,d=ae(a);d.anchor.traverse(e=>{e.isMesh&&(e.material=Array.isArray(e.material)?e.material.map(le):le(e.material))});let y=await T.getDependency("bufferView",s.doorwayRestPoseView);i.throwIfAborted();let C=ne(d.objects,new Float32Array(y),1),p=ce(d,C,{response:s.response}),f=new A;f.add(a);let t=new M;t.matrix.fromArray(s.camera.matrix).decompose(t.position,t.quaternion,t.scale),t.near=s.camera.near,t.far=s.camera.far;let b=(o.x*2+o.width-1)/o.width,F=(1-o.y*2-o.height)/o.height;t.projectionMatrix.set(1/o.width,0,0,-b,0,1/o.height,0,-F,0,0,1,0,0,0,0,1).multiply(new w().fromArray(s.camera.projection)),t.projectionMatrixInverse.copy(t.projectionMatrix).invert(),t.updateMatrixWorld(!0);for(let e of s.lights)f.add(pe(e));let v=new Set,x=new Set;f.traverse(e=>{if(e.isMesh){x.add(e.geometry);for(let l of[e.material].flat())v.add(l)}});let h=new E(o.x,1-o.y-o.height,0,0),L=se(t,s.camera.projection,h,R);for(let e of v)e.onBeforeCompile=l=>{l.uniforms.doorwayGradeView={value:h},l.fragmentShader=`uniform vec4 doorwayGradeView;
${S}`+l.fragmentShader.replace("#include <colorspace_fragment>",`#include <colorspace_fragment>
        vec2 frameUv=doorwayGradeView.xy+gl_FragCoord.xy*doorwayGradeView.zw;
        gl_FragColor.rgb=gradeCinematic(gl_FragColor.rgb,frameUv,.2,.04);`)};let n=new re({alpha:!0,antialias:!0}),u=n.domElement;n.setClearColor(0,0),n.toneMapping=_,n.toneMappingExposure=s.exposure,ie.init();let V=new ee(n),G=new oe,z=V.fromScene(G,.04);G.dispose(),V.dispose(),f.environment=z.texture,f.environmentIntensity=s.environmentIntensity,Object.assign(u.style,{left:o.x*100+"%",top:o.y*100+"%",width:o.width*100+"%",height:o.height*100+"%"}),r.append(U,u);function k(){let e=u.clientWidth,l=u.clientHeight;if(!e||!l)return;let g=Math.min(devicePixelRatio||1,1920*o.width/e);n.setDrawingBufferSize(e,l,g),h.z=o.width/u.width,h.w=o.height/u.height}function D(e=0){L.render(n,f,e),n.autoClear=!1,n.render(f,t),n.autoClear=!0}let I=0;return k(),D(),{renderer:n,resize:k,containsPointer:e=>p.containsPointer(e,t,u),renderDoorway(e,l,g,P=1){return p.restore(),f.updateMatrixWorld(!0),p.apply(e,t,u,l,g,P),I=P,D(P),!0},captureSettle(){let e=p.captureSettle(),l=I;return g=>{e(g),D(l*(1-g))}},resetDoorway:()=>p.reset(),dispose(){x.forEach(e=>e.dispose()),v.forEach(e=>e.dispose()),z.dispose(),L.dispose(),n.dispose(),n.forceContextLoss()}}}export{Te as createDoorwayRenderer};
