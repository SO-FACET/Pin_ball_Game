import {createHash} from 'node:crypto';
import {catalog} from './commerce-catalog.mjs';
import {editorialPage,productPage,productGrid,pageDefinitions,contentPreview} from './search-pages.mjs';
import {merchantFeed} from './merchant-feed.mjs';
import {indexNowKey,authorizedSubmission,submitIndexNow} from './indexing.mjs';
import {renderSEO,sitemap,pages} from './seo.mjs';
const methods=new Set(['GET','HEAD']);
export async function searchHTTP(request,response,url,{catalogue=catalog,env=process.env}={}){
 const path=url.pathname,key=indexNowKey(env);
 const send=(status,body,type='text/html; charset=utf-8',cache='no-cache')=>{
  const data=Buffer.from(body);const etag='"'+createHash('sha256').update(data).digest('hex')+'"';
  response.setHeader('X-Content-Type-Options','nosniff');response.setHeader('Cache-Control',cache);response.setHeader('ETag',etag);
  if(request.headers['if-none-match']===etag&&status===200){response.writeHead(304);response.end();return;}
  response.writeHead(status,{'Content-Type':type,'Content-Length':data.length});response.end(request.method==='HEAD'?undefined:data);
 };
 if(path==='/api/indexing/notify'){
  if(request.method!=='POST'){send(405,'Method not allowed','text/plain');return true;}
  if(!authorizedSubmission(request.headers['x-indexing-secret'],env)){send(401,'Unauthorized','text/plain','no-store');return true;}
  try{
   let raw='';for await(const chunk of request){raw+=chunk;if(Buffer.byteLength(raw)>1024*1024)throw Error('Body too large');}
   const {urls}=JSON.parse(raw);const staticURLs=new Set([...pages.filter(p=>p.index).map(p=>p.canonical),...pageDefinitions().filter(p=>p.index).map(p=>'https://sofacet.com'+p.path)]);
   // Product notifications are restricted to current public catalogue handles.
   if(Array.isArray(urls)&&urls.some(u=>new URL(u).pathname.startsWith('/products/'))){const {products}=await catalogue.read();for(const p of products)staticURLs.add('https://sofacet.com/products/'+p.slug);}
   if(!Array.isArray(urls)||urls.some(u=>!staticURLs.has(u)))throw Error('Non-indexable URL');
   const result=await submitIndexNow(urls,{env});send(202,JSON.stringify(result),'application/json','no-store');
  }catch{send(400,JSON.stringify({error:'indexing_submission_rejected'}),'application/json','no-store');}return true;
 }
 const feed=path==='/feeds/google.xml'||path==='/feeds/bing.xml';
 let page=editorialPage(path,{env});
 const product=/^\/products\/([a-z0-9-]+)$/.exec(path);
 const keyRequest=key&&path===`/${key}.txt`;
 if(!page&&!product&&!feed&&!keyRequest&&path!=='/sitemap.xml')return false;
 if(!methods.has(request.method)){response.setHeader('Allow','GET, HEAD');send(405,'Method not allowed','text/plain');return true;}
 if(page?.reviewOnly&&!contentPreview(env)){response.setHeader('X-Robots-Tag','noindex, follow');send(404,'Page not published','text/plain; charset=utf-8','no-store');return true;}
 if(keyRequest){send(200,key,'text/plain; charset=utf-8');return true;}
 if(path==='/sitemap.xml'){
  try{const {products}=catalogue.configured===false?{products:[]}:await catalogue.read();send(200,sitemap(products),'application/xml; charset=utf-8');}
  catch{send(503,'Sitemap temporarily unavailable','text/plain; charset=utf-8','no-store');}return true;
 }
 try{
  if(feed){const {products}=await catalogue.read();send(200,merchantFeed(products,{env}),'application/xml; charset=utf-8','public, max-age=60');return true;}
  if(product){const {products}=await catalogue.read();const p=products.find(p=>p.slug===product[1]);if(!p){send(404,'Product not found','text/plain');return true;}page=productPage(p,{variantId:url.searchParams.get('variant'),env});if(!page){send(404,'Variant not found','text/plain');return true;}}
  else if(path==='/collections'||path.startsWith('/collections/')){
   try{const {products}=await catalogue.read();const handle=path.split('/')[2];const selected=products.filter(p=>!handle||p.collection===handle);
    if(!selected.length)throw Error('Collection not available');
    page.html=page.html.replace('</main>',productGrid(selected)+'</main>');}
   catch{response.setHeader('X-Catalog-Status','unavailable');response.setHeader('Location','/about');send(307,'Collections are coming soon.','text/plain; charset=utf-8','no-store');return true;}
  }
  send(200,renderSEO(page.html,path,page),'text/html; charset=utf-8','public, max-age=60');
 }catch{send(503,'This catalogue information is temporarily unavailable. Please try again.','text/plain; charset=utf-8','no-store');}
 return true;
}
