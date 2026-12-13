import {safePagePath} from './privacy.js';

export function googlePage(win,value=win.location.href){
 const path=safePagePath(value,win.location.origin);
 return {page_location:win.location.origin+path,page_title:path,page_referrer:''};
}

// GA4 and Ads share one library. Each destination updates its own consent fields.
export function enableGoogleTag(win,id,consent){
 win.dataLayer??=[];
 const gtag=win.gtag??=function(){win.dataLayer.push(arguments)};
 const existing=win.document.getElementById('sofacet-ga');
 if(!existing){
  gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
 }
 gtag('consent','update',consent);
 if(!existing){
  gtag('js',new Date());
  const script=win.document.createElement('script');
  script.id='sofacet-ga';
  script.async=true;
  script.referrerPolicy='no-referrer';
  script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);
  win.document.head.append(script);
 }
 return gtag;
}

export function revokeGoogleTag(win,id,consent,cookiePattern){
 // A withdrawal during script loading must preserve the other destination's queue.
 for(let i=win.dataLayer.length-1;i>=0;i--){
  const command=win.dataLayer[i];
  const targetsDestination=(command?.[0]==='config'&&command[1]===id)||(command?.[0]==='event'&&command[2]?.send_to===id);
  if(targetsDestination){
   win.dataLayer.splice(i,1);
  }
 }
 win.gtag('consent','update',consent);
 const labels=win.location.hostname.split('.');
 const domains=['',win.location.hostname];
 for(let i=1;i<labels.length-1;i++)domains.push(labels.slice(i).join('.'));
 for(const cookie of win.document.cookie.split(';')){
  const name=cookie.split('=')[0].trim();
  if(cookiePattern.test(name)){
   for(const domain of domains)win.document.cookie=name+'=; Max-Age=0; Path=/'+(domain?'; Domain='+domain:'');
  }
 }
}
