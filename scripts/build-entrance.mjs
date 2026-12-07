import {buildBrowserScripts as build} from './source-maps.mjs';
import {build as buildLocal} from 'esbuild-wasm';
import {withGameLoader} from './game-loader-shell.mjs';
import {withEntrancePresentation} from './entrance-presentation.mjs';
import {brotliCompressSync,constants} from 'node:zlib';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {basename,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareDoorwayLoaderAsset} from './doorway-loader-asset.mjs';
import {doorwayAssets} from '../entrance-source/doorway-assets.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const localPreview=process.argv.includes('--local-preview');
// Refresh the shared loader's CSS and content hash on non-Vite pages too.
if(!localPreview)for(const page of ['index.html','privacy.html','terms.html','launching-soon.html','first-cuts-confirmation.html']){
  const file=resolve(root,page);
  await writeFile(file,withGameLoader(await readFile(file,'utf8'),{siteSound:page!=='index.html'}));
}
const output=resolve(root,'assets/entrance-3d');
await mkdir(output,{recursive:true});
await prepareDoorwayLoaderAsset(output);
// Only this route imports the Three.js bundle. Shared presentation modules stay
// external so both entrances use the same fonts, copy, video opening and audio.
const options={absWorkingDir:root,entryPoints:{entry:'entrance-source/entrance.mjs',startup:'entrance-source/startup.mjs'},outdir:output,
  bundle:true,splitting:true,format:'esm',target:'es2022',minify:true,write:false,metafile:true,
  external:['/assets/*','/frame-placement.js','/sounds/*'],
  entryNames:'entry-[hash]',chunkNames:'chunk-[hash]',assetNames:'asset-[hash]',
};
const result=localPreview?await buildLocal(options):await build(options,{label:'entrance'});
if(localPreview)await Promise.all(result.outputFiles.map(file=>writeFile(file.path,file.contents)));
// Build optional static sidecars. Delivery is configured separately by the host.
await Promise.all(result.outputFiles.filter(file=>file.path.endsWith('.js')).map(file=>
  writeFile(file.path+'.br',brotliCompressSync(file.contents,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}))));
const entry=Object.entries(result.metafile.outputs).find(([,file])=>file.entryPoint==='entrance-source/entrance.mjs')?.[0];
if(!entry)throw Error('Entrance build did not produce an entry module.');
const css=await readFile(resolve(root,'entrance-source/entrance.css'),'utf8');
const startup=Object.entries(result.metafile.outputs).find(([,file])=>file.entryPoint==='entrance-source/startup.mjs')?.[0];
if(!startup)throw Error('Entrance build did not produce its startup module.');
const outputs=new Map(Object.entries(result.metafile.outputs).map(([path,file])=>[resolve(root,path),file]));
const doorwayEntry=[...outputs].find(([,file])=>file.entryPoint==='entrance-source/doorway-renderer.mjs')?.[0];
const counted=new Set();
function moduleBytes(path){
  if(counted.has(path))return 0;
  counted.add(path);
  const file=outputs.get(path);
  if(!file)throw Error('Missing doorway bundle dependency: '+path);
  return file.bytes+file.imports.filter(item=>!item.external&&item.kind==='import-statement')
    .reduce((sum,item)=>sum+moduleBytes(resolve(root,item.path)),0);
}
if(!doorwayEntry)throw Error('Entrance build did not produce a doorway renderer.');
const doorwaySizes=[moduleBytes(doorwayEntry),...await Promise.all(Object.values(doorwayAssets).map(async(url,index)=>{
  const path=resolve(root,url.slice(1).split('?')[0]+(index===0?'.br':''));
  return (await stat(path)).size;
}))];
const source=await readFile(resolve(root,'index.html'),'utf8');
let sharedStyles='';
for(const [,href] of source.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)){
  const path=href.split('?')[0].replace(/^\.?\//,'');
  if(path==='assets/typography.css')continue;
  let style=await readFile(resolve(root,path),'utf8');
  // Inline the small shared styles so the first visible UI needs no CSS round trip.
  for(const [rule,importPath] of style.matchAll(/@import (?:url\()?['"]([^'"]+)['"]\)?;?/g)){
    style=style.replace(rule,await readFile(resolve(root,importPath.split('?')[0]),'utf8'));
  }
  sharedStyles+=`<style data-shared-style="${href}">${style}</style>\n`;
}
const html=withGameLoader(withEntrancePresentation(await readFile(resolve(root,'entrance-source/entrance.html'),'utf8'),source),{siteSound:false,pageLoader:false});
await writeFile(resolve(root,'entrance-3d.html'),html
  .replace('__ENTRANCE_JS__',`/assets/entrance-3d/${basename(entry)}`)
  .replace('__STARTUP_JS__',`/assets/entrance-3d/${basename(startup)}`)
  .replace('__DOORWAY_SIZES__',doorwaySizes.join(','))
  .replace('__SHARED_STYLES__',sharedStyles)
  .replace('__ENTRANCE_CSS__',css)
  .replace('id="game-loading-screen"','id="game-loading-screen" data-managed')
  .replace(/[\t ]+$/gm,''));
// Meshopt handles geometry; HTTP Brotli additionally compresses its buffers and
// scene metadata. Generate at build time, never on the request's critical path.
if(!localPreview)for(const name of ['journey-compact.glb','doorway-ball.glb']){
  const file=resolve(output,name);
  await writeFile(file+'.br',brotliCompressSync(await readFile(file),{params:{[constants.BROTLI_PARAM_QUALITY]:6}}));
}
