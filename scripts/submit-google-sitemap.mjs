// Explicit operator command; no automatic production changes or credential logging.
const site=process.env.GOOGLE_SEARCH_CONSOLE_PROPERTY||'https://sofacet.com/';
if(!['https://sofacet.com/','sc-domain:sofacet.com'].includes(site))throw Error('Unexpected Search Console property');
const sitemap='https://sofacet.com/sitemap.xml';
if(!process.argv.includes('--submit'))console.log(JSON.stringify({dryRun:true,site,sitemap}));
else{
 const token=process.env.GOOGLE_SEARCH_CONSOLE_TOKEN;
 if(!token)throw Error('Missing Google Search Console OAuth token with webmasters scope');
 const r=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/sitemaps/'+encodeURIComponent(sitemap),{method:'PUT',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Search Console submission failed (HTTP '+r.status+'). Check verified property permissions.');
 console.log('Sitemap submitted to the verified Google property.');
}
