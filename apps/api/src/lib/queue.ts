import { Queue } from 'bullmq';
import IORedis from 'ioredis';
export const connection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', { maxRetriesPerRequest: null });
const queues:Record<string,Queue>={
 'admit-card':new Queue('admit-card-jobs',{connection}),
 'score-sheet':new Queue('scoring-jobs',{connection}),
 'notify':new Queue('notification-jobs',{connection})
};
export async function enqueue(name:string,data:unknown,priority=10,jobId?:string){
 const queue=queues[name];if(!queue)throw new Error(`No queue configured for job ${name}`);
 return queue.add(name,data,{jobId,priority,attempts:8,backoff:{type:'exponential',delay:1000},removeOnComplete:1000,removeOnFail:5000});
}
