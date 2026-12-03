// Keep the document head aligned with screens that update the URL without a reload.
const pages=await fetch('/seo-pages.json').then(response=>response.json());
function update(){
 const page=pages.find(page=>page.path===location.pathname);
 if(!page)return;
 document.title=page.title;
 for(const [selector,value] of [
  ['meta[name="description"]',page.description],
  ['meta[name="robots"]',page.index?'index, follow, max-image-preview:large':'noindex, follow'],
  ['meta[property="og:title"]',page.socialTitle],['meta[name="twitter:title"]',page.socialTitle],
  ['meta[property="og:description"]',page.description],['meta[name="twitter:description"]',page.description],
  ['meta[property="og:url"]',page.canonical],
 ])document.querySelector(selector)?.setAttribute('content',value);
 document.querySelector('link[rel="canonical"]')?.setAttribute('href',page.canonical);
 // The server chooses a working fallback until the new artwork is supplied.
 for(const selector of ['meta[property="og:image"]','meta[name="twitter:image"]']){
  const node=document.querySelector(selector);
  if(node&&!node.content.includes('/og/'))continue;
  node?.setAttribute('content',page.image);
 }
}
for(const method of ['pushState','replaceState']){
 const original=history[method];
 history[method]=function(...args){const result=original.apply(this,args);update();return result;};
}
addEventListener('popstate',update);
addEventListener('pageshow',update);
update();
