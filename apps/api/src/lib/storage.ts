import { S3Client, CreateBucketCommand, HeadBucketCommand, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
const bucket=process.env.MINIO_BUCKET||'parikshahub';
export const s3=new S3Client({region:'us-east-1',endpoint:`http://${process.env.MINIO_ENDPOINT||'localhost'}:${process.env.MINIO_PORT||'9000'}`,forcePathStyle:true,credentials:{accessKeyId:process.env.MINIO_ACCESS_KEY||'minioadmin',secretAccessKey:process.env.MINIO_SECRET_KEY||'minioadmin'}});
export async function ensureBucket(){try{await s3.send(new HeadBucketCommand({Bucket:bucket}));}catch{await s3.send(new CreateBucketCommand({Bucket:bucket}));}}
export async function putObject(key:string,body:Buffer,contentType:string){await ensureBucket();await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:body,ContentType:contentType}));return `storage://${bucket}/${key}`;}
export async function getObject(key:string){return s3.send(new GetObjectCommand({Bucket:bucket,Key:key}));}
