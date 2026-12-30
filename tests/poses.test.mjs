// Requires @napi-rs/canvas. Loads the same image sheets as the browser.
import {createRequire} from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
import {createGame} from "./harness.mjs";
const {createCanvas,loadImage,Path2D}=createRequire(import.meta.url)("@napi-rs/canvas");
const ctx=vm.createContext({window:{},Path2D});
for(const file of ["assets_manifest","game_data","rig_anims","outlines","mob_art","mob_attacks","boss_art","renderer"])
  vm.runInContext(fs.readFileSync(new URL("../js/"+file+".js",import.meta.url),"utf8"),ctx);
vm.runInContext(fs.readFileSync("assets/skins/manifest.js","utf8"),ctx);
const Renderer=vm.runInContext("PigRenderer",ctx);
const W=768,H=432,canvas=createCanvas(W,H),r=new Renderer(canvas);
const {rigs,sheets}=ctx.window.PIG_ASSETS;
let samples=0,actions=0;
const frames=new Set();
for(const asset of Object.values(sheets.Jiaozi)){
  r.images.set(asset.src,await loadImage(asset.src));
}
const draw=r.drawSheetFrame.bind(r);
r.drawSheetFrame=(sheet,index,...args)=>{
  if(sheet===sheets.ZXB.lvbu_super) frames.add(index);
  draw(sheet,index,...args);
};
// Inspect every pose in screen coordinates, without the cosmetic aura.
const motion=r._computeSkillMotion.bind(r);
r._computeSkillMotion=(p,S)=>({...motion(p,S),aura:null});
function sample(p){
  const x=W*p.x,y=H*p.y;
  r.ctx.clearRect(0,0,W,H);
  r.drawPlayer(p,x,y,H*(p.charId==="ZSQ" ? .145 : .185),H/720,0);
  const label=[p.charId,p.state,p.facing,p.animTime].join(" ");
  const top=Math.max(0,Math.floor(y)-240),left=Math.max(0,Math.round(x)-230);
  const width=Math.min(460,W-left),height=Math.min(Math.ceil(y)+12,H)-top;
  const bytes=r.ctx.getImageData(left,top,width,height).data;
  let count=0,lowest=0,edge=0;
  // The original finisher uses translucent afterimages for frames 38–45.
  const opacity=p.state==="super"?20:96;
  for(let i=3;i<bytes.length;i+=4)if(bytes[i]>=opacity){
    count++;
    const col=left+(i>>2)%width;
    if(col===0||col===W-1)edge++;
    lowest=top+Math.floor((i>>2)/width);
  }
  assert.ok(edge<=2,"Wall clipped: "+label);
  assert.ok(count>40,"Invisible: "+label);
  assert.ok(lowest<=Math.ceil(y)+1,"Below ground: "+label+" "+(lowest-y));
  samples++;
}
for(const dressed of [false,true])for(const def of createGame().characters){
  r.setSkin(dressed?def.id:null);
  if(dressed)for(const src of r.skinFiles){
    const path=src.replace("assets/","assets/skins/");
    const img=await loadImage(path);
    r.images.set(path,img);
    assert.equal(r.getImg(src),img);
  }
  for(const item of Object.values(rigs[def.id]||sheets[def.id])){
    assert.equal(ctx.window.PIG_OUTLINES[item.src].length,item.frames||1);
    r.images.set(item.src,await loadImage(item.src));
  }
  for(const direction of [-1,1])for(const location of ["moving","wall","air"]){
    for(const key of ["",...Object.keys(def.skills)]){
      const {game}=createGame();
      game.selectedCharId=def.id;
      game.startNewRun();
      const w=game.world,p=w.player;
      w.enemies=[];w.wavePending=0;w.bossSpawned=true;
      p.x=location==="wall"?(direction<0 ? .04 : .96):.5;
      p.y=.8986;p.isGround=true;p.facing=direction;
      game.keys[direction>0?"KeyD":"KeyA"]=true;
      if(location==="air")game.jump();
      if(key==="L")p.lvbuTimer=.1;
      if(key){game.triggerSkill(key);assert.ok(p.actionTimer>0);actions++}
      for(let frame=0;frame<240;frame++){
        if(frame%5===0||key==="L")sample(p);
        if(frame%12===0 && location==="moving"){
          r.renderWorld(w);
          r.ctx.resetTransform();
        }
        if(frame===8 && location==="moving"){
          game.keys={};game.keys[direction>0?"KeyA":"KeyD"]=true;
        }
        game._updateWorld(1/60);
        assert.ok(p.x>=w.walkMinX && p.x<=w.walkMaxX && p.y<=.95);
        if(key==="L"&&p.actionTimer>0)assert.ok(p.lvbuTimer>0);
        if(key?p.actionTimer<=0:frame>=55)break;
      }
    }
  }
}
const attacks=vm.runInContext("MobAttacks",ctx);
for(const mobKind of ["lob","runner","guard","sniper","fan"]){
  for(const sign of [-1,1]){
    r.ctx.clearRect(0,0,W,H);
    r.ctx.save();r.ctx.translate(W/2,H/2);
    const before=r.ctx.getTransform();
    assert.ok(attacks.draw(r.ctx,{mobKind,vx:.4*sign,vy:.06,maxLife:2.2,life:1},1,1.2));
    assert.deepEqual(r.ctx.getTransform(),before);
    r.ctx.restore();
    const data=r.ctx.getImageData(W/2-20,H/2-20,40,40).data;
    assert.ok(data.some((a,i)=>i%4===3&&a>200),mobKind);
  }
}
assert.equal(actions,33*6*2);
assert.equal(frames.size,79);
console.log("PASS:",actions,"moving/wall/jump actions,",samples,"pose samples, all 79 finisher frames");
