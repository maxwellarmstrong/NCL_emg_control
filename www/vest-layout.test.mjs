import test from 'node:test';
import assert from 'node:assert/strict';
import {slotPose,isSleeve} from './vest-layout.mjs';
import {lattice,defaultConfig,evaluateToolPath,validateConfig} from './haptics-core.mjs';
const dist=(a,b)=>Math.hypot(a[0]-b[0],.8*(a[1]-b[1]),a[2]-b[2]);
test('128 distinct sites span shoulders, both sleeves and all sides of the torso',()=>{
 const sites=lattice(),poses=sites.map(slotPose);assert.equal(new Set(poses.map(p=>p.position.join(','))).size,128);
 assert.equal(sites.filter(isSleeve).length,8);assert.equal(poses.filter(p=>p.region==='shoulders').length,16);
 for(let i=0;i<sites.length;i++){assert.ok([...poses[i].position,...poses[i].normal].every(Number.isFinite));assert.equal(poses[i].position[0]>0,sites[i].col<4);assert.equal(poses[i].position[2]>0,sites[i].face==='front');}
 assert.ok(Math.max(...poses.map(p=>p.position[0]))>.32);assert.ok(Math.max(...poses.map(p=>p.position[1]))>1.37);
 const torso=sites.filter(m=>m.row===5).map(slotPose);const angles=torso.map(p=>p.bearing).sort((a,b)=>a-b);assert.ok(Math.max(...angles.slice(1).map((v,i)=>v-angles[i]))<.6);
});
test('curved torso rows have approximately equal physical spacing and regular column intervals',()=>{
 for(let row=3;row<8;row++)for(const face of ['front','back']){const p=Array.from({length:8},(_,col)=>slotPose({face,row,col}).position);const d=p.slice(1).map((v,i)=>dist(v,p[i]));assert.ok(Math.max(...d)/Math.min(...d)<1.12);}
 for(let col=0;col<8;col++){const p=Array.from({length:5},(_,i)=>slotPose({face:'front',row:i+3,col}).position);const d=p.slice(1).map((v,i)=>dist(v,p[i]));assert.ok(Math.max(...d)/Math.min(...d)<1.10);}
});
test('tool position activates the matching body site, including back, shoulders and sleeves',()=>{
 const c=defaultConfig();for(const m of [c.motors[0],c.motors[8],c.motors[38],c.motors[100]]){
 const p=slotPose(m),input={toolX:.2*Math.cos(p.bearing),toolY:.2*Math.sin(p.bearing),toolHeight:.05+(p.position[1]-.52)/.86*.4};
 const out=evaluateToolPath(c,input);assert.ok(out[m.id]>.79);const strongest=Object.entries(out).sort((a,b)=>b[1]-a[1])[0];assert.equal(strongest[0],m.id);
 }
});
test('tool mapping uses input position, mutes on pause/disabled sleeves and rejects undefined bearing',()=>{
 const c=defaultConfig(),m=c.motors[8],p=slotPose(m),i={toolX:.2*Math.cos(p.bearing),toolY:.2*Math.sin(p.bearing),toolHeight:.05+(p.position[1]-.52)/.86*.4};
 assert.notDeepEqual(evaluateToolPath(c,i),evaluateToolPath(c,{...i,toolY:-i.toolY}));
 assert.ok(Object.values(evaluateToolPath(c,i,{running:false})).every(v=>v===0));c.sleeves=false;assert.equal(evaluateToolPath(c,i)[m.id],0);
 assert.ok(Object.values(evaluateToolPath(c,{...i,toolX:0,toolY:0})).every(v=>v===0));assert.ok(Object.values(evaluateToolPath(c,{toolX:NaN})).every(v=>v===0));
});
test('v1 imports preserve custom rules; v2 exports preserve geometry and mode',()=>{
 const original=defaultConfig(),old={...original,version:1};delete old.feedbackMode;delete old.sleeves;delete old.layoutModel;
 const next=validateConfig(old);assert.equal(next.version,2);assert.equal(next.feedbackMode,'rules');assert.deepEqual(next.rules,old.rules);
 assert.deepEqual(validateConfig(JSON.parse(JSON.stringify(original))),original);
 assert.throws(()=>validateConfig({...original,layoutModel:'unknown'}));
});
