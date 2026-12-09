// Render the existing React pages at build time; browser bundles retain their motion/controllers.
import {build} from 'esbuild-wasm';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {renderToString} from 'react-dom/server';
import React from 'react';
const root=resolve(new URL('..',import.meta.url).pathname);
const temp=await mkdtemp(resolve(root,'.search-render-'));
try{
 const output={};
 for(const [name,component] of [['about','AboutPage'],['faq','App']]){
  let source=await readFile(resolve(root,`${name}-source/src/main.jsx`),'utf8');
  source=source.replace(/createRoot\(document\.getElementById\('[^']+'\)\)\.render\([^;]+;/,'');
  source=source.replace("topicFromHash() ?? null","typeof location==='undefined'?null:topicFromHash() ?? null").replace("matchMedia('(max-width: 700px)').matches","typeof matchMedia==='undefined'?false:matchMedia('(max-width: 700px)').matches");
  source+=`\nexport default ${component};`;
  const target=resolve(temp,name+'.mjs');
  await build({stdin:{contents:source,loader:'jsx',resolveDir:resolve(root,`${name}-source/src`)},outfile:target,bundle:true,platform:'node',format:'esm',packages:'external',plugins:[{name:'browser-effects',setup(b){b.onResolve({filter:/\.css$/},()=>({path:'css',namespace:'omit'}));b.onLoad({filter:/.*/,namespace:'omit'},()=>({contents:'',loader:'js'}));b.onResolve({filter:/^\.\/motion\.js$/},()=>({path:'motion',namespace:'motion'}));b.onLoad({filter:/.*/,namespace:'motion'},()=>({contents:'export const initializeAbout=()=>()=>{};',loader:'js'}));}}]});
  const {default:Component}=await import(pathToFileURL(target));
  output[name]=renderToString(React.createElement(Component));
 }
 await writeFile(resolve(root,'search-rendered.json'),JSON.stringify(output)+'\n');
}finally{await rm(temp,{recursive:true,force:true});}
