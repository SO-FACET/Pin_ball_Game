// Each poll is a short request; verification continues durably on the server.
/** @param {string} gameId
 * @param {{signal?:AbortSignal,onPending?:(message:string)=>void,request:(path:string)=>Promise<any>}} options */
export async function waitForVerification(gameId,{signal,onPending=(_message)=>{},request:send}){
 const deadline=Date.now()+15*60*1000;
 while(true){
  signal?.throwIfAborted();
  const result=await send('/api/games/'+gameId+'/finish');
  if(result.verified===true)return result;
  if(result.pending!==true)throw Error('Your score has not been verified. Please retry.');
  onPending(result.message||'Your submitted game is being verified…');
  if(Date.now()>deadline)throw Error('Your game is retained for verification. Please try saving again shortly.');
  await new Promise((resolve,reject)=>{
   const abort=()=>{clearTimeout(timer);reject(signal.reason||new DOMException('Aborted','AbortError'))};
   const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},3000);
   signal?.addEventListener('abort',abort,{once:true});
  });
 }
}
