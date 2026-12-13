// Manual operation only. Never invoked by builds, startup or ordinary requests.
import {readFile} from 'node:fs/promises';
import {indexNowPayload,submitIndexNow} from '../indexing.mjs';
const args=process.argv.slice(2),file=args.find(x=>x!=='--submit');
if(!file)throw Error('Usage: node scripts/submit-indexnow.mjs urls.json [--submit]');
const urls=JSON.parse(await readFile(file,'utf8'));
const p=indexNowPayload(urls);
if(args.includes('--submit'))console.log(await submitIndexNow(urls));
else console.log(JSON.stringify({dryRun:true,host:p.host,count:p.urlList.length,urls:p.urlList},null,2));
