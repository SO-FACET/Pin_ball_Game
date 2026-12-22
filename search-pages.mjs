import {readFileSync} from 'node:fs';
import {escape as e,origin,link,brandCopy} from './search-html.mjs';
import {sections} from './faq-source/src/questions.js';
import {publicURL} from './commerce-catalog.mjs';
export const content={...JSON.parse(readFileSync(new URL('content/search-content.json',import.meta.url),'utf8')),collections:JSON.parse(readFileSync(new URL('content/collections.json',import.meta.url),'utf8'))};
// Read only the approved policy documents merged into production/main in PR #88.
for(const key of ['returns','exchange','buyback','shipping']){
 const file=key==='shipping'?'terms-of-sale':'returns-and-refunds';
 const source=readFileSync(new URL('shop-policies/'+file+'.html',import.meta.url),'utf8');
 const article=/<article>([\s\S]*?)<\/article>/.exec(source)?.[1];
 if(!article)throw Error('Approved policy source missing: '+file);
 const body=key==='shipping'?/<h2 id="section-9">([\s\S]*?)(?=<h2 id="section-11">)/.exec(article)?.[0]:article.replace(/<h1>[\s\S]*?<\/h1>/,'');
 if(!body)throw Error('Approved policy section missing');
 Object.assign(content.pages[key],{approved:true,paragraphs:[key==='shipping'?'Ready stock: we dispatch within 7 business days of your payment.':'See the approved Returns, Refunds and Lifetime Return and Exchange Policy.'],approvedHTML:(key==='shipping'?(/<p class="version">[\s\S]*?<\/p>/.exec(article)?.[0]||''):'')+body+'<p>'+link('/shop-policies/'+file,'Read the complete approved policy and original PDF')+'</p>',source:'/shop-policies/'+file,missing_content:[]});
}
// All factual copy below is reused verbatim from the existing approved FAQ and llms.txt.
export const jewelleryFAQ=[...sections[0].questions.filter(q=>!/(coin|pinball|score|game)/i.test(q.question)),
 {question:'Where can I see the gold options and prices for a piece?',answer:["See the piece’s gold options and prices on its product page."]},
 {question:'Where can I find the diamond and gold weights?',answer:['Product pages show diamond weight and gold weight where provided in the catalogue.']},
 {question:'Where can I find certification details?',answer:['Product pages show the certification details provided for each piece. An individual certificate number is shown only when it is available.']},
 {question:'Where do you deliver?',answer:['We deliver across India through our courier partners, BVC Logistics or Shiprocket, depending on the order value. We pack every piece on video.']},
 {question:'When is ready stock dispatched?',answer:['Ready stock: we dispatch within 7 business days of your payment.']}];
export const contentPreview=env=>env.SEARCH_CONTENT_PREVIEW==='true'&&['development','test'].includes(env.NODE_ENV);
export const missingNotice=items=>`<aside class="notice" aria-label="Content awaiting approval"><h2>Review placeholder — content awaiting approval</h2><p>This is not an approved policy, article or press statement.</p><ul>${items.map(item=>`<li>${brandCopy(item)}</li>`).join('')}</ul></aside>`;
const textParts=value=>Array.isArray(value)?value.map(textParts).join(''):typeof value==='string'?value:value&&typeof value.text==='string'?value.text:'';
const paragraphs=values=>values.map(p=>`<p>${brandCopy(textParts(p))}</p>`).join('');
export const journalBody=a=>paragraphs(a.paragraphs)+(a.tables||[]).map(t=>`<div class="table-scroll" role="region" tabindex="0" aria-label="${e(t.caption)}"><table><caption>${brandCopy(t.caption)}</caption><thead><tr>${t.headers.map(h=>`<th scope="col">${brandCopy(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(row=>`<tr>${row.map(cell=>`<td>${brandCopy(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');
const links=()=>content.collections.map(c=>link('/collections/'+c.handle,c.name)).join(' · ');
export function shell(title,body,{index=true,description=title,schema=[],path='/',env=process.env}={}){
 const canonical=origin+path;
 return {status:200,index,description,title:title+' | SO/FACET (SOFACET) lab-grown diamond jewellery',path,canonical,schema,html:`<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} | SO/FACET (SOFACET) lab-grown diamond jewellery</title><link rel="stylesheet" href="/assets/search-pages.css?v=576a7484ebd8"><link rel="stylesheet" href="/assets/cookie-preferences.css"><script defer src="/assets/cookie-preferences.js"></script><script defer src="/assets/cookie-popup.js"></script><script defer src="/assets/google-ads.js"></script></head><body class="search-page"><a class="skip-link" href="#main">Skip to content</a><header class="search-header"><a href="/" aria-label="SO/FACET home"><img src="/assets/sofacet-wordmark.svg" width="2048" height="278" alt="SO/FACET"></a><nav aria-label="Main">${link('/about','About')}${link('/collections','Collections')}${link('/faq','FAQs')}${link('/game','Play SO/PINBALL')}</nav></header><main id="main"><h1>${brandCopy(title)}</h1>${body}</main><footer><p data-brand-footer>2026 <span class="facet-inline-logo">SO/FACET</span> (SOFACET). Lab-grown diamond jewellery from India.</p><nav aria-label="Information">${['journal','returns','exchange','buyback','shipping','press'].filter(p=>contentPreview(env)||(p==='journal'?content.articles.some(a=>a.approved):content.pages[p]?.approved)).map(p=>link('/'+p,content.pages[p]?.title||p[0].toUpperCase()+p.slice(1))).join('')}${link('/privacy','Privacy')}${link('/terms','Game terms')}${link('/contact','Contact')}<a href="/privacy" data-cookie-settings>Cookie settings</a></nav></footer></body></html>`};
}
export const pageDefinitions=()=>[
 {path:'/collections',title:'Collections',description:'Six collections, six personalities. Full details will be announced at launch.',index:true},
 ...content.collections.map(c=>({path:'/collections/'+c.handle,title:c.name,description:c.description,index:true})),
 {path:'/faq',title:'Jewellery FAQs',description:'Questions about SO/FACET and lab-grown diamonds.',index:true},
 {path:'/journal',title:'Journal',description:'SO/FACET',index:content.articles.some(a=>a.approved)},
 ...Object.entries(content.pages).map(([p,c])=>({path:'/'+p,title:c.title,description:c.paragraphs[0]||c.title,index:c.approved})),
 ...content.articles.filter(a=>a.approved).map(a=>({path:'/journal/'+a.slug,title:a.title,description:a.description,index:true,updatedAt:a.modifiedAt||a.publishedAt})),
];
export function editorialPage(path,{env=process.env}={}){
 const def=pageDefinitions().find(p=>p.path===path);if(!def)return null;
 let body='',schema=[];
 if(path==='/collections')body=`<p>${brandCopy(def.description)}</p><nav aria-label="Collections">${links()}</nav>`;
 else if(path.startsWith('/collections/')){const c=content.collections.find(c=>path==='/collections/'+c.handle);body=`<p>${brandCopy(c.tagline)}</p><div class="reading"><p>${brandCopy(c.description)}</p></div>`;}
 else if(path==='/faq'){
  body=jewelleryFAQ.map(q=>`<details><summary>${brandCopy(q.question)}</summary>${paragraphs(q.answer)}</details>`).join('');
  if(contentPreview(env))body+=missingNotice((content.pending_faq||[]).filter(q=>!q.approved).map(q=>q.question+' — approved answer required'));
  schema=[{'@context':'https://schema.org','@type':'FAQPage',mainEntity:jewelleryFAQ.map(q=>({'@type':'Question',name:q.question,acceptedAnswer:{'@type':'Answer',text:textParts(q.answer)}}))}];
 }else if(path==='/journal')body=content.articles.filter(a=>a.approved).map(a=>`<article><h2>${link('/journal/'+a.slug,a.title)}</h2><p>${brandCopy(a.description)}</p></article>`).join('')||missingNotice(['Approved journal articles','Author names and publication dates','Approved article imagery and attribution']);
 else if(path.startsWith('/journal/')){
  const a=content.articles.find(a=>a.approved&&path==='/journal/'+a.slug);
  body=`<p>${e(a.author)} · <time datetime="${e(a.publishedAt)}">${e(a.publishedAt)}</time> · <span>Updated <time datetime="${e(a.modifiedAt||a.publishedAt)}">${e(a.modifiedAt||a.publishedAt)}</time></span></p>${journalBody(a)}`;
  schema=[{'@context':'https://schema.org','@type':'Article',headline:a.title,description:a.description,datePublished:a.publishedAt,dateModified:a.modifiedAt||a.publishedAt,author:{'@type':'Person',name:a.author},publisher:{'@id':origin+'/#organization'},mainEntityOfPage:origin+path,...(publicURL(a.image)?{image:a.image}:{})}];
 }else{
  const c=content.pages[path.slice(1)];
  // Pending policy/editorial content is a noindex contact destination, never an invented policy.
  body=c.approved?(c.approvedHTML||paragraphs(c.paragraphs)):missingNotice(c.missing_content||['Approved content'])+`<p>${link('mailto:hello@sofacet.com','hello@sofacet.com')}</p>`;
 }
 const page=shell(def.title,body,{...def,schema,env});
 page.reviewOnly=path==='/journal'?!content.articles.some(a=>a.approved):!!content.pages[path.slice(1)]&&!content.pages[path.slice(1)].approved;
 return page;
}
export function commerceURL(p,variant,env=process.env){
 const base=publicURL(env.COMMERCE_STOREFRONT_URL||'https://storefront-production-4d14.up.railway.app');
 if(!base)throw Error('Invalid COMMERCE_STOREFRONT_URL');
 const u=new URL('/collections/'+p.slug,base);if(variant)u.searchParams.set('variant',variant.id);return u.href;
}
const variantPath=(p,v)=>'/products/'+p.slug+(v?'?variant='+encodeURIComponent(v.id):'');
const props=p=>[
 ['Collection',p.collection.replace('so-','SO/').toUpperCase()],['Diamond weight',p.diamondWeight!=null?p.diamondWeight+' ct':null],['Gold weight',p.goldWeight!=null?p.goldWeight+' g':null],['Certification',p.certificate.certification],['Certificate number',p.certificate.number],
].filter(([,v])=>v!=null&&v!=='');
export function productSchema(p,env=process.env){
 const variants=p.variants.filter(v=>v.price!=null);
 return {'@context':'https://schema.org','@type':'Product','@id':origin+'/products/'+p.slug+'#product',name:p.name,url:origin+'/products/'+p.slug,description:p.description,image:p.images,brand:{'@type':'Brand',name:'SO/FACET'},
  additionalProperty:props(p).map(([name,value])=>({'@type':'PropertyValue',name,value})),
  ...(!p.enquiry&&variants.length?{offers:variants.map(v=>({'@type':'Offer',name:v.title,sku:v.sku||v.id,price:v.price,priceCurrency:'INR',url:origin+variantPath(p,v),availability:'https://schema.org/'+(v.available?(v.madeToOrder?'MadeToOrder':'InStock'):'OutOfStock'),seller:{'@id':origin+'/#organization'}}))}:{}),
 };
}
export function productPage(p,{variantId,env=process.env}={}){
 const selected=variantId?p.variants.find(v=>v.id===variantId):null;
 if(variantId&&!selected)return null;
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n);
 const rows=(selected?[selected]:p.variants).map(v=>`<tr><td>${link(variantPath(p,v),v.title)}${v.options.map(o=>`<br>${e(o.name)}: ${e(o.value)}`).join('')}</td><td>${v.price==null?'Price on request':e(money(v.price))}</td><td>${v.available?(v.madeToOrder?'Made to order':'Available'):'Unavailable'}</td></tr>`).join('');
 const approvedDelivery=content.pages.shipping.approved?content.pages.shipping.paragraphs:[];
 const body=`<div class="search-product"><div>${p.images.map((src,i)=>`<img src="${e(src)}" alt="${e(p.name)}${i?' — view '+(i+1):''}" width="900" height="1125" ${i?'loading="lazy"':'fetchpriority="high"'} decoding="async">`).join('')}</div><div><p>${brandCopy(p.description)}</p><dl>${props(p).map(([k,v])=>`<dt>${brandCopy(k)}</dt><dd>${brandCopy(v)}</dd>`).join('')}</dl><div class="table-scroll"><table><caption>Gold options and prices</caption><thead><tr><th scope="col">Option</th><th scope="col">Price</th><th scope="col">Availability</th></tr></thead><tbody>${rows}</tbody></table></div>${paragraphs(approvedDelivery)}<p>${link(commerceURL(p,selected,env),'View this piece in the shop')}</p><nav aria-label="Product policies">${['shipping','returns','exchange','buyback'].filter(k=>content.pages[k].approved||contentPreview(env)).map(k=>link('/'+k,content.pages[k].title)).join(' · ')}</nav></div></div>`;
 const schema=productSchema(p,env);
 if(selected&&schema.offers)schema.offers=schema.offers.filter(o=>o.sku===(selected.sku||selected.id));
 const page=shell(p.name,body,{description:p.description||p.name,path:'/products/'+p.slug,schema:[schema],env});
 if(selected){page.canonical=origin+variantPath(p,selected);schema.url=page.canonical;}
 return page;
}
export function productGrid(products){return `<ul class="search-products">${products.map(p=>`<li><a href="/products/${e(p.slug)}">${p.images[0]?`<img src="${e(p.images[0])}" width="600" height="750" alt="${e(p.name)}" loading="lazy" decoding="async">`:''}<h2>${brandCopy(p.name)}</h2></a></li>`).join('')}</ul>`;}
export function validateContent(c=content){
 for(const [key,page] of Object.entries(c.pages)){if(page.approved&&(!page.paragraphs.length||page.paragraphs.some(x=>typeof x!=='string'||!x.trim())))throw Error('Approved page needs content: '+key);}
 const slugs=new Set();for(const a of c.articles){if(!a.approved)continue;if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug)||slugs.has(a.slug)||!a.title||!a.author||!a.description||!a.paragraphs?.length||!Number.isFinite(Date.parse(a.publishedAt))||a.modifiedAt&&!Number.isFinite(Date.parse(a.modifiedAt)))throw Error('Invalid approved article');for(const t of a.tables||[]){if(!t.caption||!Array.isArray(t.headers)||!t.headers.length||t.headers.some(x=>typeof x!=='string')||!Array.isArray(t.rows)||t.rows.some(row=>!Array.isArray(row)||row.length!==t.headers.length||row.some(x=>typeof x!=='string')))throw Error('Invalid article table');}slugs.add(a.slug);}
 return true;
}
validateContent();
