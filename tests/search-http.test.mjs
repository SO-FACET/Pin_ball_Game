import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';import {once} from 'node:events';
import {searchHTTP} from '../search-http.mjs';import {mapProduct} from '../commerce-catalog.mjs';import {pageDefinitions} from '../search-pages.mjs';
const row={id:'prod_http',title:'HTTP Fixture',handle:'http-fixture',collection:{handle:'so-icon'},description:'Fixture lab-grown diamond',metadata:{},images:[],variants:[{id:'v1',title:'9K Yellow Gold',sku:'fixture',manage_inventory:false,calculated_price:{currency_code:'inr',calculated_amount:100}}]};
async function fixture(run,{products=[mapProduct(row)],fail=false,production=false}={}){
 const cat={configured:true,read:async()=>{if(fail)throw Error('offline');return {products}}};
 const env={INDEXNOW_KEY:'test-http-key',INDEXING_ADMIN_SECRET:'test-secret',SEARCH_CONTENT_PREVIEW:'true',NODE_ENV:production?'production':'test'};
 const s=createServer(async(req,res)=>{if(!await searchHTTP(req,res,new URL(req.url,'http://local'),{catalogue:cat,env})){res.writeHead(404);res.end();}});s.listen(0,'127.0.0.1');await once(s,'listening');try{await run('http://127.0.0.1:'+s.address().port)}finally{s.closeAllConnections();await new Promise(r=>s.close(r));}
}
test('all new routes render with normal, Google and AI agents; GET and HEAD agree',async()=>fixture(async origin=>{
 for(const p of [...pageDefinitions().map(p=>p.path),'/products/http-fixture','/products/http-fixture?variant=v1']){
  for(const ua of ['Mozilla/5.0','GPTBot','OAI-SearchBot','Googlebot']){
   const r=await fetch(origin+p,{headers:{'User-Agent':ua},redirect:'manual'});if(r.status===307){assert.ok(p.startsWith('/collections/'));assert.equal(r.headers.get('location'),'/about');continue;}assert.equal(r.status,200,p);const html=await r.text();assert.equal((html.match(/<h1/g)||[]).length,1,p);assert.match(html,/<link rel="canonical"/);assert.match(html,/<meta name="description"/);
   const head=await fetch(origin+p,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  }
 }
 const r=await fetch(origin+'/products/http-fixture');const etag=r.headers.get('etag');assert.equal((await fetch(origin+'/products/http-fixture',{headers:{'If-None-Match':etag}})).status,304);
 assert.equal((await fetch(origin+'/products/missing')).status,404);assert.equal((await fetch(origin+'/products/http-fixture?variant=missing')).status,404);
 assert.equal((await fetch(origin+'/products/http-fixture',{method:'POST'})).status,405);
}));
test('sitemap includes catalogue; crawler key and feed gates preserve setup boundaries',async()=>fixture(async origin=>{
 const xml=await (await fetch(origin+'/sitemap.xml')).text();assert.match(xml,/<loc>https:\/\/sofacet.com\/products\/http-fixture<\/loc>/);
 assert.equal(await (await fetch(origin+'/test-http-key.txt')).text(),'test-http-key');assert.equal((await fetch(origin+'/wrong-key.txt')).status,404);
 assert.equal((await fetch(origin+'/feeds/google.xml')).status,503);assert.equal((await fetch(origin+'/feeds/bing.xml')).status,503);
 assert.equal((await fetch(origin+'/api/indexing/notify',{method:'POST',body:'{}'})).status,401);
 assert.equal((await fetch(origin+'/api/indexing/notify',{method:'POST',headers:{'x-indexing-secret':'test-secret'},body:JSON.stringify({urls:['https://evil.invalid/']})})).status,400);
}));
test('upstream failures cannot silently remove products from sitemap or invent product prices',async()=>fixture(async origin=>{
 assert.equal((await fetch(origin+'/sitemap.xml')).status,503);assert.equal((await fetch(origin+'/products/http-fixture')).status,503);const r=await fetch(origin+'/collections/so-icon',{redirect:'manual'});assert.equal(r.status,307);assert.equal(r.headers.get('x-catalog-status'),'unavailable');assert.equal(r.headers.get('location'),'/about');
},{fail:true}));

test('production never publishes unapproved placeholders even when preview flag is enabled',async()=>fixture(async origin=>{
 for(const path of ['/press','/journal']){const response=await fetch(origin+path);assert.equal(response.status,404,path);assert.match(response.headers.get('x-robots-tag'),/noindex/);assert.doesNotMatch(await response.text(),/Review placeholder/);}
 const faq=await (await fetch(origin+'/faq')).text();assert.doesNotMatch(faq,/Review placeholder/);assert.match(faq,/href="\/returns"/);
},{production:true}));
test('review placeholders are explicit and pending FAQ answers are never added to schema',async()=>fixture(async origin=>{
 const policy=await (await fetch(origin+'/press')).text();assert.match(policy,/Review placeholder/);assert.match(policy,/Approved press contact/);assert.match(policy,/noindex/);
 const faq=await (await fetch(origin+'/faq')).text();assert.match(faq,/approved answer required/);const data=JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(faq)[1]);assert.ok(data.mainEntity.every(q=>!q.name.includes('How does buyback')));
}));
