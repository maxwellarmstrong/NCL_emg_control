import * as THREE from './vendor/three/three.module.js';
import {OrbitControls} from './vendor/three/OrbitControls.js';
import {slotPose,isSleeve} from './vest-layout.mjs';
import {lattice,slotKey} from './haptics-core.mjs';

import {Garment,liningPoint as point,liningNormal} from './vest-garment.mjs';

export class VestView {
 constructor(canvas,onPick) {
  this.label=document.createElement('div');this.label.className='motor-tag';canvas.parentElement.append(this.label);
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#777777');
  this.camera=new THREE.PerspectiveCamera(35,1,.01,20);
  this.renderer=new THREE.WebGLRenderer({canvas,antialias:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;
  this.controls=new OrbitControls(this.camera,canvas);this.controls.target.set(0,.93,0);this.controls.enableDamping=true;this.controls.minDistance=.8;this.controls.maxDistance=3.5;this.controls.maxPolarAngle=Math.PI*.84;
  this.scene.add(new THREE.HemisphereLight(0xe4f4ff,0x424a50,2.2));
  const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.set(-1,3,2);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-1;sun.shadow.camera.right=1;sun.shadow.camera.top=2;sun.shadow.camera.bottom=-1;sun.shadow.normalBias=.01;this.scene.add(sun);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.MeshStandardMaterial({color:0x505050,roughness:1}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;this.scene.add(floor);
  const grid=new THREE.GridHelper(12,80,0x777777,0x636363);grid.position.y=.002;this.scene.add(grid);
  this.body=new THREE.Group();this.body.scale.y=.8;this.body.position.y=.14;this.scene.add(this.body);
  this.garment=new Garment(this.body);this.xray=false;this.showMotors=true;this.sleevesEnabled=true;
  this.slotGroup=new THREE.Group();this.body.add(this.slotGroup);this.slotMeshes=[];this.motorMeshes=new Map();
  this.coinGeo=new THREE.CylinderGeometry(.014,.014,.008,20);this.coinGeo.rotateX(Math.PI/2);
  this.ringGeo=new THREE.TorusGeometry(.019,.0015,6,24);
  const socketGeo=new THREE.CircleGeometry(.018,16);
  for(const slot of lattice()) {
   const mesh=new THREE.Mesh(socketGeo,new THREE.MeshBasicMaterial({color:0x8fa1a9,side:THREE.DoubleSide,transparent:true,opacity:.25,depthTest:false}));
   this.positionMesh(mesh,slot,.008);mesh.renderOrder=4;mesh.userData=slot;this.slotGroup.add(mesh);this.slotMeshes.push(mesh);
  }
  this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();let down=null;
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  canvas.addEventListener('pointerup',e=>{
   if(!this.showMotors||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
   const rect=canvas.getBoundingClientRect();this.pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
   this.ray.setFromCamera(this.pointer,this.camera);
   // Only the near body surface is selectable; the back remains visible in X-ray.
   const hits=this.ray.intersectObjects(this.slotMeshes).filter(h=>h.object.visible&&this.facesCamera(h.object,h.object.userData));
   if(hits.length)onPick({...hits[0].object.userData});
  });
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);this.view('perspective');
 }
 positionMesh(mesh,slot,offset){mesh.position.copy(point((slot.col+.5)/8,(slot.row+.5)/8,slot.face,offset));mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),liningNormal(slot));}
 resize(){const c=this.renderer.domElement;const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 view(name){const p={front:[0,1.35,1.85],back:[0,1.35,-1.85],perspective:[.85,1.55,1.7]}[name];this.camera.position.set(...p);this.controls.target.set(0,.93,0);this.controls.update();}
 setLayout(motors){
  for(const {coin,ring} of this.motorMeshes.values()){this.body.remove(coin,ring);coin.material.dispose();ring.material.dispose();}this.motorMeshes.clear();
  for(const m of motors){
   const coin=new THREE.Mesh(this.coinGeo,new THREE.MeshStandardMaterial({color:0x52656b,metalness:.65,roughness:.3,emissive:0x000000,depthTest:false}));this.positionMesh(coin,m,.008);coin.renderOrder=5;
   const ring=new THREE.Mesh(this.ringGeo,new THREE.MeshBasicMaterial({color:0x6f929e,transparent:true,opacity:.6,depthTest:false}));this.positionMesh(ring,m,.012);ring.renderOrder=6;
   this.body.add(coin,ring);this.motorMeshes.set(m.id,{coin,ring,m});
  }
  const keys=new Set(motors.map(slotKey));for(const s of this.slotMeshes)s.material.opacity=keys.has(slotKey(s.userData))?.06:.35;
 }
 setXray(enabled){this.xray=enabled;this.garment.setXray(enabled);}
 setOverlay(enabled){this.showMotors=enabled;}
 setSleeves(enabled){this.sleevesEnabled=enabled;this.garment.setSleeves(enabled);}
 facesCamera(mesh,slot){const normal=new THREE.Vector3(...slotPose(slot).normal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(this.body.matrixWorld));return normal.dot(this.camera.position.clone().sub(mesh.getWorldPosition(new THREE.Vector3())))>0;}
 siteVisible(mesh,slot){return this.showMotors&&(this.sleevesEnabled||!isSleeve(slot))&&(this.xray||this.facesCamera(mesh,slot));}
 render(levels,selected){
  this.controls.update();this.body.updateMatrixWorld(true);
  for(const slot of this.slotMeshes)slot.visible=this.siteVisible(slot,slot.userData);
  for(const [id,{coin,ring,m}] of this.motorMeshes){coin.visible=ring.visible=this.siteVisible(coin,m);const v=levels[id]||0;const color=new THREE.Color().setHSL(.53-v*.4,.35+v*.6,.22+v*.3);
   coin.material.color.copy(m.enabled?color:new THREE.Color(0x343b40));coin.material.emissive.copy(color).multiplyScalar(v*.9);
   ring.material.color.set(id===selected?0xffffff:v>.01?color:0x68818a);ring.material.opacity=id===selected?1:.35+v*.65;ring.scale.setScalar(id===selected?1.15:1+v*.15);
  }
  this.controls.update();
  const active=this.motorMeshes.get(selected);this.label.hidden=!active||!active.coin.visible;
  if(active){const p=active.coin.getWorldPosition(new THREE.Vector3()).project(this.camera);const c=this.renderer.domElement;this.label.style.left=`${Math.min(c.clientWidth-100,Math.max(8,(p.x+1)*c.clientWidth/2+14))}px`;this.label.style.top=`${Math.max(45,Math.min(c.clientHeight-50,(-p.y+1)*c.clientHeight/2-10))}px`;this.label.textContent=`${selected} · ${Math.round((levels[selected]||0)*100)}%`;}
  this.renderer.render(this.scene,this.camera);
 }
}
