import {enableGoogleTag,googlePage,revokeGoogleTag} from './google-tag.js';

const adsId='AW-18606355590';
const adConsent=value=>({ad_storage:value,ad_user_data:value,ad_personalization:value});

export function installGoogleAds(win){
 if(win.top!==win)return;
 let active=false;
 function sync(){
  const allowed=win.sofacetCookiePreferences?.allows('advertising')===true;
  if(allowed===active)return;
  active=allowed;
  if(allowed){
   const gtag=enableGoogleTag(win,adsId,adConsent('granted'));
   const page=googlePage(win);
   // The server supplies canonical paths for public catalogue and editorial pages.
   const canonical=win.document.querySelector('link[rel="canonical"]')?.href;
   if(canonical){
    page.page_title=new URL(canonical).pathname;
    page.page_location=win.location.origin+page.page_title;
   }
   gtag('config',adsId,page);
  }else{
   revokeGoogleTag(win,adsId,adConsent('denied'),/^_gcl_/);
  }
 }
 win.addEventListener('sofacet:cookie-preferences',sync);
 win.addEventListener('pageshow',sync);
 sync();
}
