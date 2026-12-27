/* Journey of Dhikr — independent exploration game.
   Game discoveries are stored only in localStorage under JOURNEY_STORE.
   This module never reads or writes the real Tasbeeh/Firebase counters. */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const $ = (id) => document.getElementById(id);
const JOURNEY_STORE = "mhs_journey_of_dhikr_v1";
const DHIKR = {
  alham: {
    ar: "الْحَمْدُ لِلَّهِ", en: "Alhamdulillah",
    meaning: "All praise is due to Allah.",
    transliteration: "Al-ḥamdu lillāh",
    extra: "A phrase of praise and gratitude to Allah.",
    audio: "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ar-%D8%A7%D9%84%D8%AD%D9%85%D8%AF_%D9%84%D9%84%D9%87.ogg"
  },
  akbar: {
    ar: "اللَّهُ أَكْبَرُ", en: "Allahu Akbar",
    meaning: "Allah is the Greatest.",
    transliteration: "Allāhu akbar",
    extra: "A declaration that Allah is greater than everything.",
    audio: "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ar-eg-%D8%A7%D9%84%D9%84%D9%87_%D8%A3%D9%83%D8%A8%D8%B1.oga"
  },
  istighfar: {
    ar: "أَسْتَغْفِرُ اللَّهَ", en: "Astaghfirullah",
    meaning: "I seek forgiveness from Allah.",
    transliteration: "Astaghfirullāh",
    extra: "A short expression of seeking Allah's forgiveness.",
    audio: "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ar-%D8%A3%D8%B3%D8%AA%D8%BA%D9%81%D8%B1_%D8%A7%D9%84%D9%84%D9%87.ogg"
  }
};
const discoveries = [
  {id:"d1",x:-3.8,z:-5,key:"alham"},
  {id:"d2",x:3.8,z:-13,key:"akbar"},
  {id:"d3",x:-4.2,z:-22,key:"istighfar"},
  {id:"d4",x:4.1,z:-31,key:"alham"},
  {id:"d5",x:-3.7,z:-40,key:"akbar"},
  {id:"d6",x:3.8,z:-50,key:"istighfar"},
  {id:"d7",x:-4.1,z:-61,key:"alham"},
  {id:"d8",x:3.7,z:-72,key:"akbar"}
];
const boards = [
  {id:"b1",x:6.2,z:-18,title:"A moment of gratitude",meaning:"Pause and think of one blessing you are grateful for today.",extra:"Wisdom pause · Take your time and continue exploring."},
  {id:"b2",x:-6.2,z:-47,title:"A gentle reminder",meaning:"Keep remembrance sincere, calm, and part of your everyday life.",extra:"Wisdom pause · This is a reflection prompt, not a religious ruling."}
];
let renderer, scene, camera, clock, raf=0, player, playerGroup;
let running=false, muted=false, selectedDhikr="alham", audioPlayer=null;
let saved={found:[]};
try { saved=JSON.parse(localStorage.getItem(JOURNEY_STORE)||'{"found":[]}'); } catch {}
if(!Array.isArray(saved.found)) saved.found=[];
let keys={forward:false,back:false,left:false,right:false};
let nearby=null, activeInfo=null, lastPrompt="", audioStatusTimer=null;
const worldObjects=[];

function persist(){
  try{localStorage.setItem(JOURNEY_STORE,JSON.stringify({found:[...new Set(saved.found)]}));}catch{}
  $("journeySavedCount").textContent=`${saved.found.length} of ${discoveries.length} Dhikr discoveries`;
  $("gameCount").textContent=`${saved.found.length} / ${discoveries.length}`;
}
function showScreen(which){
  const active=which!=="home";
  $("appView").classList.toggle("game-active",active);
  $("gameView").hidden=!active;
  $("gameMenu").hidden=which!=="menu";
  $("gameStage").hidden=which!=="stage";
  if(which==="home") window.scrollTo({top:0,behavior:"smooth"});
}
function status(message,error=false){
  const el=$("gameAudioStatus");
  if(el){el.textContent=message;el.classList.toggle("audio-error",error);}
}
function prepareAudio(){
  if(audioPlayer){audioPlayer.pause();audioPlayer.removeAttribute("src");audioPlayer.load();}
  const d=DHIKR[selectedDhikr];
  audioPlayer=new Audio();
  audioPlayer.preload="none";
  audioPlayer.volume=1;
  audioPlayer.addEventListener("error",()=>status("Could not load this recording. Check your internet connection and try again.",true),{once:true});
  audioPlayer.src=d.audio;
  status("Ready. Press Play Dhikr to listen; recitation never starts automatically.");
}
async function playAudio(){
  if(muted){status("Dhikr audio is muted.");return;}
  if(!audioPlayer) prepareAudio();
  try{
    audioPlayer.pause(); audioPlayer.currentTime=0;
    await audioPlayer.play();
    status("Playing recorded Dhikr.");
  }catch(e){
    console.warn("Dhikr playback failed",e);
    status("Playback failed. Check internet and device media volume, then tap Play Dhikr again.",true);
  }
}
function setSelectedDhikr(value){
  selectedDhikr=DHIKR[value]?value:"alham";
  $("gameDhikr").value=selectedDhikr;
  prepareAudio();
}
function showInfo(type,data){
  activeInfo={type,data};
  $("journeyInfoType").textContent=type==="dhikr"?"DHIKR DISCOVERY":"WISDOM BOARD";
  $("journeyInfoArabic").hidden=type!=="dhikr";
  $("journeyInfoArabic").textContent=type==="dhikr"?data.ar:"";
  $("journeyInfoTitle").textContent=data.en||data.title;
  $("journeyInfoMeaning").textContent=data.meaning;
  $("journeyInfoExtra").textContent=type==="dhikr"?`${data.transliteration} · ${data.extra}`:data.extra;
  $("journeyInfoPlay").hidden=type!=="dhikr";
  $("journeyInfo").hidden=false;
}
function closeInfo(){ $("journeyInfo").hidden=true; activeInfo=null; }

function mat(color,rough=.85,metal=0){return new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});}
function addMesh(geo,material,x,y,z,parent=scene){
  const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
function makeTree(x,z,scale=1){
  const g=new THREE.Group();
  const trunk=addMesh(new THREE.CylinderGeometry(.18*scale,.28*scale,2.2*scale,8),mat(0x765238),0,1.1*scale,0,g);
  const leaves=mat(0x286747);
  addMesh(new THREE.SphereGeometry(1.05*scale,12,10),leaves,0,2.45*scale,0,g);
  addMesh(new THREE.SphereGeometry(.72*scale,12,10),mat(0x367b4e),-.55*scale,2.05*scale,.12*scale,g);
  addMesh(new THREE.SphereGeometry(.75*scale,12,10),mat(0x205b3e),.5*scale,2.1*scale,-.1*scale,g);
  g.position.set(x,0,z);scene.add(g);worldObjects.push(g);
}
function makeLantern(x,z){
  const g=new THREE.Group(),gold=mat(0xc69b4e,.35,.55);
  addMesh(new THREE.CylinderGeometry(.13,.17,.36,8),gold,0,1.15,0,g);
  addMesh(new THREE.ConeGeometry(.19,.18,8),gold,0,1.42,0,g);
  const glow=addMesh(new THREE.SphereGeometry(.11,8,8),new THREE.MeshBasicMaterial({color:0xffd98a}),0,1.15,0,g);
  g.position.set(x,0,z);scene.add(g);worldObjects.push(g);
  const light=new THREE.PointLight(0xffc879,.55,5);light.position.set(x,1.2,z);scene.add(light);worldObjects.push(light);
}
function makeArch(x,z){
  const group=new THREE.Group(),stone=mat(0xd3c5a5),accent=mat(0x2b7563);
  addMesh(new THREE.BoxGeometry(.42,3.2,.55),stone,-1.5,1.6,0,group);
  addMesh(new THREE.BoxGeometry(.42,3.2,.55),stone,1.5,1.6,0,group);
  const arch=addMesh(new THREE.TorusGeometry(1.5,.21,10,24,Math.PI),accent,0,3.05,0,group);
  arch.rotation.z=Math.PI;
  addMesh(new THREE.BoxGeometry(3.45,.3,.7),stone,0,3.0,0,group);
  group.position.set(x,0,z);scene.add(group);worldObjects.push(group);
}
function createTraveler(){
  const g=new THREE.Group();
  const robe=mat(0x315b49),robeLight=mat(0x47765d),skin=mat(0x9c7055),cloth=mat(0xe6ddc4),belt=mat(0x9b753e);
  addMesh(new THREE.CylinderGeometry(.34,.52,1.35,12),robe,0,1.0,0,g);
  addMesh(new THREE.SphereGeometry(.27,14,12),skin,0,1.86,0,g);
  addMesh(new THREE.CylinderGeometry(.29,.31,.12,12),cloth,0,2.1,0,g);
  addMesh(new THREE.SphereGeometry(.31,12,10,0,Math.PI*2,0,Math.PI/2),robeLight,0,2.13,0,g);
  addMesh(new THREE.TorusGeometry(.37,.045,6,16),belt,0,.55,0,g).rotation.x=Math.PI/2;
  for(const side of [-1,1]){
    addMesh(new THREE.CapsuleGeometry(.105,.55,4,8),robe,side*.43,1.15,0,g).rotation.z=side*.22;
    addMesh(new THREE.CapsuleGeometry(.13,.48,4,8),mat(0x263f35),side*.18,.25,0,g).rotation.z=side*.05;
  }
  g.position.set(0,0,3);scene.add(g);return g;
}
function makeToken(item,index){
  const group=new THREE.Group();
  const ring=addMesh(new THREE.TorusGeometry(.48,.075,10,24),mat(0xe4c16f,.28,.65),0,1.05,0,group);
  ring.rotation.x=Math.PI/2;
  const orb=addMesh(new THREE.SphereGeometry(.28,16,12),new THREE.MeshStandardMaterial({color:0xffdf91,emissive:0x9b651d,emissiveIntensity:.8,roughness:.28}),0,1.05,0,group);
  group.position.set(item.x,0,item.z);group.userData={kind:"dhikr",id:item.id,item};
  scene.add(group);worldObjects.push(group);
  if(saved.found.includes(item.id))group.visible=false;
  return group;
}
function makeBoard(item){
  const group=new THREE.Group(),wood=mat(0x694b32),paper=mat(0xf0e4c8);
  addMesh(new THREE.BoxGeometry(1.65,1.2,.16),wood,0,1.65,0,group);
  addMesh(new THREE.BoxGeometry(1.43,.98,.08),paper,0,1.68,.11,group);
  addMesh(new THREE.CylinderGeometry(.055,.07,1.4,8),wood,-.45,.7,0,group);
  addMesh(new THREE.CylinderGeometry(.055,.07,1.4,8),wood,.45,.7,0,group);
  group.position.set(item.x,0,item.z);group.userData={kind:"board",item};
  scene.add(group);worldObjects.push(group);return group;
}
function buildWorld(){
  worldObjects.length=0;
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0xa8d1d2);
  scene.fog=new THREE.Fog(0xa8d1d2,32,105);
  camera=new THREE.PerspectiveCamera(62,1,.1,180);
  const hemi=new THREE.HemisphereLight(0xe5f5ff,0x52684a,2.0);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffedc9,2.1);sun.position.set(-12,24,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
  addMesh(new THREE.PlaneGeometry(90,150),mat(0x477d55),0,-.12,-30).rotation.x=-Math.PI/2;
  // Meandering pale stone walkway.
  for(let i=0;i<28;i++){
    const z=9-i*3.3, x=Math.sin(i*.27)*1.2;
    const p=addMesh(new THREE.BoxGeometry(4.4,.12,3.15),mat(i%2?0xc8bd9f:0xd8ceb2),x,-.01,z);
    p.rotation.y=Math.sin(i*.27)*-.12;
  }
  // A shallow reflective stream on one side of the garden.
  const water=addMesh(new THREE.PlaneGeometry(7,120),new THREE.MeshStandardMaterial({color:0x55aeb2,roughness:.2,metalness:.12,transparent:true,opacity:.82}),-8,-.04,-30);
  water.rotation.x=-Math.PI/2;
  for(let z=7;z>-86;z-=8){
    makeTree(-13+Math.sin(z)*.8,z,.85+(Math.abs(z)%3)*.12);
    makeTree(12+Math.cos(z*.7)*.7,z-2,.9);
  }
  for(let z=-2;z>-78;z-=15){makeLantern(-5,z);makeLantern(5,z-5);}
  makeArch(0,-25);makeArch(0,-57);
  // Distant low hills.
  for(let i=0;i<16;i++){
    const side=i%2?1:-1,z=-8-Math.floor(i/2)*10;
    addMesh(new THREE.ConeGeometry(7,10,7),mat(i%3?0x71936f:0x8aa77a),side*23,3,z);
  }
  discoveries.forEach((d,i)=>makeToken(d,i));
  boards.forEach(makeBoard);
  playerGroup=createTraveler();
  player={x:0,z:4,yaw:0};
  clock=new THREE.Clock();
}
function initRenderer(){
  const host=$("gameCanvasHost");
  if(renderer){renderer.dispose();host.replaceChildren();}
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"low-power"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25));
  renderer.shadowMap.enabled=false;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  resize();
}
function resize(){
  if(!renderer||!camera)return;
  const host=$("gameCanvasHost"),w=host.clientWidth||window.innerWidth,h=host.clientHeight||window.innerHeight;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);
}
function resetControls(){keys={forward:false,back:false,left:false,right:false};}
function nearestInteractable(){
  let best=null,bestD=2.35;
  for(const d of discoveries){
    if(saved.found.includes(d.id))continue;
    const dist=Math.hypot(player.x-d.x,player.z-d.z);
    if(dist<bestD){best={kind:"dhikr",data:d,distance:dist};bestD=dist;}
  }
  for(const b of boards){
    const dist=Math.hypot(player.x-b.x,player.z-b.z);
    if(dist<bestD){best={kind:"board",data:b,distance:dist};bestD=dist;}
  }
  return best;
}
function interact(){
  if(!nearby){$("journeyPrompt").textContent="Move closer to a glowing Dhikr token or wisdom board.";return;}
  if(nearby.kind==="dhikr"){
    const d=DHIKR[nearby.data.key];
    if(!saved.found.includes(nearby.data.id)){
      saved.found.push(nearby.data.id);persist();
      const token=worldObjects.find(o=>o.userData?.id===nearby.data.id);
      if(token)token.visible=false;
      $("journeyPrompt").textContent=`Discovered ${d.en}. Your Tasbeeh counter was not changed.`;
    }
    showInfo("dhikr",d);
  }else{
    showInfo("board",nearby.data);
  }
}
function update(dt){
  const forward=(keys.forward?1:0)-(keys.back?1:0);
  const sideways=(keys.right?1:0)-(keys.left?1:0);
  const len=Math.hypot(forward,sideways)||1;
  const speed=5.2*dt;
  player.z-=forward/len*speed;
  player.x+=sideways/len*speed;
  player.x=THREE.MathUtils.clamp(player.x,-9.5,9.5);
  player.z=THREE.MathUtils.clamp(player.z,-82,8);
  if(forward||sideways){
    playerGroup.rotation.y=Math.atan2(sideways,-forward);
  }
  playerGroup.position.set(player.x,0,player.z);
  const target=new THREE.Vector3(player.x,4.4,player.z+8.8);
  camera.position.lerp(target,Math.min(1,dt*4.5));
  camera.lookAt(player.x,1.25,player.z-3.2);
  const t=clock.getElapsedTime();
  worldObjects.forEach(o=>{
    if(o.userData?.kind==="dhikr"&&o.visible){
      o.position.y=.12+Math.sin(t*2.2+o.position.z)*.13;
      o.rotation.y=t*.55;
    }
  });
  nearby=nearestInteractable();
  $("journeyInteract").disabled=!nearby;
  const prompt=nearby?(nearby.kind==="dhikr"?"A Dhikr token is nearby · tap Interact":"A wisdom board is nearby · tap Interact"):"Explore the garden and look for glowing tokens.";
  if(prompt!==lastPrompt){$("journeyPrompt").textContent=prompt;lastPrompt=prompt;}
}
function animate(){
  if(!running)return;
  raf=requestAnimationFrame(animate);
  const dt=Math.min(.04,clock.getDelta()||.016);
  update(dt);
  renderer.render(scene,camera);
}
function startGame(){
  closeInfo();resetControls();buildWorld();
  $("journeyInfo").hidden=true;$("gameOverlay").hidden=true;
  showScreen("stage");
  initRenderer();running=true;clock.start();lastPrompt="";
  persist();animate();
}
function stopGame(){
  running=false;cancelAnimationFrame(raf);resetControls();closeInfo();
  if(renderer){renderer.dispose();renderer=null;}
  showScreen("menu");
}
function exitToMenu(){stopGame();}
function setMute(){
  muted=!muted;
  if(muted&&audioPlayer){audioPlayer.pause();audioPlayer.currentTime=0;}
  $("gameMute").textContent=muted?"🔇 Dhikr sound off":"🔊 Dhikr sound on";
  $("journeyAudioMute").textContent=muted?"🔇":"🔊";
  $("journeyAudioMute").setAttribute("aria-label",muted?"Unmute Dhikr audio":"Mute Dhikr audio");
  if(muted)status("Dhikr audio is muted.");
  else status("Dhikr audio is on. Press Play Dhikr to listen.");
}
$("openGameMode").addEventListener("click",()=>{persist();showScreen("menu");});
$("gameBackHome").addEventListener("click",()=>showScreen("home"));
$("journeyExit").addEventListener("click",exitToMenu);
$("gamePlay").addEventListener("click",startGame);
$("gameInstructionsToggle").addEventListener("click",()=>{$("gameInstructions").hidden=!$("gameInstructions").hidden;});
$("gameDhikr").addEventListener("change",e=>setSelectedDhikr(e.target.value));
$("gameAudioPreview").addEventListener("click",playAudio);
$("gameMute").addEventListener("click",setMute);
$("journeyAudioMute").addEventListener("click",setMute);
$("journeyInteract").addEventListener("click",interact);
$("journeyInfoClose").addEventListener("click",closeInfo);
$("journeyInfoPlay").addEventListener("click",()=>{if(activeInfo?.type==="dhikr"){const key=Object.keys(DHIKR).find(k=>DHIKR[k].en===activeInfo.data.en);if(key)setSelectedDhikr(key);}playAudio();});
$("gameOverlayPrimary").addEventListener("click",()=>{$("gameOverlay").hidden=true;running=true;clock.start();animate();});
$("gameOverlaySecondary").addEventListener("click",exitToMenu);
document.querySelectorAll("[data-move]").forEach(btn=>{
  const direction=btn.dataset.move;
  btn.addEventListener("pointerdown",e=>{e.preventDefault();keys[direction]=true;btn.setPointerCapture?.(e.pointerId);});
  const release=()=>{keys[direction]=false;};
  btn.addEventListener("pointerup",release);btn.addEventListener("pointercancel",release);btn.addEventListener("lostpointercapture",release);
});
window.addEventListener("keydown",e=>{
  if($("gameStage").hidden)return;
  const map={ArrowUp:"forward",KeyW:"forward",ArrowDown:"back",KeyS:"back",ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right"};
  const d=map[e.code];if(d){e.preventDefault();keys[d]=true;}
  if(e.code==="KeyE"||e.code==="Enter")interact();
  if(e.code==="Escape")exitToMenu();
});
window.addEventListener("keyup",e=>{
  const map={ArrowUp:"forward",KeyW:"forward",ArrowDown:"back",KeyS:"back",ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right"};
  if(map[e.code])keys[map[e.code]]=false;
});
window.addEventListener("blur",resetControls);
window.addEventListener("resize",resize);
setSelectedDhikr("alham");
persist();
