import {timingSafeEqual} from 'node:crypto';
export function indexingTags(env=process.env){
 const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return [['google-site-verification',env.GOOGLE_SITE_VERIFICATION],['msvalidate.01',env.BING_SITE_VERIFICATION]].filter(([,v])=>v).map(([k,v])=>`<meta name="${k}" content="${esc(v)}">`).join('\n');
}
export function indexNowKey(env=process.env){const k=env.INDEXNOW_KEY||'';return /^[a-zA-Z0-9-]{8,128}$/.test(k)?k:null;}
export function authorizedSubmission(header,env=process.env){const secret=env.INDEXING_ADMIN_SECRET;return !!secret&&Buffer.byteLength(header||'')===Buffer.byteLength(secret)&&timingSafeEqual(Buffer.from(header),Buffer.from(secret));}
export function indexNowPayload(urls,{env=process.env}={}){
 const key=indexNowKey(env);if(!key)throw Error('IndexNow key not configured');
 if(!Array.isArray(urls)||!urls.length||urls.length>10000)throw Error('Invalid IndexNow URL count');
 for(const value of urls){const u=new URL(value);if(u.origin!=='https://sofacet.com'||u.search||u.hash||u.username||u.password)throw Error('IndexNow accepts clean production URLs only');}
 return {host:'sofacet.com',key,keyLocation:`https://sofacet.com/${key}.txt`,urlList:[...new Set(urls)]};
}
export async function submitIndexNow(urls,{env=process.env,fetcher=fetch}={}){
 if(env.INDEXNOW_SUBMISSIONS_ENABLED!=='true')throw Error('IndexNow submissions disabled');
 const payload=indexNowPayload(urls,{env});
 const r=await fetcher('https://api.indexnow.org/indexnow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
 if(![200,202].includes(r.status))throw Error('IndexNow submission failed');return {accepted:true,status:r.status,count:payload.urlList.length};
}
