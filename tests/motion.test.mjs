import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createGame} from "./harness.mjs";

for(const hz of [60,75,90,120,144,240]){
  const {game:g,ctx}=createGame();
  let tick,now=0,draws=0,painted=false;
  ctx.performance={now:()=>now};
  ctx.requestAnimationFrame=cb=>{tick=cb;return 1};
  let width=1920;
  g.canvas={get width(){return width},set width(n){width=n;painted=false}};
  g.renderer.renderWorld=()=>{draws++;painted=true};
  g.rafId=null;
  g._updateWorld=()=>{};
  g.scene="Menu";
  g._startLoop();
  const run=(rate,n)=>{for(let i=0;i<n;i++)tick(now+=1000/rate)};
  run(hz,120);
  g.scene="Game";
  run(hz,hz*4);
  assert.equal(width,1920);
  assert.ok(Math.abs(draws-Math.min(120,hz)*4)<=1);
  for(let i=0;i<120;i++){
    run(30,1);
    assert.ok(painted,"canvas cleared after render");
  }
  assert.equal(width,1280);
  run(hz,hz*20);
  assert.equal(width,1920);
}

for(const cd of [0,.1]){
  const {game:g}=createGame();
  g.startNewRun();
  const p=g.world.player;
  p.actionTimer=.7;
  g.triggerSkill("O");
  assert.equal(p.queuedSkill,"O");
  p.cds.I=cd;
  g.triggerSkill("I");
  for(let i=0;i<15;i++)g._updateWorld(1/120);
  assert.equal(p.cast.key,"I");
  assert.equal(p.queuedSkill,null);
  p.actionTimer=2;
  g.triggerSkill("U");
  assert.equal(p.queuedSkill,"U");
  for(let i=0;i<60;i++)g._updateWorld(1/120);
  assert.equal(p.queuedSkill,null);
}

for(const [id,key,count] of [["ZDC","O",5],["ZDC","U",3],["ZDL","I",3]]){
  const {game:g,ctx}=createGame();
  vm.runInContext(fs.readFileSync(new URL("../js/vfx.js",import.meta.url),"utf8"),ctx);
  g.selectedCharId=id;
  g.startNewRun();
  const w=g.world,p=w.player;
  g.keys.KeyD=true;
  g.jump();
  g.triggerSkill(key);
  const beam=w.vfx.find(f=>f.type.endsWith("Beam"));
  let hits=0;
  g._damageArea=(x,y,rx)=>{
    assert.ok(Math.abs(x-beam.x-beam.facing*rx)<1e-6);
    assert.ok(Math.abs(y-beam.y)<1e-6);
    hits++;
  };
  for(let i=0;i<120*beam.maxLife-2;i++){
    g._updateWorld(1/120);
    assert.ok(Math.abs(beam.x-p.x-.03)<1e-6);
    assert.ok(Math.abs(beam.y-p.y-beam.offsetY)<1e-6);
  }
  assert.equal(hits,count);
}
console.log("PASS: display cadence, resolution changes, buffered dodge, moving beams");
