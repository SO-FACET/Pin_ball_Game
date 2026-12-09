import {pageDefinitions} from './search-pages.mjs';
import {indexingTags} from './indexing.mjs';
import {jsonLD} from './search-html.mjs';
import {readFileSync,existsSync} from 'node:fs';
const root=new URL('./',import.meta.url);
export const pages=JSON.parse(readFileSync(new URL('seo-pages.json',root),'utf8'));
const origin='https://sofacet.com';
const fallback='/assets/sofacet-share-20261116-v3.jpg';
const imageAlts={'og-home.jpg':'SO/ FACET logo over a campaign portrait with a diamond ring','og-game.jpg':'The SO/ PINBALL table','og-collective.jpg':'Join the SO/ COLLECTIVE','og-about.jpg':'Campaign portrait wearing SO/ FACET diamond jewellery'};
const renderedFile=new URL('search-rendered.json',root);
const rendered=existsSync(renderedFile)?JSON.parse(readFileSync(renderedFile,'utf8')):{};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function renderSEO(html,path,override){
 const page=override?{image:origin+fallback,socialTitle:override.title,...override}:pages.find(p=>p.path===path)||pages.find(p=>p.path==='/404');
 const imagePath=new URL(page.image).pathname;
 const ready=imagePath!==fallback&&existsSync(new URL('.'+imagePath,root));
 const image=ready?page.image:origin+fallback;
 const meta=(key,value,property=false)=>`<meta ${property?'property':'name'}="${key}" content="${escape(value)}">`;
 const properties={'og:site_name':'SO/ FACET','og:type':'website','og:locale':'en_IN','og:title':page.socialTitle,'og:description':page.description,'og:url':page.canonical,'og:image':image,'og:image:type':'image/jpeg','og:image:width':'1200','og:image:height':ready?'630':'669','og:image:alt':ready?imageAlts[imagePath.split('/').pop()]:'SO/ FACET What’s Yours campaign artwork with model and SO/ COINS message.'};
 const tags=['<script type="module" src="/seo-browser.js"></script>',`<title>${escape(page.title)}</title>`,meta('description',page.description),meta('robots',page.index?'index, follow, max-image-preview:large':'noindex, follow'),...Object.entries(properties).map(([k,v])=>meta(k,v,true)),meta('twitter:card','summary_large_image'),meta('twitter:site','@so_facet'),meta('twitter:title',page.socialTitle),meta('twitter:description',page.description),meta('twitter:image',image),meta('twitter:image:alt',properties['og:image:alt']),`<link rel="canonical" href="${escape(page.canonical)}">`,`<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">`,`<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,`<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">`,`<link rel="manifest" href="/site.webmanifest">`];
 if(path==='/'){
  const organization={'@type':'Organization','@id':origin+'/#organization',name:'SO/ FACET',url:origin+'/',email:'hello@sofacet.com',alternateName:['SOFACET','SO/FACET','So/Facet'],foundingDate:'2026',description:'SO/ FACET is an Indian lab-grown diamond jewellery brand known for diamonds in meaningful shapes, like stars, clovers and butterflies. Its collections also include coloured diamonds, geometric designs and coloured enamel charms, with IGI-certified diamonds made to wear every day.',logo:origin+'/assets/sofacet-wordmark.svg',sameAs:['https://www.instagram.com/so.facet','https://www.linkedin.com/company/so-facet/','https://x.com/so_facet','https://www.youtube.com/@so_facet','https://www.facebook.com/people/SoFacet/61588252381812/']};
  if(existsSync(new URL('logo-512.png',root)))organization.logo={'@type':'ImageObject',url:origin+'/logo-512.png',width:512,height:512};
  tags.push('<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'WebSite','@id':origin+'/#website',url:origin+'/',name:'SO/ FACET',inLanguage:'en-IN',publisher:{'@id':origin+'/#organization'}},organization]}).replaceAll('<','\\u003c')+'</script>');
 }
 if(page.schema?.length)for(const data of page.schema)tags.push('<script type="application/ld+json">'+jsonLD(data)+'</script>');
 tags.push(indexingTags());
 if(rendered.about){if(path==='/about')html=html.replace('<div id="about-root"></div>','<div id="about-root">'+rendered.about+'</div>');if(path==='/how-coins-work'||path==='/contact')html=html.replace('<div id="faq-root"></div>','<div id="faq-root">'+rendered.faq+'</div>');}
 if(path==='/how-coins-work'||path==='/contact')tags.push('<noscript><style>.faq-shell[hidden],.faq-panel[hidden]{display:block!important}.help-grid{display:none!important}</style></noscript>');
 if(path==='/about')tags.push('<noscript><style>#about-root [data-reveal]{opacity:1!important;transform:none!important;visibility:visible!important}#about-root .about-mesh{display:none}</style></noscript>');
 if(path==='/join')html=html.replace('<div id="membership-root"></div>','<div id="membership-root"><main><h1 style="margin:0;padding:96px 24px 0;text-align:center;font:400 clamp(32px,5vw,56px)/1.15 \'Brilliant Cut Pro\',sans-serif;color:#f6f4f7">Join the SO/ COLLECTIVE</h1></main></div>');
 if(!html.includes('data-brand-footer')){
  const brand='<p data-brand-footer>2026 SO/ FACET (SOFACET). Lab-grown diamond jewellery from India.</p>';
  html=/<footer\b/i.test(html)?html.replace(/(<footer\b[^>]*>)/i,'$1'+brand):html.replace('</body>','<footer style="padding:24px;text-align:center;font:inherit;color:inherit">'+brand+'</footer></body>');
 }
 return html.replace(/<html\b[^>]*>/i,tag=>tag.replace(/\s+lang=(?:"[^"]*"|'[^']*')/i,'').replace('>',' lang="en-IN">'))
  .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'')
  .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+)["'][^>]*>/gi,'')
  .replace(/<link\b[^>]*rel=["'](?:canonical|icon|apple-touch-icon|manifest)["'][^>]*>/gi,'')
  .replace('</head>',tags.join('\n')+'\n</head>');
}
export function sitemap(products=[]){
 const entries=[...pages.filter(p=>p.index).map(p=>({url:p.canonical})),...pageDefinitions().filter(p=>p.index).map(p=>({url:origin+p.path,modified:p.updatedAt})),...products.map(p=>({url:origin+'/products/'+p.slug,modified:p.updatedAt}))];
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Map(entries.map(p=>[p.url,p])).values()].map(p=>`<url><loc>${escape(p.url)}</loc>${p.modified&&Number.isFinite(Date.parse(p.modified))?'<lastmod>'+new Date(p.modified).toISOString()+'</lastmod>':''}</url>`).join('')+'</urlset>';
}
// The wildcard already permits search and training crawlers, including those named in the brief.
export const robots='User-agent: *\nAllow: /\nSitemap: https://sofacet.com/sitemap.xml\n';
