import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import QRCode from 'qrcode';
import { connection } from '../lib/queue';
import { prisma } from '../lib/db';
import { scoreSheet } from '../services/exam';
import { buildAdmitCard } from '../lib/pdf';
import { putObject } from '../lib/storage';

async function processJob(job:Job){
 if(job.name==='admit-card'){
  const card=await prisma.admitCard.findUnique({where:{id:job.data.cardId},include:{candidate:{include:{seat:{include:{centre:true}}}}}});
  if(!card||card.status==='VALID'||card.status==='INVALID')return;
  const qr=await QRCode.toDataURL(`${process.env.PUBLIC_BASE_URL||'http://localhost:4000'}/api/qr/${card.qrToken}`);
  const pdf=await buildAdmitCard({applicationNo:card.candidate.applicationNo,name:card.candidate.fullName,centre:card.candidate.seat?.centre.name||'Pending',address:card.candidate.seat?.centre.address||'',day:card.candidate.seat?.day||1,shift:card.candidate.seat?.shift||1,qrDataUrl:qr});
  const key=`admit-cards/${card.id}/v${card.version}.pdf`;const pdfUrl=await putObject(key,pdf,'application/pdf');
  await prisma.admitCard.updateMany({where:{id:card.id,status:{not:'INVALID'}},data:{status:'VALID',pdfUrl}});
  await prisma.auditLog.create({data:{action:'ADMIT_CARD_GENERATED',entityType:'AdmitCard',entityId:card.id,details:{version:card.version}}});return;
 }
 if(job.name==='score-sheet')return scoreSheet(job.data.sheetId,!!job.data.force);
 if(job.name==='notify'){
  const n=await prisma.notification.findUnique({where:{id:job.data.notificationId}});if(!n||n.status==='DELIVERED')return;
  await prisma.notification.update({where:{id:n.id},data:{status:'DELIVERED',deliveredAt:new Date(),attempts:{increment:1}}});return;
 }
 throw new Error(`Unknown job ${job.name}`);
}
const kinds:Record<string,string>={admit:'admit-card-jobs',scoring:'scoring-jobs',notifications:'notification-jobs'};
const requested=process.env.WORKER_KIND||'all';const selected=requested==='all'?Object.values(kinds):[kinds[requested]];
if(selected.some(x=>!x))throw new Error(`Unknown WORKER_KIND: ${requested}`);
const workers=selected.map(queueName=>new Worker(queueName,processJob,{connection,concurrency:queueName==='scoring-jobs'?5:10}));
for(const worker of workers){worker.on('completed',job=>console.log(`[${worker.name}] completed ${job.id} (${job.name})`));worker.on('failed',(job,err)=>console.error(`[${worker.name}] failed ${job?.id}`,err.message));}
process.on('SIGTERM',async()=>{await Promise.all(workers.map(w=>w.close()));await prisma.$disconnect();process.exit(0)});
