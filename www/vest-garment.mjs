import * as THREE from './vendor/three/three.module.js';

import {torsoProfile,slotPose,sleevePoint} from './vest-layout.mjs';
export {torsoProfile} from './vest-layout.mjs';
function surface(theta,y,offset=0){const [w,d]=torsoProfile(y);return new THREE.Vector3((w+offset)*Math.sin(theta),y,(d+offset)*Math.cos(theta));}
export function liningPoint(u,v,face,offset=0){const pose=slotPose({face,row:Math.min(7,Math.floor(v*8)),col:Math.min(7,Math.floor(u*8))});return new THREE.Vector3(...pose.position).addScaledVector(new THREE.Vector3(...pose.normal),offset);}
export function liningNormal(slot){return new THREE.Vector3(...slotPose(slot).normal);}
function patch(fn,nu=48,nv=20){
 const p=[],uv=[],idx=[];
 for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){p.push(...fn(i/nu,j/nv));uv.push(i/nu,j/nv);}
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i;idx.push(a,a+1,a+nu+1,a+1,a+nu+2,a+nu+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
export class Garment {
 constructor(scene){
  this.group=new THREE.Group();this.details=new THREE.Group();this.sleeves=new THREE.Group();this.fixture=new THREE.Group();
  scene.add(this.group,this.details,this.sleeves,this.fixture);this.materials=[];
  const texCanvas=document.createElement('canvas');texCanvas.width=texCanvas.height=64;
  const ctx=texCanvas.getContext('2d');ctx.fillStyle='#a6a6a6';ctx.fillRect(0,0,64,64);
  for(let i=0;i<64;i+=4){ctx.fillStyle='#929292';ctx.fillRect(i,0,1,64);ctx.fillStyle='#b4b4b4';ctx.fillRect(0,i,64,1);}
  const weave=new THREE.CanvasTexture(texCanvas);weave.wrapS=weave.wrapT=THREE.RepeatWrapping;weave.repeat.set(10,14);weave.colorSpace=THREE.SRGBColorSpace;
  const cloth=this.material(0x485159,weave),trim=this.material(0x283139,weave),panel=this.material(0x536069,weave);
  const add=(geometry,material=cloth,group=this.group)=>{const m=new THREE.Mesh(geometry,material);m.castShadow=true;m.receiveShadow=true;group.add(m);return m;};
  const seam=(points,group=this.details,color=0x657079,radius=.0013)=>{
   const curve=new THREE.CatmullRomCurve3(points);const m=new THREE.Mesh(new THREE.TubeGeometry(curve,Math.max(24,points.length*2),radius,5,false),trim.clone());m.material.color.set(color);this.materials.push(m.material);group.add(m);return m;
  };
  const around=(y,offset=.002)=>Array.from({length:97},(_,i)=>surface(i/96*Math.PI*2,y,offset));
  // Full circumference below the armpits: no open side panels.
  add(patch((u,v)=>surface(u*2*Math.PI,.46+v*.645),96,32));
  const a=Math.PI/2-.65;
  // Chest and upper back connect the lower torso to the shoulder cap.
  for(const center of [0,Math.PI])add(patch((u,v)=>surface(center-a+2*a*u,1.105+.265*v),40,20));
  // Exact elliptical armhole boundaries; top and bottom side pieces meet chest/back.
  for(const side of [-1,1]){
   const center=side*Math.PI/2;
   for(const upper of [false,true])add(patch((u,v)=>{
    const q=2*u-1,edge=1.235+(upper?1:-1)*.13*Math.sqrt(Math.max(0,1-q*q));
    return surface(center+q*.65,upper?THREE.MathUtils.lerp(edge,1.37,v):THREE.MathUtils.lerp(1.105,edge,v));
   },48,10));
   const hole=Array.from({length:97},(_,i)=>{const t=i/96*Math.PI*2;return surface(center+.65*Math.sin(t),1.235+.13*Math.cos(t),.002);});
   seam(hole);
   // Optional short sleeves join the same hole edge and taper to an open cuff.
   const sleeveFn=(u,v)=>new THREE.Vector3(...sleevePoint(side,u*Math.PI*2,v));
   add(patch(sleeveFn,64,12),cloth,this.sleeves);
   seam(Array.from({length:97},(_,i)=>sleeveFn(i/96,1)),this.sleeves,0x657079,.0025);
   seam(Array.from({length:97},(_,i)=>sleeveFn(i/96,.94)),this.sleeves,0x4b555c,.001);
  }
  // Shoulder cap closes the torso around a true neck opening.
  add(patch((u,v)=>{
   const t=u*Math.PI*2,outer=surface(t,1.37);
   return outer.lerp(new THREE.Vector3(.09*Math.sin(t),1.405,.082*Math.cos(t)),v);
  },96,16));
  // Raised padded collar: outer wall, inner wall and closed rim, open for the neck.
  for(const inner of [false,true])add(patch((u,v)=>{
   const t=u*Math.PI*2,r=inner?-.008:0;return new THREE.Vector3((.09+r+v*.004)*Math.sin(t),1.405+v*.095,(.082+r+v*.004)*Math.cos(t));
  },64,6),trim);
  add(patch((u,v)=>{const t=u*2*Math.PI;return new THREE.Vector3((.086+.008*v)*Math.sin(t),1.5,(.078+.008*v)*Math.cos(t));},64,2),trim);
  seam(around(.465));seam(around(.482),this.details,0x455057,.001);seam(around(1.105),this.details,0x39444b,.001);
  // Closed center-front zipper placket, shaped over the chest rather than a gap.
  add(patch((u,v)=>{const y=.47+v*.9,[,d]=torsoProfile(y);return new THREE.Vector3((u-.5)*.035,y,d+.003);},4,48),trim,this.details);
  seam(Array.from({length:40},(_,i)=>{const y=.49+i/39*.865;return new THREE.Vector3(0,y,torsoProfile(y)[1]+.007);}),this.details,0x747f84,.0014);
  // Tailoring seams and flush utility panels evoke the reference without loose flaps.
  for(const side of [-1,1]){
   seam(Array.from({length:36},(_,i)=>surface(side*.75,.49+i/35*.83,.003)),this.details,0x53616a);
   for(const face of [0,Math.PI]){
    const fn=(u,v)=>surface(face+side*(.18+u*.55),.55+v*.24,.004);
    add(patch(fn,16,16),panel,this.details);
    seam([...Array.from({length:17},(_,i)=>fn(i/16,0)),...Array.from({length:17},(_,i)=>fn(1,i/16)),...Array.from({length:17},(_,i)=>fn(1-i/16,1)),...Array.from({length:17},(_,i)=>fn(0,1-i/16))],this.details,0x657078,.001);
   }
  }
  // Curved row guides follow the actual sites; no straight rectangular cage.
  for(const face of ['front','back'])for(let row=0;row<8;row++){
   const cols=row===1||row===2?[1,2,3,4,5,6]:[0,1,2,3,4,5,6,7];
   seam(cols.map(col=>liningPoint((col+.5)/8,(row+.5)/8,face,.005)),this.fixture,0x83969f,.0009);
  }
  this.setXray(false);
 }
 material(color,map){const m=new THREE.MeshStandardMaterial({color,map,roughness:.92,metalness:0,side:THREE.DoubleSide});this.materials.push(m);return m;}
 setXray(on){for(const m of this.materials){m.transparent=on;m.opacity=on?.18:1;m.depthWrite=!on;m.needsUpdate=true;}this.fixture.visible=on;this.details.visible=!on;}
 setSleeves(on){this.sleeves.visible=on;}
}
