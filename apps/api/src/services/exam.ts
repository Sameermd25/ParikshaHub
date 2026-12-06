import { prisma } from '../lib/db';
import { enqueue } from '../lib/queue';
import { HttpError } from '../lib/errors';
import { randomUUID, createHash } from 'crypto';
import { putObject } from '../lib/storage';

export async function registerCandidate(input: {email:string;passwordHash:string;fullName:string;dob:string;preferences:string[];disability?:boolean;feeWaiver?:boolean;requiresGroundFloor?:boolean;requiresScribe?:boolean}) {
 if (input.preferences.length !== 3 || new Set(input.preferences).size !== 3) throw new HttpError(400,'Exactly three distinct district preferences are required');
 return prisma.$transaction(async tx => {
  const user = await tx.user.create({data:{email:input.email.toLowerCase(),passwordHash:input.passwordHash,role:'CANDIDATE'}});
  const candidate = await tx.candidate.create({data:{userId:user.id,fullName:input.fullName,dob:new Date(input.dob),applicationNo:`PH-${Date.now()}-${randomUUID().slice(0,6).toUpperCase()}`,preferences:input.preferences,disability:!!input.disability,feeWaiver:!!input.feeWaiver,requiresGroundFloor:!!input.requiresGroundFloor,requiresScribe:!!input.requiresScribe}});
  await tx.payment.create({data:{candidateId:candidate.id,amount: candidate.feeWaiver ? 0 : 500,status:candidate.feeWaiver?'WAIVED':'PENDING',idempotencyKey:`application:${candidate.id}`}});
  await tx.outboxEvent.create({data:{eventType:'candidate.registered',aggregateId:candidate.id,payload:{candidateId:candidate.id,applicationNo:candidate.applicationNo}}});
  return {candidate,user:{id:user.id,email:user.email,role:user.role}};
 });
}

export async function confirmPayment(candidateId:string, gatewayReference:string, idempotencyKey:string) {
 return prisma.$transaction(async tx => {
  const payment = await tx.payment.findUnique({where:{candidateId}});
  if (!payment) throw new HttpError(404,'Payment not found');
  if (payment.status === 'WAIVED') return payment;
  if (payment.status === 'PAID') return payment;
  const existing = await tx.payment.findUnique({where:{idempotencyKey:payment.idempotencyKey}});
  if (existing?.status === 'PAID') return existing;
  return tx.payment.update({where:{candidateId},data:{status:'PAID',gatewayReference}});
 },{isolationLevel:'Serializable'});
}

export async function allocateSeats() {
 return prisma.$transaction(async tx => {
  const candidates = await tx.candidate.findMany({where:{payment:{is:{status:{in:['PAID','WAIVED']}}},seat:{is:null}},orderBy:[{createdAt:'asc'},{applicationNo:'asc'}]});
  const centres = await tx.centre.findMany({orderBy:[{district:'asc'},{name:'asc'}]});
  const capacities = new Map<string,{total:number;ground:number;scribe:number}>();
  const existing=await tx.allocation.findMany({include:{candidate:{select:{requiresGroundFloor:true,requiresScribe:true}}}});
  const used=new Map<string,{total:number;ground:number;scribe:number}>();
  for(const a of existing){const k=`${a.centreId}:${a.day}:${a.shift}`;const v=used.get(k)||{total:0,ground:0,scribe:0};v.total++;if(a.candidate.requiresGroundFloor)v.ground++;if(a.candidate.requiresScribe)v.scribe++;used.set(k,v);}
  for (const c of centres) for(let day=1;day<=2;day++) for(let shift=1;shift<=3;shift++) {
   const k=`${c.id}:${day}:${shift}`,v=used.get(k)||{total:0,ground:0,scribe:0};
   capacities.set(k,{total:c.totalSeats-v.total,ground:c.groundFloorSeats-v.ground,scribe:c.scribeSeats-v.scribe});
  }
  const assignments:any[]=[];
  for (let index=0;index<candidates.length;index++) {
   const candidate=candidates[index]; let chosen:any; let chosenDay=1; let chosenShift=1;
   const slotOrder=Array.from({length:6},(_,n)=>(index+n)%6);
   outer: for (const district of candidate.preferences) {
    for(const slot of slotOrder) {
     const day=1+Math.floor(slot/3), shift=1+(slot%3);
     const centre=centres.find(c=>c.district===district && (capacities.get(`${c.id}:${day}:${shift}`)?.total??0)>0 && (!candidate.requiresGroundFloor || (capacities.get(`${c.id}:${day}:${shift}`)?.ground??0)>0) && (!candidate.requiresScribe || (capacities.get(`${c.id}:${day}:${shift}`)?.scribe??0)>0));
     if(centre){chosen=centre;chosenDay=day;chosenShift=shift;break outer;}
    }
   }
   if (!chosen) continue;
   const cap=capacities.get(`${chosen.id}:${chosenDay}:${chosenShift}`)!; cap.total--; if(candidate.requiresGroundFloor)cap.ground--; if(candidate.requiresScribe)cap.scribe--;
   const allocation=await tx.allocation.create({data:{candidateId:candidate.id,centreId:chosen.id,shift:chosenShift,day:chosenDay}});
   assignments.push({candidateId:candidate.id,applicationNo:candidate.applicationNo,allocationId:allocation.id,centre:chosen.name,day:chosenDay,shift:chosenShift});
  }
  await tx.auditLog.create({data:{action:'SEAT_ALLOCATION_RUN',entityType:'Allocation',entityId:'bulk',details:{assigned:assignments.length,unassigned:candidates.length-assignments.length}}});
  return {assigned:assignments.length,unassigned:candidates.length-assignments.length,assignments};
 },{isolationLevel:'Serializable',timeout:120000});
}

export async function requestAdmitCard(candidateId:string, urgent=false) {
 const candidate=await prisma.candidate.findUnique({where:{id:candidateId},include:{seat:{include:{centre:true}},admitCards:{orderBy:{version:'desc'},take:1}}});
 if(!candidate?.seat) throw new HttpError(409,'Seat has not been allocated');
 const version=(candidate.admitCards[0]?.version??0)+1;
 const card=await prisma.$transaction(async tx=>{
  await tx.admitCard.updateMany({where:{candidateId,status:{in:['VALID','QUEUED','PROCESSING']}},data:{status:'INVALID'}});
  return tx.admitCard.create({data:{candidateId,version,status:'QUEUED',qrToken:randomUUID()}});
 },{isolationLevel:'Serializable'});
 await enqueue('admit-card',{cardId:card.id},urgent?1:10,`admit-${card.id}`);
 return card;
}

export async function uploadSheet(input:{candidateId:string;batchKey:string;imageBase64:string;answers:Record<string,string>;hubId:string;mimeType?:string}) {
 const imageBytes=Buffer.from(input.imageBase64.replace(/^data:[^;]+;base64,/,''),'base64');
 if(!imageBytes.length) throw new HttpError(400,'A valid answer-sheet image is required');
 const checksum=createHash('sha256').update(imageBytes).digest('hex');
 const prior=await prisma.answerSheet.findUnique({where:{checksum}});
 if(prior) return {sheet:prior,duplicate:true};
 const imageUrl=await putObject(`scans/${checksum}`,imageBytes,input.mimeType||'image/jpeg');
 try{return await prisma.$transaction(async tx=>{
  const prior=await tx.answerSheet.findUnique({where:{checksum}});
  if(prior) return {sheet:prior,duplicate:true};
  const batch=await tx.scanBatch.upsert({where:{batchKey:input.batchKey},create:{hubId:input.hubId,batchKey:input.batchKey,expectedCount:1,status:'PROCESSING'},update:{expectedCount:{increment:1}}});
  const sheet=await tx.answerSheet.create({data:{candidateId:input.candidateId,batchId:batch.id,imageUrl,checksum,answers:input.answers,status:'UPLOADED'}});
  await tx.scanBatch.update({where:{id:batch.id},data:{receivedCount:{increment:1}}});
  await tx.outboxEvent.create({data:{eventType:'sheet.uploaded',aggregateId:sheet.id,payload:{sheetId:sheet.id,candidateId:input.candidateId}}});
  return {sheet,duplicate:false};
 });}catch(error:any){if(error?.code==='P2002'){const prior=await prisma.answerSheet.findUnique({where:{checksum}});if(prior)return {sheet:prior,duplicate:true};}throw error;}
}

export async function scoreSheet(sheetId:string, force=false) {
 return prisma.$transaction(async tx=>{
  const sheet=await tx.answerSheet.findUnique({where:{id:sheetId},include:{candidate:{include:{seat:true}}}});
  if(!sheet) throw new HttpError(404,'Sheet not found');
  if(sheet.status==='SCORED' && !force) return sheet;
  const key=await tx.answerKey.findFirst({where:{shift:sheet.candidate.seat?.shift ?? 1,published:true},orderBy:{version:'desc'}});
  if(!key) throw new HttpError(409,'No published answer key');
  const answers=sheet.answers as Record<string,string>; const keyAnswers=key.answers as Record<string,any>;
  let raw=0; let wrongAnswers=0;
  for(let q=1;q<=150;q++) { const expected=keyAnswers[String(q)]; const actual=answers[String(q)]; if(expected?.dropped) raw+=1; else if(!actual) continue; else if((Array.isArray(expected?.correct)?expected.correct:[expected?.correct]).includes(actual)) raw+=1; else { raw-=0.25; wrongAnswers++; } }
  return tx.answerSheet.update({where:{id:sheetId},data:{status:'SCORED',rawMarks:raw,wrongAnswers,keyVersion:key.version,scoredAt:new Date()}});
 });
}

export async function publishResults(announcedAt:string) {
 const when=new Date(announcedAt); if(Number.isNaN(when.getTime())) throw new HttpError(400,'Invalid publication time');
 if(Date.now()<when.getTime()) throw new HttpError(409,'Publication time has not arrived');
 return prisma.$transaction(async tx=>{
  // Serialize publication attempts. Read Committed isolation ensures the queries
  // after this lock see the result of any publication that just committed.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(7242026120601)::text AS locked`;

  const sheets=await tx.answerSheet.findMany({where:{status:'SCORED',candidate:{is:{payment:{is:{status:{in:['PAID','WAIVED']}}},seat:{isNot:null}}}},include:{candidate:{include:{seat:true}}}});
  const expected=await tx.answerSheet.count({where:{candidate:{is:{payment:{is:{status:{in:['PAID','WAIVED']}}},seat:{isNot:null}}}}});
  if(sheets.length<expected) throw new HttpError(409,`Cannot publish: ${expected-sheets.length} eligible sheets remain unscored`);

  const shifts=[1,2,3]; const stats:any={};
  for(const shift of shifts){const vals=sheets.filter(s=>s.candidate.seat?.shift===shift).map(s=>s.rawMarks??0);const mean=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0;const std=vals.length?Math.sqrt(vals.reduce((a,b)=>a+(b-mean)**2,0)/vals.length):1;stats[shift]={mean,std:std||1};}
  const overall=sheets.map(s=>s.rawMarks??0);const om=overall.reduce((a,b)=>a+b,0)/(overall.length||1);const os=Math.sqrt(overall.reduce((a,b)=>a+(b-om)**2,0)/(overall.length||1))||1;
  const rows=sheets.map(s=>{const st=stats[s.candidate.seat?.shift??1];return {sheet:s,candidate:s.candidate,normalized:Number(((((s.rawMarks??0)-st.mean)/st.std)*os+om).toFixed(2))}}).sort((a,b)=>b.normalized-a.normalized||(a.sheet.wrongAnswers??0)-(b.sheet.wrongAnswers??0)||a.candidate.dob.getTime()-b.candidate.dob.getTime());

  // Idempotency: if every currently eligible candidate already has the exact
  // published score, rank and answer-key version, return the existing result
  // without creating another normalization, revision, audit row or outbox event.
  if(rows.length){
   const existing=await tx.candidateResult.findMany({where:{candidateId:{in:rows.map(r=>r.candidate.id)}}});
   const byCandidate=new Map(existing.map(result=>[result.candidateId,result]));
   const publishedCount=await tx.candidateResult.count({where:{status:'PUBLISHED'}});
   const unchanged=publishedCount===rows.length && existing.length===rows.length && rows.every((r,index)=>{
    const result=byCandidate.get(r.candidate.id);
    return !!result && result.status==='PUBLISHED'
     && Math.abs(result.rawMarks-(r.sheet.rawMarks??0))<0.0001
     && Math.abs(result.normalizedMarks-r.normalized)<0.0001
     && result.wrongAnswers===(r.sheet.wrongAnswers??0)
     && result.rank===index+1
     && result.keyVersion===(r.sheet.keyVersion??1);
   });
   if(unchanged){
    const normalizationVersion=existing[0].normalizationVersion;
    return {published:rows.length,normalizationVersion,alreadyPublished:true,top:rows.slice(0,10).map((r,index)=>({applicationNo:r.candidate.applicationNo,marks:r.normalized,rank:index+1}))};
   }
  } else {
   const priorEmptyPublication=await tx.outboxEvent.findFirst({where:{eventType:'results.published',aggregateId:'all',payload:{path:['count'],equals:0}},orderBy:{createdAt:'desc'}});
   if(priorEmptyPublication){
    const latestNormalization=await tx.normalization.findFirst({orderBy:{version:'desc'}});
    return {published:0,normalizationVersion:latestNormalization?.version??0,alreadyPublished:true,top:[]};
   }
  }

  const latestNormalization=await tx.normalization.findFirst({orderBy:{version:'desc'}});const normalizationVersion=(latestNormalization?.version??0)+1;
  await tx.normalization.create({data:{version:normalizationVersion,shiftStats:stats,overallMean:om,overallStd:os}});
  for(const r of rows)await tx.answerSheet.update({where:{id:r.sheet.id},data:{normalizationVersion}});
  for(let i=0;i<rows.length;i++){const r=rows[i];const result=await tx.candidateResult.upsert({where:{candidateId:r.candidate.id},create:{candidateId:r.candidate.id,rawMarks:r.sheet.rawMarks??0,normalizedMarks:r.normalized,wrongAnswers:r.sheet.wrongAnswers??0,rank:i+1,status:'PUBLISHED',keyVersion:r.sheet.keyVersion??1,normalizationVersion,publishedAt:new Date()},update:{rawMarks:r.sheet.rawMarks??0,normalizedMarks:r.normalized,wrongAnswers:r.sheet.wrongAnswers??0,rank:i+1,status:'PUBLISHED',normalizationVersion,keyVersion:r.sheet.keyVersion??1,revision:{increment:1},reason:'Revised scoring and normalisation',publishedAt:new Date()}});await tx.resultRevision.create({data:{candidateResultId:result.id,revision:result.revision,rawMarks:result.rawMarks,normalizedMarks:result.normalizedMarks,wrongAnswers:result.wrongAnswers,rank:result.rank??i+1,keyVersion:result.keyVersion,normalizationVersion:result.normalizationVersion,reason:result.revision===1?'Initial publication':'Revised scoring and normalisation'}});}
  await tx.auditLog.create({data:{action:'RESULTS_PUBLISHED',entityType:'Result',entityId:'all',details:{count:rows.length,announcedAt:when.toISOString(),normalizationVersion}}});
  await tx.outboxEvent.create({data:{eventType:'results.published',aggregateId:'all',payload:{count:rows.length,normalizationVersion}}});
  return {published:rows.length,normalizationVersion,alreadyPublished:false,top:rows.slice(0,10).map((r,index)=>({applicationNo:r.candidate.applicationNo,marks:r.normalized,rank:index+1}))};
 },{timeout:120000});
}


