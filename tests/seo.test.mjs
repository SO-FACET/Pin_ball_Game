import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pages,renderSEO,sitemap,robots} from '../seo.mjs';
import {pageDefinitions} from '../search-pages.mjs';
import {withRewardsSite} from './helpers/rewards-fixture.mjs';
const decode=value=>value.replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>');
test('all workbook routes have unique, crawler-readable metadata, including query-string visits',async()=>{
 await withRewardsSite(async({origin})=>{
  for(const page of pages){
   if(page.path==='/my-coins')continue;
   const response=await fetch(origin+page.path+'?utm_source=test&nav=game',{redirect:'manual'});
   assert.equal(response.status,page.path==='/404'?404:200,page.path);
   const html=await response.text();
   if(page.path==='/'){
    const headings=[...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
    assert.equal(headings.length,1,'the homepage has one primary heading before JavaScript runs');
    const heading=headings[0][1].replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
    assert.match(heading,/SO\/ FACET.*LAB-GROWN DIAMONDS/i);
    const base=html.indexOf('<base ');
    assert.ok(base>=0&&base<html.indexOf('<link')&&base<html.indexOf('<script'),'the base precedes every resource');
   }
   assert.equal((html.match(/<title>/g)||[]).length,1,page.path);
   assert.equal(decode(/<title>(.*?)<\/title>/.exec(html)[1]),page.title);
   for(const key of ['description','robots','og:title','og:description','og:url','og:image','twitter:title','twitter:description'])assert.equal((html.match(new RegExp('(?:name|property)="'+key+'"','g'))||[]).length,1,page.path+' '+key);
   assert.ok(html.includes('href="'+page.canonical+'"'),page.path);
   assert.ok(html.includes('lang="en-IN"'));assert.equal((html.match(/2026 SO\/ FACET \(SOFACET\)\. Lab-grown diamond jewellery from India\./g)||[]).length,1);assert.match(page.title,/\| SO\/ FACET \(SOFACET\) lab-grown diamond jewellery$/);
   assert.ok(html.includes(page.index?'content="index, follow, max-image-preview:large"':'content="noindex, follow"'));
   const image=/property="og:image" content="([^"]+)"/.exec(html)[1];
   assert.equal((await fetch(origin+new URL(image).pathname)).status,200);
  }
  const guest=await fetch(origin+'/my-coins',{redirect:'manual'});
  assert.equal(guest.status,302);assert.equal(guest.headers.get('location'),'/sign-in');
  const missing=await fetch(origin+'/unknown-seo-page');assert.equal(missing.status,404);assert.match(await missing.text(),/Page not found/);
  const xml=await (await fetch(origin+'/sitemap.xml')).text();assert.equal((xml.match(/<url>/g)||[]).length,new Set([...pages.filter(p=>p.index).map(p=>p.canonical),...pageDefinitions().filter(p=>p.index).map(p=>'https://sofacet.com'+p.path)]).size);
  for(const page of pages)assert.equal(xml.includes('<loc>'+page.canonical+'</loc>'),page.index||page.path==='/contact');
  const manifest=await (await fetch(origin+'/site.webmanifest')).json();assert.equal(manifest.name,'SO/ FACET');
  for(const icon of manifest.icons)assert.equal((await fetch(origin+icon.src)).status,200);
 });
});
test('structured data is homepage-only and contains no unavailable logo or Facebook placeholder',()=>{
 const source=readFileSync(new URL('../entrance-3d.html',import.meta.url),'utf8');
 const home=renderSEO(source,'/');
 const data=JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(home)[1]);
 assert.equal(data['@graph'][0]['@type'],'WebSite');
 assert.equal(data['@graph'][0].name,'SO/ FACET');
 assert.equal(data['@graph'][0].alternateName,undefined);assert.equal(data['@graph'][1]['@type'],'Organization');
 assert.equal(data['@graph'][1].sameAs.length,5);assert.equal(data['@graph'][1].logo,'https://sofacet.com/assets/sofacet-wordmark.svg');assert.deepEqual(data['@graph'][1].alternateName,['SOFACET','SO/FACET','So/Facet']);assert.equal(data['@graph'][1].foundingDate,'2026');
 assert.ok(data['@graph'][1].sameAs.includes('https://www.facebook.com/people/SoFacet/61588252381812/'));
 assert.ok(data['@graph'][1].sameAs.every(url=>!url.includes('/share/')&&!url.includes('?')));
 assert.doesNotMatch(renderSEO(source,'/about'),/application\/ld\+json/);
 assert.doesNotMatch(robots,/Disallow/);assert.match(robots,/Sitemap: https:\/\/sofacet.com\/sitemap.xml/);
 assert.doesNotMatch(sitemap(),/utm_|nav=/);
});
