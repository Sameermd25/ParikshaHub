import 'dotenv/config';import{PrismaClient}from'@prisma/client';import bcrypt from'bcryptjs';
const p=new PrismaClient();
async function main(){
 const admin=await p.user.upsert({where:{email:'admin@pariksha.demo'},update:{},create:{email:'admin@pariksha.demo',passwordHash:await bcrypt.hash('Admin@12345',10),role:'ADMIN'}});
 const districts=['Hyderabad','Rangareddy','Medchal','Warangal','Karimnagar','Nizamabad'];
 for(let i=0;i<districts.length;i++){const d=districts[i];await p.centre.upsert({where:{id:`centre-${i+1}`},update:{},create:{id:`centre-${i+1}`,name:`${d} Government Examination Centre`,district:d,address:`${d}, Telangana`,totalSeats:1200,groundFloorSeats:300,scribeSeats:100}})}
 let existing=await p.user.findUnique({where:{email:'candidate@pariksha.demo'},include:{candidate:true}});
 if(!existing){const u=await p.user.create({data:{email:'candidate@pariksha.demo',passwordHash:await bcrypt.hash('Candidate@123',10),role:'CANDIDATE'}});const c=await p.candidate.create({data:{userId:u.id,fullName:'Demo Candidate',dob:new Date('2001-04-12'),applicationNo:'PH-DEMO-0001',preferences:['Hyderabad','Rangareddy','Medchal']}});await p.payment.create({data:{candidateId:c.id,amount:500,status:'PAID',idempotencyKey:`application:${c.id}`,gatewayReference:'GW-DEMO-001'}});existing=await p.user.findUnique({where:{email:'candidate@pariksha.demo'},include:{candidate:true}})}
 const answers:any={};for(let i=1;i<=150;i++)answers[String(i)]='A';
 if(existing?.candidate)await p.answerSheet.upsert({where:{candidateId:existing.candidate.id},update:{},create:{candidateId:existing.candidate.id,imageUrl:'object://demo/seed-sheet',checksum:'demo-seed-sheet-checksum',answers,status:'UPLOADED'}});
 const keyAnswers:any={};for(let i=1;i<=150;i++)keyAnswers[String(i)]={correct:'A'};
 for(const shift of [1,2,3]) await p.answerKey.upsert({where:{shift_version:{shift,version:1}},update:{},create:{version:1,shift,answers:keyAnswers,published:true}});
 console.log('Seed complete. Admin:',admin.email);
}
main().catch(e=>{console.error(e);process.exit(1)}).finally(()=>p.$disconnect());
