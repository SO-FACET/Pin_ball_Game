import {enableGoogleTag,googlePage,revokeGoogleTag} from './google-tag.js';

export function googleProvider(win,config,userId=null){
 const id=config.gaId;
 win['ga-disable-'+id]=false;
 const gtag=enableGoogleTag(win,id,{analytics_storage:'granted'});
 const configure=value=>{
  const page=googlePage(win,value);
  gtag('set',page);
  gtag('config',id,{...page,user_id:userId,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_flags:'SameSite=Lax;Secure'});
 };
 configure();
 return {
  track(name,properties){if(name==='page_view')configure(properties.page_path);gtag('event',name,{...properties,...googlePage(win,properties.page_path),send_to:id})},
  identify(value){userId=value;configure()},
  stop(){
   win['ga-disable-'+id]=true;
   revokeGoogleTag(win,id,{analytics_storage:'denied'},/^_ga(?:_|$)|^_gid$|^_gat/);
  },
 };
}
