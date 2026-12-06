import {downloadModel} from './download-model.mjs';

export const doorwayAssets={
  model:'/assets/entrance-3d/doorway-loader.glb?v=rest-1',
  backdrop:'/assets/entrance-video/doorway-background.webp',
  floor:'/assets/entrance-video/doorway-floor-calibration.webp',
};

export function loadDoorwayAssets({sizes,signal,onHalfReady}){
  const total=sizes.reduce((sum,size)=>sum+size,0);
  const loaded=sizes.map(()=>0);
  function progress(index,fraction=1){
    loaded[index]=sizes[index]*fraction;
    if(loaded.reduce((sum,size)=>sum+size,0)*2>=total)onHalfReady();
  }
  async function image(url,index){
    const img=new Image();
    img.alt='';
    img.fetchPriority='high';
    const cancel=()=>img.removeAttribute('src');
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    try{
      img.src=url;
      await img.decode();
    }finally{signal.removeEventListener('abort',cancel);}
    progress(index);
    return img;
  }
  const renderer=import('./doorway-renderer.mjs').then(module=>{
    progress(0);
    return module.createDoorwayRenderer;
  });
  const model=downloadModel(doorwayAssets.model,{
    signal,onProgress:percent=>{if(percent!==null)progress(1,percent/100);},
    fetchImpl:(url,options)=>fetch(url,{...options,priority:'high'}),
  }).then(bytes=>{progress(1);return bytes;});
  return Promise.all([renderer,model,image(doorwayAssets.backdrop,2),image(doorwayAssets.floor,3)])
    .then(([createRenderer,bytes,backdrop,floorReference])=>({createRenderer,bytes,backdrop,floorReference}));
}
