import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,defaultRule,makeLayout,newMotor,moveMotor,slotKey,evaluate,validateConfig} from './haptics-core.mjs';
test('presets occupy unique valid sockets and preserve requested face counts',()=>{
 for(const count of [0,1,28,32,64,128]) {const a=Math.ceil(count/2),b=Math.floor(count/2);const m=makeLayout(a,b); assert.equal(m.length,count);assert.equal(new Set(m.map(slotKey)).size,count);assert.equal(m.filter(x=>x.face==='front').length,a);validateConfig({...defaultConfig(),motors:m});}
 assert.throws(()=>makeLayout(65,0));
});
test('placement moves identity and rejects occupied cells',()=>{
 const m=makeLayout(2,0);const moved=moveMotor(m,m[0].id,{face:'back',row:3,col:3});assert.equal(moved[0].id,m[0].id);assert.equal(moved[0].face,'back');assert.throws(()=>moveMotor(m,m[0].id,m[1]));
 const next=newMotor(moved,{face:'front',row:3,col:4}); assert.ok(!moved.some(m=>m.id===next.id));
});
test('amplitude mapping clamps, combines by maximum and mutes',()=>{
 const c=defaultConfig();c.master=.5;c.rules=[{...defaultRule(),source:'contact',min:0,max:100,pattern:'steady',gain:.8},{...defaultRule('r2'),source:'contact',min:0,max:100,pattern:'steady',gain:.6}];
 const out=evaluate(c,{contact:50},0);assert.equal(out.M001,.2);assert.equal(out.M065,0);assert.equal(evaluate(c,{contact:1000},0).M001,.4);assert.equal(evaluate(c,{contact:-1},0).M001,0);assert.equal(evaluate(c,{contact:100},0,{running:false}).M001,0);
 c.motors[0].enabled=false;assert.equal(evaluate(c,{contact:100},0).M001,0);assert.equal(evaluate(c,{},0).M002,0);
});
test('pulse and double tap have deterministic on/off windows',()=>{
 const c=defaultConfig();c.master=1;c.rules=[{...defaultRule(),source:'contact',min:0,max:100,pattern:'double',gain:1}];
 for(const [t,expected] of [[0,1],[.15,0],[.26,1],[.5,0],[1,1]]) assert.equal(evaluate(c,{contact:100},t).M001,expected);
 c.rules[0].pattern='pulse';assert.equal(evaluate(c,{contact:100},.3).M001,1);assert.equal(evaluate(c,{contact:100},.5).M001,0);
});
test('position endpoints select opposite columns; regions follow wearer coordinates',()=>{
 const c=defaultConfig();c.master=1;c.rules=[{...defaultRule(),gain:1}];assert.equal(evaluate(c,{base:-180},0).M001,1);assert.equal(evaluate(c,{base:-180},0).M008,0);assert.equal(evaluate(c,{base:180},0).M008,1);
 c.rules[0]={...c.rules[0],source:'contact',min:0,max:100,pattern:'steady',region:'right',face:'both'};
 assert.equal(evaluate(c,{contact:100},0).M001,0);assert.equal(evaluate(c,{contact:100},0).M008,1);assert.equal(evaluate(c,{contact:100},0).M072,1);
});
test('invalid and duplicate imports rejected; valid export round trips',()=>{
 const c=defaultConfig();assert.deepEqual(validateConfig(JSON.parse(JSON.stringify(c))),c);
 for(const edit of [x=>x.motors.push(x.motors[0]),x=>x.motors[1].id=x.motors[0].id,x=>x.motors[1].col=0,x=>x.rules[0].max=x.rules[0].min,x=>x.rules[0].source='constructor',x=>x.rules[0].rate=Infinity,x=>x.master=2]) {const x=structuredClone(c);edit(x);assert.throws(()=>validateConfig(x));}
});
