// Runs only after explicit production opt-in. State lives beside persistent game data.
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {pages,renderSEO} from './seo.mjs';
import {pageDefinitions,editorialPage} from './search-pages.mjs';
import {routeDocuments} from './site-routes.js';
import {submitIndexNow,indexNowKey} from './indexing.mjs';
export async function publishedFingerprints(){
 const result={};
 for(const p of [...pages.filter(p=>p.index),...pageDefinitions().filter(p=>p.index)]){
  const page=editorialPage(p.path);let html;
  if(page)html=renderSEO(page.html,p.path,page);
  else {const file=routeDocuments[p.path];if(!file)continue;html=renderSEO(await readFile(new URL(file,import.meta.url),'utf8'),p.path);}
  result['https://sofacet.com'+p.path]=createHash('sha256').update(html).digest('hex');
 }
 return result;
}
export function createPublisher({directory,env=process.env,fingerprints=publishedFingerprints,submit=submitIndexNow}={}){
 let busy=false;
 return async()=>{
  if(busy||env.INDEXNOW_AUTOPUBLISH!=='true'||env.INDEXNOW_SUBMISSIONS_ENABLED!=='true'||!indexNowKey(env))return {skipped:true};
  busy=true;
  try{
   const file=join(directory,'indexnow-published.json');let before={};
   try{before=JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
   const current=await fingerprints();
   const changed=Object.keys(current).filter(url=>before[url]!==current[url]);
   // Notify deletions too: these were previously approved public URLs, now return 404.
   changed.push(...Object.keys(before).filter(url=>!Object.hasOwn(current,url)));
   if(changed.length)await submit(changed,{env});
   await mkdir(directory,{recursive:true});await writeFile(file+'.tmp',JSON.stringify(current));await rename(file+'.tmp',file);
   return {submitted:changed.length};
  }finally{busy=false;}
 };
}
export function startPublisher({directory,env=process.env,log=console}={}){
 if(env.NODE_ENV!=='production'||env.INDEXNOW_AUTOPUBLISH!=='true')return ()=>{};
 const publish=createPublisher({directory,env});
 const tick=()=>publish().then(result=>{if(result.submitted)log.info('[IndexNow] published URLs accepted:',result.submitted);}).catch(()=>log.error('[IndexNow] publish notification failed; will retry.'));
 const delay=setTimeout(tick,30000),interval=setInterval(tick,15*60*1000);delay.unref();interval.unref();
 return ()=>{clearTimeout(delay);clearInterval(interval);};
}
