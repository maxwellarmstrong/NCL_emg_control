import init,{App} from './pkg/arm_sim.js';
import {VestView} from './vest-view.mjs';
import {defaultConfig,defaultRule,SOURCES,PATTERNS,REGIONS,makeLayout,newMotor,moveMotor,slotKey,evaluate,evaluateToolPath,validateConfig,clamp} from './haptics-core.mjs';

import {siteRegion,isSleeve} from './vest-layout.mjs';

const $=id=>document.getElementById(id);
const KEY='ncl-haptic-studio-v1';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let config=defaultConfig(),selected='M001',moving=false,running=true,time=0,previewUntil=0,tab='layout';
let levels={},inputs={},previousJoints=null,previousTool=null,skipDerivative=true;
const status=message=>{$('status').textContent=message;};
try {const saved=localStorage.getItem(KEY);if(saved){const raw=JSON.parse(saved);config=validateConfig(raw);if(raw.version===1){localStorage.setItem(KEY+'-before-body-wrap',saved);config.feedbackMode='toolpath';localStorage.setItem(KEY,JSON.stringify(config));status('Upgraded to body-wrap spacing and tool-position feedback. Previous workspace backed up locally; custom rules retained.');}$('save-state').textContent='Saved in this browser';}}catch(e){status(`Could not restore saved workspace: ${e.message}. Defaults loaded.`);}
selected=config.motors[0]?.id??null;
function save(message){
 try{config=validateConfig(config);localStorage.setItem(KEY,JSON.stringify(config));$('save-state').textContent='Saved in this browser';}
 catch(e){$('save-state').textContent='Not saved';status(`Save failed: ${e.message}. Use Export to keep a copy.`);return;}
 if(message)status(message);
}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
let arm,vest;
try{await init();arm=new App($('arm'));vest=new VestView($('vest'),pick);}
catch(e){$('error').hidden=false;$('error').textContent=`Could not open the 3D studio: ${e.message}. WebGL2 and the built WASM package are required.`;throw e;}
try{
 const files=await Promise.all(arm.link_mesh_names().map(async name=>{const r=await fetch(`models/${name}.stl`);if(!r.ok)throw new Error(name);return new Uint8Array(await r.arrayBuffer());}));files.forEach((b,i)=>arm.load_link_mesh(i,b));$('mesh-status').textContent='Waveshare geometry';
}catch{$('mesh-status').textContent='Primitive geometry · meshes unavailable';}
const armCanvas=$('arm');new ResizeObserver(()=>{const dpr=Math.min(devicePixelRatio,2);arm.resize(Math.round(armCanvas.clientWidth*dpr),Math.round(armCanvas.clientHeight*dpr));}).observe(armCanvas);
let dragging=false;armCanvas.onpointerdown=e=>{dragging=true;armCanvas.setPointerCapture(e.pointerId);};armCanvas.onpointerup=armCanvas.onpointercancel=()=>{dragging=false;};armCanvas.onpointermove=e=>{if(dragging)arm.orbit(e.movementX,e.movementY);};armCanvas.addEventListener('wheel',e=>{e.preventDefault();arm.zoom(e.deltaY*(e.deltaMode===1?33:1));},{passive:false});
$('arm-camera').onclick=()=>arm.reset_camera();
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>vest.view(b.dataset.view);
function updateGarmentView(){
 const xray=$('shell').checked,overlay=$('motor-overlay').checked;
 vest.setXray(xray);vest.setOverlay(overlay);
 $('garment-mode').textContent=overlay?(xray?'X-RAY LINING · BOTH SURFACES':'CLOSED GARMENT · MOTOR OVERLAY'):'GARMENT DESIGN VIEW';
 document.querySelector('#vest-card .vest-legend').hidden=!overlay;
 document.querySelector('#vest-card .canvas-hint').textContent=overlay?'Click a motor to inspect · click an empty socket to place':'Drag to inspect · turn on Motor overlay to place motors';
}
$('shell').onchange=$('motor-overlay').onchange=updateGarmentView;
$('sleeves').checked=config.sleeves;vest.setSleeves(config.sleeves);
$('sleeves').onchange=()=>{config.sleeves=$('sleeves').checked;vest.setSleeves(config.sleeves);save('Sleeve sites '+(config.sleeves?'enabled.':'muted and hidden; IDs retained.'));refreshLayout();};
function syncFeedback(){ $('feedback-mode').value=config.feedbackMode;$('mode-note').textContent=config.feedbackMode==='toolpath'?'Tool-position mode is active. These rules are saved but inactive; choose Custom protocol rules to use them.':'Custom rules are active. They may encode joint angles, not the tool path.';}
syncFeedback();$('feedback-mode').onchange=()=>{config.feedbackMode=$('feedback-mode').value;syncFeedback();save();};
$('swap').onclick=()=>$('viewers').classList.toggle('swapped');
$('stack').onclick=()=>{const stack=$('viewers').classList.toggle('stacked');$('stack').setAttribute('aria-pressed',String(stack));$('stack').textContent=stack?'Side by side':'Stack views';};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;for(const t of document.querySelectorAll('[data-tab]')){const on=t===b;t.setAttribute('aria-selected',String(on));$(`${t.dataset.tab}-panel`).hidden=!on;}updateMeters();};
function setRunning(on){running=on;skipDerivative=true;previewUntil=0;$('run').textContent=on?'Ⅱ Pause':'▶ Run';$('run').setAttribute('aria-pressed',String(on));if(!on){levels=evaluate(config,inputs,time,{running:false});vest.render(levels,selected);updateMeters();}status(on?'Simulation running. Outputs are visual commands only.':'Paused. All motor commands are zero.');}
$('run').onclick=()=>setRunning(!running);
document.addEventListener('visibilitychange',()=>{if(document.hidden)setRunning(false);});
$('motion').onchange=()=>{skipDerivative=true;$('motion-tag').textContent=$('motion').selectedOptions[0].textContent.toUpperCase();};
const jointSpec=[['Base',-180,180,0],['Shoulder',-90,90,-15],['Elbow',-20,169,120],['Gripper',-10,90,0]];
$('joints').innerHTML=jointSpec.map(([name,min,max,val],i)=>`<div class="joint"><label for="joint-${i}">${name}<output id="joint-value-${i}">${val}°</output></label><input type="range" id="joint-${i}" min="${min}" max="${max}" value="${val}" step="0.5"></div>`).join('');
for(let i=0;i<4;i++)$(`joint-${i}`).oninput=()=>{$('motion').value='manual';$('motion').onchange();$(`joint-value-${i}`).textContent=`${$(`joint-${i}`).value}°`;};
$('contact').oninput=()=>{$('contact-value').textContent=`${$('contact').value}%`;};
$('master').value=config.master*100;$('master-value').textContent=`${Math.round(config.master*100)}%`;
$('master').oninput=()=>{config.master=Number($('master').value)/100;$('master-value').textContent=`${$('master').value}%`;save();};
function pick(slot){
 const m=config.motors.find(m=>slotKey(m)===slotKey(slot));
 try{
  if(moving&&selected){config.motors=moveMotor(config.motors,selected,slot);moving=false;save(`Moved ${selected}; its identity is unchanged.`);}
  else if(m){selected=m.id;}
  else{const added=newMotor(config.motors,slot);config.motors.push(added);selected=added.id;save(`Placed ${selected} on the ${slot.face}.`);}
  refreshLayout();
 }catch(e){status(e.message);}
}
function refreshLayout(){
 vest.setLayout(config.motors);
 const front=config.motors.filter(m=>m.face==='front').length,back=config.motors.length-front;
 $('motor-count').textContent=`${config.motors.length} motors`;$('population').textContent=`${front} FRONT / ${back} BACK`;$('front-count').value=front;$('back-count').value=back;
 for(const face of ['front','back']){
  const map=$(`${face}-map`);map.replaceChildren();
  for(let row=0;row<8;row++)for(let c=0;c<8;c++){
   const col=face==='front'?7-c:c;const motor=config.motors.find(m=>m.face===face&&m.row===row&&m.col===col);
   const b=document.createElement('button');b.className=`socket ${motor?'':'empty'} ${motor?.id===selected?'selected':''} ${motor&&!motor.enabled?'disabled':''}`;
   b.textContent=motor?motor.id.slice(1):'+';b.title=`${motor?.id??'Empty socket'} · ${face} · ${siteRegion({row,col})} · row ${row+1} · column ${col+1}`;b.setAttribute('aria-label',b.title);if(motor)b.dataset.motor=motor.id;
   b.onclick=()=>pick({face,row,col});map.append(b);
  }
 }
 const m=config.motors.find(m=>m.id===selected);
 if(!m){selected=null;moving=false;}
 $('selected-title').textContent=m?.id??'Select a socket';$('selected-location').textContent=m?`${m.face==='front'?'Front':'Back'} · ${siteRegion(m)} · row ${m.row+1} · column ${m.col+1}`:'Click an empty socket to place a motor.';
 $('motor-enabled').checked=m?.enabled??false;
 for(const id of ['move','remove','test-motor','motor-enabled'])$(id).disabled=!m;
 $('move').textContent=moving?'Cancel move':'Move to socket';$('vest-mode').textContent=moving?`PLACE ${selected}`:'SELECT / PLACE';
 $('placement-help').textContent=moving?'Click an empty destination socket on either surface.':'Use either the 3D vest or the socket maps to edit placement.';
 $('activity-rows').innerHTML=config.motors.map(m=>`<tr><td>${m.id}</td><td>${m.face}</td><td>${m.row+1} / ${m.col+1}</td><td><meter id="meter-${m.id}" min="0" max="1" value="0"></meter><span id="value-${m.id}">0%</span></td><td>${!m.enabled?'Disabled':!config.sleeves&&isSleeve(m)?'Sleeve off':'Enabled'}</td></tr>`).join('');
 updateMeters();
}
function rebuild(front,back){try{config.motors=makeLayout(front,back);selected=config.motors[0]?.id??null;moving=false;save('Fixture rebuilt. Rules are unchanged; export a snapshot to compare designs.');refreshLayout();}catch(e){status(e.message);}}
$('apply-preset').onclick=()=>{const n=Number($('preset').value);rebuild(Math.ceil(n/2),Math.floor(n/2));};
$('apply-counts').onclick=()=>rebuild(Number($('front-count').value),Number($('back-count').value));
$('move').onclick=()=>{moving=!moving;refreshLayout();};
$('remove').onclick=()=>{config.motors=config.motors.filter(m=>m.id!==selected);selected=config.motors[0]?.id??null;moving=false;save('Motor removed.');refreshLayout();};
$('motor-enabled').onchange=()=>{const m=config.motors.find(m=>m.id===selected);if(m)m.enabled=$('motor-enabled').checked;save();refreshLayout();};
$('test-motor').onclick=()=>{if(!running){status('Press Run before previewing a motor. Pause keeps every output at zero.');return;}if(!config.motors.find(m=>m.id===selected)?.enabled||(!config.sleeves&&isSleeve(config.motors.find(m=>m.id===selected)))){status('Enable this motor before previewing it.');return;}previewUntil=time+1;status(`Previewing ${selected} for one second at master intensity.`);};
const options=(items,value)=>Object.entries(items).map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${esc(typeof label==='object'?label.label:label)}</option>`).join('');
function renderRules(){
 $('rules').replaceChildren();
 for(const r of config.rules){
  const card=document.createElement('article');card.className='rule';
  card.innerHTML=`<div class="rule-head"><input type="checkbox" data-key="enabled" aria-label="Enable ${esc(r.name)}" ${r.enabled?'checked':''}><input type="text" data-key="name" aria-label="Rule name" maxlength="120" value="${esc(r.name)}"><button class="delete-rule" aria-label="Delete ${esc(r.name)}">Remove</button></div><div class="rule-fields">
  <label>Input signal<select data-key="source">${options(SOURCES,r.source)}</select></label><label>Input range (${SOURCES[r.source].unit})<span class="range-pair"><input data-key="min" type="number" step="any" aria-label="Input minimum" value="${r.min}"><input data-key="max" type="number" step="any" aria-label="Input maximum" value="${r.max}"></span></label>
  <label>Surface<select data-key="face">${options({front:'Front',back:'Back',both:'Both'},r.face)}</select></label><label>Encoding<select data-key="pattern">${options(PATTERNS,r.pattern)}</select></label>
  <label>Region<select data-key="region">${options(REGIONS,r.region)}</select></label><label>Intensity · 0–1<input data-key="gain" type="number" min="0" max="1" step="0.05" value="${r.gain}"></label><label>Gate · normalized 0–1<input data-key="threshold" type="number" min="0" max="1" step="0.05" value="${r.threshold}"></label><label>Envelope rate · Hz<input data-key="rate" type="number" min="0.1" max="5" step="0.1" value="${r.rate}"></label></div>`;
  card.querySelector('.delete-rule').onclick=()=>{config.rules=config.rules.filter(x=>x.id!==r.id);save();renderRules();};
  for(const field of card.querySelectorAll('[data-key]'))field.onchange=()=>{
   const copy=structuredClone(config),rule=copy.rules.find(x=>x.id===r.id),key=field.dataset.key;
   rule[key]=field.type==='checkbox'?field.checked:field.type==='number'?Number(field.value):field.value;
   if(key==='source'){rule.min=SOURCES[rule.source].min;rule.max=SOURCES[rule.source].max;}
   try{config=validateConfig(copy);save('Protocol updated.');renderRules();}catch(e){status(e.message);renderRules();}
  };
  $('rules').append(card);
 }
 $('add-rule').disabled=config.rules.length>=24;
}
$('add-rule').onclick=()=>{config.rules.push({...defaultRule(`rule-${crypto.randomUUID()}`),name:'New mapping'});save();renderRules();};
$('export').onclick=()=>{download('ncl-haptic-protocol.json',validateConfig(config));status('Exported layout and protocol JSON. Keep this file to share or back up the design.');};
$('export-frame').onclick=()=>download('ncl-haptic-frame.json',{schema:'ncl-haptic-frame',version:1,source:'simulation',timeSeconds:time,running,inputs,commands:config.motors.map(m=>({id:m.id,face:m.face,row:m.row,col:m.col,intensity:levels[m.id]??0}))});
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 try{const file=$('file').files[0];if(!file)return;if(file.size>250000)throw new Error('File is too large (maximum 250 KB).');const raw=JSON.parse(await file.text()),next=validateConfig(raw);setRunning(false);config=next;selected=config.motors[0]?.id??null;moving=false;$('master').value=config.master*100;$('master-value').textContent=`${Math.round(config.master*100)}%`;$('sleeves').checked=config.sleeves;vest.setSleeves(config.sleeves);syncFeedback();save(raw.version===1?'Imported older protocol onto body-wrap geometry; custom rules retained. Review placements before Run.':'Imported protocol. Paused for review; press Run when ready.');refreshLayout();renderRules();}
 catch(e){status(`Import rejected: ${e.message}. Your existing layout is unchanged.`);}finally{$('file').value='';}
};
function updateMeters(){
 const values=Object.values(levels);$('active-count').textContent=values.filter(v=>v>.01).length;$('peak').textContent=`${Math.round(Math.max(0,...values)*100)}% peak`;$('selected-intensity').textContent=Math.round((levels[selected]??0)*100);
 if(tab==='layout')for(const b of document.querySelectorAll('.socket[data-motor]')){const v=levels[b.dataset.motor]??0;b.style.backgroundColor=`hsl(${190-v*145} ${35+v*50}% ${18+v*28}%)`;}
 if(tab==='activity'){
  for(const m of config.motors){const v=levels[m.id]??0;$(`meter-${m.id}`).value=v;$(`value-${m.id}`).textContent=`${Math.round(v*100)}%`;}
  $('signal-readouts').innerHTML=`<span>Time ${time.toFixed(1)} s</span><span>Base ${(inputs.base??0).toFixed(1)}°</span><span>Speed ${(inputs.baseSpeed??0).toFixed(1)}°/s</span><span>Contact ${(inputs.contact??0).toFixed(0)}%</span>`;
 }
}
refreshLayout();renderRules();
let last=performance.now(),lastUi=0;
function frame(now){
 const dt=Math.min((now-last)/1000,.05);last=now;if(running)time+=dt;
 const mode=$('motion').value;let joints=Array.from({length:4},(_,i)=>Number($(`joint-${i}`).value));
 if(running&&mode!=='manual'){
  const t=time;
  joints=mode==='orbit'?[165*Math.sin(t*.23),-15+25*Math.sin(t*.4),105+30*Math.cos(t*.4),20]:mode==='sweep'?[75*Math.sin(t*.4),-15,120,20]:mode==='reach'?[20*Math.sin(t*.25),-15+25*Math.sin(t*.4),105+30*Math.cos(t*.4),20]:[35*Math.sin(t*.25),-15+15*Math.sin(t*.5),110+20*Math.cos(t*.5),40+40*Math.sin(t*.7)];
  for(let i=0;i<4;i++)$(`joint-${i}`).value=joints[i];
 }
 arm.track_joints(new Float32Array(joints));arm.frame(running?dt:0);
 joints=Array.from(arm.joint_angles());const [x,y,z]=arm.end_effector();const tool=[x,-z,y];
 const differentiate=running&&!skipDerivative&&dt>0&&previousJoints&&previousTool;
 const speed=i=>differentiate?Math.abs(joints[i]-previousJoints[i])/dt:0;
 inputs={base:joints[0],shoulder:joints[1],elbow:joints[2],gripper:joints[3],baseSpeed:speed(0),shoulderSpeed:speed(1),elbowSpeed:speed(2),toolX:tool[0],toolY:tool[1],toolHeight:tool[2],toolSpeed:differentiate?Math.hypot(...tool.map((v,i)=>v-previousTool[i]))/dt:0,contact:Number($('contact').value)};
 previousJoints=joints;previousTool=tool;skipDerivative=false;
 levels=config.feedbackMode==='toolpath'?evaluateToolPath(config,inputs,{running}):evaluate(config,inputs,time,{running});
 if(running&&previewUntil>time&&selected&&(config.sleeves||!isSleeve(config.motors.find(m=>m.id===selected)))&&config.motors.find(m=>m.id===selected)?.enabled)levels[selected]=config.master;
 vest.render(levels,selected);
 if(now-lastUi>100){
  lastUi=now;const leader=Object.entries(levels).sort((a,b)=>b[1]-a[1])[0];if(!moving)$('vest-mode').textContent=running?(config.feedbackMode==='toolpath'?'TOOL → ':'RULES → ')+(leader?.[1]>.01?leader[0]+' · '+config.motors.find(m=>m.id===leader[0]).face.toUpperCase():'OFF'):'PAUSED · OUTPUTS OFF';$('feedback-readout').textContent=config.feedbackMode==='toolpath'?`Tool ${Math.round(Math.atan2(inputs.toolY,inputs.toolX)*180/Math.PI)}° · ${Math.round(inputs.toolHeight*1000)} mm ↑ → ${leader?.[1]>.01?leader[0]+' '+config.motors.find(m=>m.id===leader[0]).face:'off'}`:'Joint / contact rules · see Protocol';for(let i=0;i<4;i++)$(`joint-value-${i}`).textContent=`${joints[i].toFixed(1)}°`;
  $('tool-position').textContent=`X ${(tool[0]*1000).toFixed(0)} · Y ${(tool[1]*1000).toFixed(0)} · Z ${(tool[2]*1000).toFixed(0)} mm`;
  $('tool-speed').textContent=`${(inputs.toolSpeed*1000).toFixed(0)} mm/s · simulated TCP`;updateMeters();
 }
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const researchLink = document.getElementById("research-link");
if (researchLink && !location.pathname.startsWith("/arm/")) researchLink.href = `http://${location.hostname}:8081/`;
