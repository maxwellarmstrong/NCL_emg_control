/** Portable simulation-only haptic mapping engine. No DOM, drivers or sensors. */
import {slotPose,isSleeve,siteRegion,wrapAngle} from './vest-layout.mjs';
export const VERSION = 2;
export const SOURCES = {
  base: {label:'Base position', unit:'°', min:-180, max:180},
  shoulder: {label:'Shoulder position', unit:'°', min:-90, max:90},
  elbow: {label:'Elbow position', unit:'°', min:-20, max:169},
  gripper: {label:'Gripper opening', unit:'°', min:-10, max:90},
  baseSpeed: {label:'Base speed', unit:'°/s', min:0, max:60},
  shoulderSpeed: {label:'Shoulder speed', unit:'°/s', min:0, max:45},
  elbowSpeed: {label:'Elbow speed', unit:'°/s', min:0, max:60},
  toolHeight: {label:'Tool height', unit:'m', min:0, max:0.5},
  toolSpeed: {label:'Tool speed', unit:'m/s', min:0, max:0.5},
  contact: {label:'Synthetic contact', unit:'%', min:0, max:100},
};
export const PATTERNS = {steady:'Steady amplitude', horizontal:'Horizontal location', vertical:'Vertical location', pulse:'Pulse train', double:'Double tap', sweep:'Traveling wave'};
export const REGIONS = {all:'Whole surface', upper:'Upper half', lower:'Lower half', left:'Wearer’s left', right:'Wearer’s right',shoulders:'Shoulders',sleeves:'Sleeves',sides:'Side torso',torso:'Main torso'};
export const clamp = (v,lo=0,hi=1) => Math.min(hi,Math.max(lo,v));
export const slotKey = m => `${m.face}:${m.row}:${m.col}`;
export function lattice() { return ['front','back'].flatMap(face=>Array.from({length:64},(_,i)=>({face,row:Math.floor(i/8),col:i%8}))); }
// Spread smaller counts over the full fixture instead of filling the first rows.
export function makeLayout(front=64,back=64) {
  for(const n of [front,back]) if(!Number.isInteger(n)||n<0||n>64) throw new Error('Each surface supports 0–64 motors.');
  let id=1;
  return [front,back].flatMap((count,f)=>Array.from({length:count},(_,i)=>{
    const index=count===1?27:Math.round(i*63/(count-1));
    return {id:`M${String(id++).padStart(3,'0')}`,face:f?'back':'front',row:Math.floor(index/8),col:index%8,enabled:true};
  }));
}
export function newMotor(motors,slot) {
  if(motors.some(m=>slotKey(m)===slotKey(slot))) throw new Error('That socket is occupied.');
  const used=new Set(motors.map(m=>m.id));
  let n=1; while(used.has(`M${String(n).padStart(3,'0')}`)) n++;
  return {id:`M${String(n).padStart(3,'0')}`,face:slot.face,row:slot.row,col:slot.col,enabled:true};
}
export function moveMotor(motors,id,slot) {
  if(motors.some(m=>m.id!==id&&slotKey(m)===slotKey(slot))) throw new Error('That socket is occupied. Choose an empty socket.');
  return motors.map(m=>m.id===id?{...m,...slot,id}:m);
}
export function defaultRule(id='rule-1') {
  return {id,name:'Base → front location',enabled:true,source:'base',min:-180,max:180,threshold:0,gain:0.8,face:'front',region:'all',pattern:'horizontal',rate:1};
}
export function defaultConfig() {
  return {schema:'ncl-haptics',version:VERSION,layoutModel:'body-wrap-v2',feedbackMode:'toolpath',sleeves:true,name:'RoArm · spatial feedback study',master:0.8,motors:makeLayout(),rules:[
    defaultRule(),
    {...defaultRule('rule-2'),name:'Shoulder → back height',source:'shoulder',min:-90,max:90,face:'back',pattern:'vertical',gain:0.6},
    {...defaultRule('rule-3'),name:'Contact → front double tap',source:'contact',min:0,max:100,threshold:0.02,region:'upper',pattern:'double',rate:1,gain:1},
  ]};
}
export function matches(m,r) {
  return (r.face==='both'||r.face===m.face) && (r.region==='all'||(r.region==='upper'&&m.row<4)||(r.region==='lower'&&m.row>=4)||(r.region==='left'&&m.col<4)||(r.region==='right'&&m.col>=4)||(r.region==='shoulders'&&m.row===0)||(r.region==='sleeves'&&isSleeve(m))||(r.region==='sides'&&siteRegion(m)==='side torso')||(r.region==='torso'&&m.row>=3));
}
/** t is elapsed active seconds, speeds are absolute magnitudes, contact is 0..100.
 * Spatial patterns encode normalized input in location at fixed rule gain;
 * temporal/steady patterns encode it in amplitude. Overlaps use max, not sum. */
export function evaluate(config,inputs,t,{running=true}={}) {
  const output=Object.fromEntries(config.motors.map(m=>[m.id,0]));
  if(!running||!Number.isFinite(t)) return output;
  for(const r of config.rules) {
    if(!r.enabled||!Number.isFinite(inputs[r.source])) continue;
    const value=clamp((inputs[r.source]-r.min)/(r.max-r.min));
    if(value<r.threshold) continue;
    const phase=((t*r.rate)%1+1)%1;
    for(const m of config.motors) {
      if(!m.enabled||(!config.sleeves&&isSleeve(m))||!matches(m,r)) continue;
      let level=value;
      if(r.pattern==='horizontal') level=Math.max(0,1-Math.abs(m.col/7-value)*4);
      if(r.pattern==='vertical') level=Math.max(0,1-Math.abs((1-m.row/7)-value)*4);
      if(r.pattern==='pulse') level*=phase<0.4?1:0;
      if(r.pattern==='double') level*=(phase<0.12||(phase>=0.24&&phase<0.36))?1:0;
      if(r.pattern==='sweep') level*=Math.max(0,1-Math.abs(m.row/7-phase)*4);
      output[m.id]=Math.max(output[m.id],clamp(level*r.gain*config.master));
    }
  }
  return output;
}
/** Strict, transactional import; return only the documented schema fields. */
export function validateConfig(raw) {
  const bad=msg=>{throw new Error(msg);};
  if(!raw||raw.schema!=='ncl-haptics'||![1,VERSION].includes(raw.version)) bad('Expected an NCL haptics version 1 or 2 file.');
  if(raw.version===2&&(raw.layoutModel!=='body-wrap-v2'||!['toolpath','rules'].includes(raw.feedbackMode)||typeof raw.sleeves!=='boolean')) bad('Invalid layout model or feedback mode.');
  const bounded=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
  if(typeof raw.name!=='string'||raw.name.length>120||!bounded(raw.master,0,1)) bad('Invalid project name or master intensity.');
  if(!Array.isArray(raw.motors)||raw.motors.length>128||!Array.isArray(raw.rules)||raw.rules.length>24) bad('Maximum: 128 motors and 24 rules.');
  const ids=new Set(),slots=new Set();
  const motors=raw.motors.map(m=>{
    if(!m||!/^M\d{3}$/.test(m.id)||ids.has(m.id)||!['front','back'].includes(m.face)||!Number.isInteger(m.row)||!Number.isInteger(m.col)||!bounded(m.row,0,7)||!bounded(m.col,0,7)||typeof m.enabled!=='boolean'||slots.has(slotKey(m))) bad('Invalid or duplicate motor ID / lattice socket.');
    ids.add(m.id);slots.add(slotKey(m));
    return {id:m.id,face:m.face,row:m.row,col:m.col,enabled:m.enabled};
  });
  const rids=new Set();
  const rules=raw.rules.map(r=>{
    if(!r||typeof r.id!=='string'||r.id.length>80||rids.has(r.id)||typeof r.name!=='string'||r.name.length>120||typeof r.enabled!=='boolean'||!Object.hasOwn(SOURCES,r.source)||!Object.hasOwn(PATTERNS,r.pattern)||!Object.hasOwn(REGIONS,r.region)||!['front','back','both'].includes(r.face)||!bounded(r.min,-10000,10000)||!bounded(r.max,-10000,10000)||r.max<=r.min||!bounded(r.threshold,0,1)||!bounded(r.gain,0,1)||!bounded(r.rate,0.1,5)) bad('Invalid rule. Check source, range, intensity and envelope rate (0.1–5 Hz).');
    rids.add(r.id);
    return Object.fromEntries(['id','name','enabled','source','min','max','threshold','gain','face','region','pattern','rate'].map(k=>[k,r[k]]));
  });
  return {schema:'ncl-haptics',version:VERSION,layoutModel:'body-wrap-v2',feedbackMode:raw.version===1?'rules':raw.feedbackMode,sleeves:raw.version===1?true:raw.sleeves,name:raw.name,master:raw.master,motors,rules};
}

/** Tool position encoding uses current FK in robot-base metres, never an animation timer.
 * Azimuth goes around the body; 5–45 cm height maps hem to shoulders.
 * Contact and speed are not encoded in this mode: custom rules remain separate. */
export function evaluateToolPath(config,inputs,{running=true}={}){
 const out=Object.fromEntries(config.motors.map(m=>[m.id,0]));
 if(!running||![inputs.toolX,inputs.toolY,inputs.toolHeight].every(Number.isFinite)||Math.hypot(inputs.toolX,inputs.toolY)<.001)return out;
 const bearing=Math.atan2(inputs.toolY,inputs.toolX),height=.52+clamp((inputs.toolHeight-.05)/.4)*.86;
 for(const m of config.motors){if(!m.enabled||(!config.sleeves&&isSleeve(m)))continue;const p=slotPose(m);
 const dAngle=wrapAngle(p.bearing-bearing)/.48,dHeight=(p.position[1]-height)/.115;
 const value=Math.exp(-.5*(dAngle*dAngle+dHeight*dHeight))*config.master;
 out[m.id]=value<.01?0:clamp(value);
 }
 return out;
}
