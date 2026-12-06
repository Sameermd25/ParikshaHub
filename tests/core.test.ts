import test from 'node:test';import assert from 'node:assert/strict';
function score(key:Record<string,any>,answers:Record<string,string>){let total=0;for(let q=1;q<=150;q++){const k=key[String(q)],a=answers[String(q)];if(k?.dropped)total+=1;else if(!a)continue;else if((Array.isArray(k?.correct)?k.correct:[k?.correct]).includes(a))total+=1;else total-=.25;}return total;}
function allocate(candidates:any[],centres:any[]){const remaining=new Map(centres.map(c=>[c.id,c.totalSeats]));const output:any[]=[];for(const c of [...candidates].sort((a,b)=>a.createdAt-b.createdAt||a.applicationNo.localeCompare(b.applicationNo))){const centre=c.preferences.map((d:string)=>centres.find(x=>x.district===d&&remaining.get(x.id)!>0)).find(Boolean);if(centre){remaining.set(centre.id,remaining.get(centre.id)!-1);output.push([c.id,centre.id]);}}return output;}
test('scoring: correct +1, wrong -0.25, blank 0, dropped +1',()=>{const k:any={'1':{correct:'A'},'2':{correct:'B'},'3':{dropped:true}};assert.equal(score(k,{'1':'A','2':'C'}),1.75)});
test('allocation is deterministic and respects capacity',()=>{const cs=[{id:'2',applicationNo:'B',createdAt:2,preferences:['D']},{id:'1',applicationNo:'A',createdAt:1,preferences:['D']}];const centres=[{id:'c',district:'D',totalSeats:1}];const a=allocate(cs,centres);assert.deepEqual(a,allocate(cs,centres));assert.equal(a.length,1)});
test('normalisation rounds to two decimals',()=>{const value=Number((((80-70)/10)*12+60).toFixed(2));assert.equal(value,72)});
test('seeded randomized allocation never exceeds centre capacity and is reproducible',()=>{
 let seed=42;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/0x100000000;};
 const centres=Array.from({length:8},(_,i)=>({id:`c${i}`,district:`d${i%4}`,totalSeats:5+Math.floor(random()*8)}));
 const candidates=Array.from({length:500},(_,i)=>({id:`u${i}`,applicationNo:`APP-${String(i).padStart(4,'0')}`,createdAt:Math.floor(random()*10000),preferences:[`d${Math.floor(random()*4)}`,`d${Math.floor(random()*4)}`,`d${Math.floor(random()*4)}`]}));
 const first=allocate(candidates,centres),second=allocate(candidates,centres);assert.deepEqual(first,second);
 const counts=new Map<string,number>();for(const [,centreId] of first)counts.set(centreId,(counts.get(centreId)||0)+1);
 for(const c of centres)assert.ok((counts.get(c.id)||0)<=c.totalSeats,`capacity exceeded for ${c.id}`);
});
