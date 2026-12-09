import test from 'node:test';
import assert from 'node:assert/strict';
import {mapProduct,createCatalog} from '../commerce-catalog.mjs';
import {productPage,productSchema,editorialPage,pageDefinitions,validateContent,content,journalBody} from '../search-pages.mjs';
import {merchantFeed} from '../merchant-feed.mjs';
import {renderSEO,sitemap} from '../seo.mjs';
export const row={id:'prod_test',status:'published',title:'Fixture Ring',handle:'fixture-ring',description:'Test fixture only',collection:{handle:'so-icon'},metadata:{diamond_weight:1,certificate:{certification:'IGI',number:'fixture-report'}},thumbnail:'https://images.example.invalid/a.webp',images:[],variants:[{id:'var_yellow',title:'9K Yellow Gold',sku:'fixture-sku',manage_inventory:false,options:[{option:{title:'Metal'},value:'9K Yellow Gold'}],calculated_price:{currency_code:'inr',calculated_amount:45607}}]};
test('actual Medusa amounts remain in INR, retirement and private drafts excluded',()=>{
 const p=mapProduct(row);assert.equal(p.variants[0].price,45607);assert.equal(p.certificate.number,'fixture-report');assert.equal(mapProduct({...row,status:'draft'}),null);assert.equal(mapProduct({...row,metadata:{catalog_retired:true}}),null);
 const noPrice=structuredClone(row);noPrice.variants[0].calculated_price.currency_code='usd';assert.equal(mapProduct(noPrice).variants[0].price,null);
 assert.equal(mapProduct({...row,metadata:{certificate:{certification:'IGI'}}}).certificate.number,null);
});
test('stock, backorder and variant made-to-order remain distinct and accurate',()=>{
 const r=structuredClone(row);r.variants[0].manage_inventory=true;assert.equal(mapProduct(r).variants[0].available,false);r.variants[0].allow_backorder=true;r.variants[0].metadata={made_to_order:true};const v=mapProduct(r).variants[0];assert.equal(v.available,true);assert.equal(v.madeToOrder,true);
});
test('catalogue pagination, INR region context, cache and concurrent requests',async()=>{
 let calls=0,t=0;
 const c=createCatalog({env:{CATALOG_PUBLISHABLE_KEY:'fixture-key',CATALOG_MEDUSA_URL:'https://medusa.example.invalid'},now:()=>t,fetcher:async(url,options)=>{
  calls++;assert.equal(options.headers['x-publishable-api-key'],'fixture-key');const u=new URL(url);if(u.pathname==='/store/custom/catalog-preview')return {ok:true,json:async()=>({products:[]})};return {ok:true,json:async()=>u.pathname==='/store/regions'?{regions:[{id:'reg_inr',currency_code:'inr'}]}:(assert.equal(u.searchParams.get('region_id'),'reg_inr'),{products:[row],count:1})};
 }});
 const [a,b]=await Promise.all([c.read(),c.read()]);assert.equal(calls,3);assert.equal(a,b);await c.read();assert.equal(calls,3);t=60001;await c.read();assert.equal(calls,6);
});
test('catalogue does not silently serve old prices after refresh fails',async()=>{
 let t=0,fail=false;const c=createCatalog({env:{CATALOG_PUBLISHABLE_KEY:'fixture'},now:()=>t,fetcher:async url=>{if(fail)throw Error('down');return {ok:true,json:async()=>String(url).includes('/regions')?{regions:[{id:'inr',currency_code:'inr'}]}:{products:[row],count:1}}}});await c.read();t=60001;fail=true;await assert.rejects(c.read());
});
test('product HTML and schema contain matching variant amounts without invented reports',()=>{
 const p=mapProduct(row),page=productPage(p,{variantId:'var_yellow'}),html=renderSEO(page.html,page.path,page);
 assert.match(html,/45,607/);assert.match(html,/fixture-report/);assert.match(html,/9K Yellow Gold/);assert.match(html,/canonical.*\/products\/fixture-ring/);const data=JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)[1]);assert.equal(data.offers[0].price,45607);assert.equal(data.offers[0].priceCurrency,'INR');assert.equal(productPage(p,{variantId:'unknown'}),null);
 const enquiry=productSchema({...p,enquiry:true});assert.equal(enquiry.offers,undefined);
});
test('HTML, JSON-LD and metadata escape untrusted catalogue text',()=>{
 const p=mapProduct({...row,title:'</script><script>alert(1)</script>',description:'<img src=x onerror=alert(1)>'});const page=productPage(p);const html=renderSEO(page.html,page.path,page);assert.doesNotMatch(html,/<script>alert\(1\)/);assert.match(html,/\\u003c\/script/);
});
test('all requested routes exist and unapproved policies stay noindex',()=>{
 assert.equal(content.collections.length,6);
 for(const def of pageDefinitions()){const p=editorialPage(def.path);assert.ok(p,def.path);const html=renderSEO(p.html,p.path,p);assert.match(html,/<h1/);assert.equal((html.match(/<title>/g)||[]).length,1);assert.match(html,/<title>[^<]+SO\/ FACET \(SOFACET\) lab-grown diamond jewellery<\/title>/);assert.doesNotMatch(html,/content="undefined"/);}
 for(const path of ['press']){const page=editorialPage('/'+path);assert.equal(page.index,false);assert.match(page.html,/hello@sofacet.com/);assert.doesNotMatch(sitemap(),new RegExp('<loc>https://sofacet.com/'+path+'</loc>'));}
 assert.throws(()=>validateContent({...content,pages:{returns:{approved:true,paragraphs:[]}}}));
});
test('merchant feed shares Google/Bing XML and enforces policy/checkout prerequisites',()=>{
 const p=mapProduct(row);assert.throws(()=>merchantFeed([p]),/merchant_setup_required/);
 const env={MERCHANT_FEEDS_ENABLED:'true',COMMERCE_CHECKOUT_CONFIRMED:'true'};
 const approved=content.pages.shipping.approved;content.pages.shipping.approved=false;try{assert.throws(()=>merchantFeed([p],{env}),/merchant_policies_required/);}finally{content.pages.shipping.approved=approved;}
 const old=[content.pages.returns.approved,content.pages.shipping.approved];
 try{
  content.pages.returns.approved=content.pages.shipping.approved=true;
  const xml=merchantFeed([p],{env});assert.match(xml,/<g:price>45607.00 INR/);assert.match(xml,/variant=var_yellow/);assert.match(xml,/<g:availability>in_stock/);
  assert.doesNotMatch(merchantFeed([{...p,enquiry:true}],{env}),/<item>/);p.variants[0].madeToOrder=true;assert.doesNotMatch(merchantFeed([p],{env}),/<item>/);
 }finally{[content.pages.returns.approved,content.pages.shipping.approved]=old;}
});

test('approved policy routes reuse production documents and retain real conditions',()=>{
 for(const path of ['returns','exchange','buyback','shipping']){const page=editorialPage('/'+path);assert.equal(page.index,true);assert.equal(page.reviewOnly,false);assert.match(page.html,/Read the complete approved policy/);assert.doesNotMatch(page.html,/Review placeholder/);}
 assert.match(editorialPage('/shipping').html,/dispatch within 7 business days/);
 assert.match(editorialPage('/exchange').html,/90%/);assert.match(editorialPage('/buyback').html,/70%/);
});
test('journal supports visible modified dates, accessible tables and escaped content',()=>{
 const a={approved:true,slug:'fixture-article',title:'Fixture article',author:'Fixture author',description:'Test only',publishedAt:'2026-12-01',modifiedAt:'2026-12-09',paragraphs:['Fixture body'],tables:[{caption:'Fixture <caption>',headers:['Metal','Note'],rows:[['Gold','<script>']]}]};
 try{content.articles.push(a);validateContent();const page=editorialPage('/journal/fixture-article');assert.match(page.html,/Updated <time datetime="2026-12-09"/);assert.match(page.html,/<th scope="col">Metal/);assert.match(journalBody(a),/&lt;script&gt;/);assert.equal(page.schema[0].dateModified,a.modifiedAt);a.tables[0].rows=[['wrong shape']];assert.throws(()=>validateContent(),/Invalid article table/);}finally{content.articles.pop();}
});
