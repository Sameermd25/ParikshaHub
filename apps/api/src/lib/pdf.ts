import PDFDocument from 'pdfkit';
export async function buildAdmitCard(data:{applicationNo:string;name:string;centre:string;address:string;day:number;shift:number;qrDataUrl:string}){
 const doc=new PDFDocument({size:'A4',margin:48});const chunks:Buffer[]=[];
 const finished=new Promise<Buffer>((resolve,reject)=>{doc.on('data',(c:Buffer)=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject)});
 doc.fontSize(20).text('SAPTAGIRI STATE RECRUITMENT BOARD',{align:'center'});doc.moveDown(.3);doc.fontSize(15).text('PARIKSHAHUB — EXAMINATION ADMIT CARD',{align:'center'});doc.moveDown(1);doc.fontSize(11).text(`Application number: ${data.applicationNo}`);doc.moveDown(.5);doc.fontSize(13).text(`Candidate: ${data.name}`);doc.moveDown(.5);doc.fontSize(11).text(`Examination centre: ${data.centre}`);doc.text(`Address: ${data.address||'As assigned by the board'}`);doc.text(`Exam day: ${data.day}`);doc.text(`Shift: ${data.shift}`);doc.moveDown(1);doc.fontSize(10).text('Instructions: Carry a valid photo identity document. Follow the reporting instructions issued by the board.');
 const qr=Buffer.from(data.qrDataUrl.split(',')[1]||'','base64');doc.image(qr,390,350,{fit:[130,130]});doc.fontSize(9).text('Scan to verify card validity',390,485,{width:130,align:'center'});doc.end();return finished;
}
