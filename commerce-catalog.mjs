// Public Medusa Store API only. No customer/admin API, credentials, or write operations.
const allowed=new Set(['so-me','so-pop','so-chrome','so-grand','so-icon','so-sexy']);
const truth=value=>value===true||value==='true';
export const publicURL=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
export function mapProduct(row){
 const md=row.metadata||{};
 if(row.status&&row.status!=='published'||truth(md.catalog_retired)||!allowed.has(row.collection?.handle)||!/^[-a-z0-9]+$/.test(row.handle||''))return null;
 const variants=(row.variants||[]).map(v=>{
  const cp=v.calculated_price;
  const price=cp?.currency_code==='inr'&&Number.isFinite(cp.calculated_amount)&&cp.calculated_amount>0?cp.calculated_amount:null;
  const options=(v.options||[]).filter(o=>o.option?.title).map(o=>({name:o.option.title,value:o.value}));
  const stock=(v.inventory_items||[]).flatMap(i=>i.inventory?.location_levels||[]).some(l=>Number(l.available_quantity)>0);
  const madeToOrder=truth(v.metadata?.made_to_order)||truth(md.made_to_order)||md.availability==='made_to_order';
  return {id:v.id,title:v.title,sku:v.sku||null,price,options,madeToOrder,available:v.manage_inventory===false||v.allow_backorder===true||stock};
 });
 const image=publicURL(md.storefront_model_image)||publicURL(md.model_image)||publicURL(row.thumbnail);
 const images=[...new Set([image,row.thumbnail,...(row.images||[]).map(i=>i.url)].map(publicURL).filter(Boolean))];
 const certificate=md.certificate&&typeof md.certificate==='object'?md.certificate:{};
 // A certification label is not an individual report number.
 const report=typeof certificate.number==='string'?certificate.number:typeof md.igi_number==='string'?md.igi_number:null;
 return {id:row.id,slug:row.handle,name:row.title,description:row.description||'',collection:row.collection.handle,images,variants,
  enquiry:truth(md.storefront_enquiry_only)||!variants.length,diamondWeight:md.diamond_weight??null,goldWeight:md.gold_weight??null,
  certificate:{certification:certificate.certification||null,number:report},updatedAt:row.updated_at||null};
}
export function createCatalog({env=process.env,fetcher=fetch,now=Date.now}={}){
 let cached,pending;
 const backend=env.CATALOG_MEDUSA_URL||'https://backend-production-082b.up.railway.app';
 const key=env.CATALOG_PUBLISHABLE_KEY;
 async function request(path,params={}){
  if(!key)throw Error('catalog_not_configured');
  const url=new URL(path,backend);url.search=new URLSearchParams(params);
  const r=await fetcher(url,{headers:{'x-publishable-api-key':key},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('catalog_upstream_unavailable');return r.json();
 }
 async function load(){
  const {regions}=await request('/store/regions');const region=regions.find(r=>r.currency_code==='inr');if(!region)throw Error('catalog_inr_region_missing');
  const products=[];
  for(let offset=0;offset<20000;){
   const page=await request('/store/products',{limit:100,offset,region_id:region.id,fields:'id,title,handle,description,status,updated_at,thumbnail,metadata,*collection,*images,*variants,*variants.options,*variants.options.option,*variants.calculated_price,*variants.inventory_items.inventory.location_levels'});
   products.push(...page.products.map(mapProduct).filter(Boolean));offset+=page.products.length;if(!page.products.length||offset>=page.count)break;
  }
  const preview=await request('/store/custom/catalog-preview');
  const ids=new Set(products.map(p=>p.id));
  // This public endpoint explicitly approves enquiry-only drafts and strips variants/private fields.
  products.push(...(preview.products||[]).filter(p=>!ids.has(p.id)&&truth(p.metadata?.storefront_enquiry_only)).map(mapProduct).filter(Boolean));
  cached={products,at:now()};return cached;
 }
 return {configured:!!key,async read(){if(cached&&now()-cached.at<60000)return cached;if(!pending)pending=load().finally(()=>{pending=null});return pending;}};
}
export const catalog=createCatalog();
