/** Shared garment coordinates: rendering and mapping use the same surface sites. */
const PROFILE=[[.46,.225,.125],[.62,.22,.13],[.82,.205,.135],[1.02,.24,.153],[1.16,.265,.16],[1.28,.265,.145],[1.37,.25,.115]];
export function torsoProfile(y){for(let i=1;i<PROFILE.length;i++)if(y<=PROFILE[i][0]){const a=PROFILE[i-1],b=PROFILE[i],t=Math.min(1,Math.max(0,(y-a[0])/(b[0]-a[0]))),s=t*t*(3-2*t);return [a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s];}return PROFILE.at(-1).slice(1);}
export const surfacePoint=(theta,y)=>{const [w,d]=torsoProfile(y);return [w*Math.sin(theta),y,d*Math.cos(theta)];};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function sleevePoint(side,t,v){const start=surfacePoint(side*Math.PI/2+.65*Math.sin(t),1.235+.13*Math.cos(t));return mix(start,[side*(.365+.072*Math.cos(t)),1.075+.067*Math.cos(t),-side*.105*Math.sin(t)],v);}
const length=(a,b)=>Math.hypot(a[0]-b[0],.8*(a[1]-b[1]),a[2]-b[2]);
/** Arc-length sampling includes the viewer's Y scale. Midpoint samples leave a half gap at seams. */
export function arcSamples(fn,count){const points=Array.from({length:513},(_,i)=>fn(i/512));const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+length(points[i],points[i-1]));return Array.from({length:count},(_,j)=>{const target=(j+.5)/count*cumulative.at(-1);let i=1;while(cumulative[i]<target)i++;return mix(points[i-1],points[i],(target-cumulative[i-1])/(cumulative[i]-cumulative[i-1]));});}
export const isSleeve=m=>(m.row===1||m.row===2)&&(m.col===0||m.col===7);
export const siteRegion=m=>isSleeve(m)?'sleeves':m.row===0?'shoulders':m.row<=2?'upper chest/back':m.col===0||m.col===7?'side torso':'torso';
const cache=new Map();
for(const face of ['front','back'])for(let row=0;row<8;row++){
 const theta=u=>face==='front'?Math.PI/2-u*Math.PI:Math.PI/2+u*Math.PI;
 let points;
 if(row===0)points=arcSamples(u=>{const t=theta(u);return mix(surfacePoint(t,1.37),[.09*Math.sin(t),1.405,.082*Math.cos(t)],.36);},8);
 else if(row<=2){
  const y=row===1?1.29:1.16,span=row===1?.9:1.04;
  points=arcSamples(u=>surfacePoint(face==='front'?span*(1-2*u):Math.PI-span*(1-2*u),y),6);
  const front=face==='front';
  points.unshift(sleevePoint(1,front?-Math.PI/2:Math.PI/2,row===1?.25:.8));
  points.push(sleevePoint(-1,front?Math.PI/2:-Math.PI/2,row===1?.25:.8));
 }else{const y=1.035-(row-3)*.128;points=arcSamples(u=>surfacePoint(theta(u),y),8);}
 points.forEach((position,col)=>{
  let normal;if(row===0)normal=[position[0]*2,1,position[2]*2];
  else if(isSleeve({row,col})){normal=[col===0?.45:-.45,.25,face==='front'?1:-1];}
  else{const [w,d]=torsoProfile(position[1]);normal=[position[0]/w**2,0,position[2]/d**2];}
  const n=Math.hypot(...normal);normal=normal.map(v=>v/n);
  cache.set(`${face}:${row}:${col}`,{position,normal,bearing:Math.atan2(position[0],position[2]),region:siteRegion({row,col})});
 });
}
export function slotPose(m){return cache.get(`${m.face}:${m.row}:${m.col}`);}
export function wrapAngle(a){return Math.atan2(Math.sin(a),Math.cos(a));}
