!function(){try{var e="undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof globalThis?globalThis:"undefined"!=typeof self?self:{},n=(new e.Error).stack;n&&(e._posthogChunkIds=e._posthogChunkIds||{},e._posthogChunkIds[n]="46e29549-7521-51ec-8bc8-8b7af7e621a4")}catch(e){}}();import{$ as ee,F as B,L as N,N as $,P as J,Q as A,R as K,S as Q,T as X,U as Y,_ as Z,ba as re,ca as te,da as oe,ea as ie,f as I,ga as ae,h as _,ha as ne,k as W,ka as M,p as j,s as q,t as x,u as O,v as g,y as D,z as b}from"./chunk-QMOJ6R4W-ph2ac3af20ed.js";var le=.85,s={x:.36,y:.66,width:.3,height:.43};function se(r,i,l,U){let E=new g().makeScale(1,-1,1);E.elements[13]=2*le;let a=new A;a.matrix.copy(E).multiply(r.matrixWorld).multiply(new g().makeScale(-1,1,1)).decompose(a.position,a.quaternion,a.scale);let R=(1-2*s.x-s.width)/s.width,c=(1-2*s.y-s.height)/s.height;a.projectionMatrix.set(1/s.width,0,0,-R,0,1/s.height,0,-c,0,0,1,0,0,0,0,1).multiply(new g().fromArray(i)),a.projectionMatrixInverse.copy(a.projectionMatrix).invert(),a.updateMatrixWorld(!0);let f=new O(320,270,{type:W}),w=f.clone(),T=!1,p=new q(U);p.minFilter=_,p.generateMipmaps=!1,p.needsUpdate=!0;let m=new N(2,2),t=new $({transparent:!0,depthTest:!1,depthWrite:!1,uniforms:{reflection:{value:f.texture},restReflection:{value:w.texture},referenceFloor:{value:p},frameView:{value:l},liftProgress:{value:0},referenceArea:{value:new x(690/1920,0,580/1920,312/1080)},floorCrop:{value:new x(s.x,1-s.y-s.height,s.width,s.height)},pixelSize:{value:new j(1/f.width,1/f.height)}},vertexShader:"void main(){gl_Position=vec4(position.xy,0.,1.);}",fragmentShader:`
      uniform sampler2D reflection,restReflection,referenceFloor;
      uniform vec4 frameView,floorCrop,referenceArea;
      uniform vec2 pixelSize;
      uniform float liftProgress;
      ${M}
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
    `}),C=new b;C.add(new B(m,t));let F=new Q(-1,1,1,-1,0,1);return{render(d,y,h){t.uniforms.liftProgress.value=h,T||(d.setRenderTarget(w),d.render(y,a),T=!0),d.setRenderTarget(f),d.render(y,a),d.setRenderTarget(null),d.render(C,F)},dispose(){f.dispose(),w.dispose(),p.dispose(),m.dispose(),t.dispose()}}}var o={x:.35,y:.31,width:.31,height:.69};function me(r){let i=new D().fromArray(r.color),l;switch(r.type){case"HemisphereLight":l=new J(i,new D().fromArray(r.ground),r.intensity);break;case"DirectionalLight":l=new X(i,r.intensity);break;case"PointLight":l=new K(i,r.intensity,r.distance,r.decay);break;case"RectAreaLight":l=new Y(i,r.intensity,r.width,r.height);break;default:throw Error("Unexpected doorway light: "+r.type)}return l.position.fromArray(r.position),l.quaternion.fromArray(r.quaternion),l}function ce(r){let i=r.clone();return i.emissive.set("#958cff"),i.emissiveIntensity=.85,i}async function Re({stage:r,signal:i,bytes:l,backdrop:U,floorReference:E}){i.throwIfAborted();let{scene:a,parser:R}=await new re().parseAsync(l,"");i.throwIfAborted();let c=R.json.extras,f=ie(a);f.anchor.traverse(e=>{e.isMesh&&(e.material=Array.isArray(e.material)?e.material.map(ce):ce(e.material))});let w=await R.getDependency("bufferView",c.doorwayRestPoseView);i.throwIfAborted();let T=ae(f.objects,new Float32Array(w),1),p=ne(f,T,{response:c.response}),m=new b;m.add(a);let t=new A;t.matrix.fromArray(c.camera.matrix).decompose(t.position,t.quaternion,t.scale),t.near=c.camera.near,t.far=c.camera.far;let C=(o.x*2+o.width-1)/o.width,F=(1-o.y*2-o.height)/o.height;t.projectionMatrix.set(1/o.width,0,0,-C,0,1/o.height,0,-F,0,0,1,0,0,0,0,1).multiply(new g().fromArray(c.camera.projection)),t.projectionMatrixInverse.copy(t.projectionMatrix).invert(),t.updateMatrixWorld(!0);for(let e of c.lights)m.add(me(e));let d=new Set,y=new Set;m.traverse(e=>{if(e.isMesh){y.add(e.geometry);for(let v of[e.material].flat())d.add(v)}});let h=new x(o.x,1-o.y-o.height,0,0),P=se(t,c.camera.projection,h,E);for(let e of d)e.onBeforeCompile=v=>{v.uniforms.doorwayGradeView={value:h},v.fragmentShader=`uniform vec4 doorwayGradeView;
${M}`+v.fragmentShader.replace("#include <colorspace_fragment>",`#include <colorspace_fragment>
        vec2 frameUv=doorwayGradeView.xy+gl_FragCoord.xy*doorwayGradeView.zw;
        gl_FragColor.rgb=gradeCinematic(gl_FragColor.rgb,frameUv,.2,.04);`)};let n=new ee({alpha:!0,antialias:!0}),u=n.domElement;n.setClearColor(0,0),n.toneMapping=I,n.toneMappingExposure=c.exposure,oe.init();let H=new Z(n),L=new te,V=H.fromScene(L,.04);L.dispose(),H.dispose(),m.environment=V.texture,m.environmentIntensity=c.environmentIntensity,Object.assign(u.style,{left:o.x*100+"%",top:o.y*100+"%",width:o.width*100+"%",height:o.height*100+"%"}),r.append(U,u);function G(){let e=u.clientWidth,v=u.clientHeight;if(!e||!v)return;let S=Math.min(devicePixelRatio||1,1920*o.width/e);n.setDrawingBufferSize(e,v,S),h.z=o.width/u.width,h.w=o.height/u.height}function z(e=0){P.render(n,m,e),n.autoClear=!1,n.render(m,t),n.autoClear=!0}return G(),z(),{renderer:n,resize:G,containsPointer:e=>p.containsPointer(e,t,u),renderDoorway(e,v,S,k=1){return p.restore(),m.updateMatrixWorld(!0),p.apply(e,t,u,v,S,k),z(k),!0},resetDoorway:()=>p.reset(),dispose(){y.forEach(e=>e.dispose()),d.forEach(e=>e.dispose()),V.dispose(),P.dispose(),n.dispose(),n.forceContextLoss()}}}export{Re as createDoorwayRenderer};

//# chunkId=46e29549-7521-51ec-8bc8-8b7af7e621a4