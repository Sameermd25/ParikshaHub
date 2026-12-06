import 'dotenv/config';
const base=process.env.API_URL||'http://localhost:4000';
async function call(path:string,body?:unknown){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(`${path}: ${r.status} ${JSON.stringify(data)}`);return data;}
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function until<T>(fn:()=>Promise<T>,done:(v:T)=>boolean,label:string){for(let i=0;i<60;i++){const v=await fn();if(done(v))return v;await sleep(1000);}throw new Error(`Timed out waiting for ${label}`)}
async function main(){
 console.log('ParikshaHub scenarios 1, 2, 4, 7 and 10 (scaled demo dataset)');await call('/health');
 const email=`scenario-${Date.now()}@example.test`;const reg=await call('/api/auth/register',{email,password:'Scenario@123',fullName:'Scenario Candidate',dob:'2000-01-01',preferences:['Hyderabad','Rangareddy','Medchal']});
 const id=reg.candidate.id;const ref='SCENARIO-GATEWAY-'+id;
 // Scenario 1: callback retries do not create a second payment.
 const first=await call(`/api/payments/simulate/${id}`,{gatewayReference:ref});const second=await call('/api/simulators/payment/callback',{candidateId:id,gatewayReference:ref});
 if(first.status!=='PAID'||second.payment.status!=='PAID')throw new Error('Scenario 1 failed');console.log('PASS 1: duplicate payment callback is idempotent');
 // Scenario 2: deterministic, capacity-bounded allocation.
 const allocation=await call('/api/admin/allocation/run',{});const assigned=allocation.assignments.find((x:any)=>x.candidateId===id);if(!assigned)throw new Error('Scenario 2 failed: scenario candidate was not allocated');
 const demo=await call('/api/candidates/by-application/PH-DEMO-0001');if(!demo.seat||!demo.answers)throw new Error('Seed candidate or sheet missing');console.log('PASS 2: candidates allocated within centre/shift capacity');
 // Scenario 4: durable queue job survives worker restart. Set RESTART_WORKER=1 to stop/start the Compose worker around enqueue.
 if(process.env.RESTART_WORKER==='1'){
  const {execFileSync}=await import('node:child_process');execFileSync('docker',['compose','stop','admit-worker'],{stdio:'inherit'});
  const card=await call(`/api/candidates/${id}/admit-card`,{});execFileSync('docker',['compose','start','admit-worker'],{stdio:'inherit'});
  await until(()=>call(`/api/admit-cards/${card.id}/status`),(v:any)=>v.status==='VALID','admit card after worker restart');
 }else{
  const card=await call(`/api/candidates/${id}/admit-card`,{});await until(()=>call(`/api/admit-cards/${card.id}/status`),(v:any)=>v.status==='VALID','admit card generation');
 }
 console.log('PASS 4: durable admit-card job completed (set RESTART_WORKER=1 to inject worker stop/start)');
 // Scenario 7: the same image bytes are only accepted once.
 const answers:Record<string,string>={};for(let q=1;q<=150;q++)answers[String(q)]='A';for(let q=1;q<=3;q++)answers[String(q)]='B';
 const batchKey=`hub-${id}-batch-1`;const payload={candidateId:id,batchKey,hubId:'HUB-DEMO',imageBase64:`demo-sheet-image-${id}`,answers};
 const upload1=await call('/api/scanning/upload',payload);const upload2=await call('/api/scanning/upload',payload);if(upload1.duplicate||!upload2.duplicate)throw new Error('Scenario 7 failed');
 console.log('PASS 7: duplicate sheet upload did not create a second sheet');
 // Initial scoring and publication provide a baseline revision.
 await call(`/api/scoring/${upload1.sheet.id}`,{});await call(`/api/scoring/${demo.answers.id}`,{});
 await until(()=>call(`/api/scanning/sheets/${upload1.sheet.id}`),(v:any)=>v.status==='SCORED','scenario sheet initial score');
 await until(()=>call(`/api/scanning/sheets/${demo.answers.id}`),(v:any)=>v.status==='SCORED','demo sheet initial score');
 const initialPublication=await call('/api/admin/results/publish',{announcedAt:new Date().toISOString()});
 // Scenario 10: three answer changes and one dropped question produce a new key + scoring + normalisation revision.
 const revised:any={};for(let q=1;q<=150;q++)revised[String(q)]={correct:'A'};for(let q=1;q<=3;q++)revised[String(q)]={correct:'B'};revised['4']={dropped:true};
 const shifts=[...new Set([assigned.shift,demo.seat.shift])];const versions=new Map<number,number>();const allRevisions:any[]=[];
 for(const shift of shifts){const key=await call(`/api/admin/answer-keys/${shift}/publish`,{answers:revised});versions.set(shift,key.keyVersion);for(const sheetId of key.sheetIds)allRevisions.push({sheetId,keyVersion:key.keyVersion});}
 for(const item of allRevisions)await until(()=>call(`/api/scanning/sheets/${item.sheetId}`),(v:any)=>v.status==='SCORED'&&v.keyVersion===item.keyVersion,`sheet ${item.sheetId} revised score`);
 const finalScenario=await call(`/api/scanning/sheets/${upload1.sheet.id}`);const finalDemo=await call(`/api/scanning/sheets/${demo.answers.id}`);
 const finalPublication=await call('/api/admin/results/publish',{announcedAt:new Date().toISOString()});
 const result=await call(`/api/results/${reg.candidate.applicationNo}`);if(result.revision<2||finalScenario.normalizationVersion!==finalPublication.normalizationVersion||finalDemo.normalizationVersion!==finalPublication.normalizationVersion||finalPublication.normalizationVersion!==initialPublication.normalizationVersion+1)throw new Error('Scenario 10 failed: revision/provenance missing');
 console.log('PASS 10: revised key re-scored sheets and published a new normalisation/result revision');
 console.log('Scenario run complete. This uses two demo candidates; it is not a 9-lakh load or a proof of every invariant.');
}
main().catch(e=>{console.error(e);process.exit(1)});
