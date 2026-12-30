import {test} from "node:test";
import assert from "node:assert/strict";
import {createGame} from "./harness.mjs";

test("An invalid character cannot wipe other records or prevent a new run",()=>{
  const {game:g,ctx}=createGame();
  const chars={
    ZXX:{bestStars:{0:"3",1:-1,2:"bad",3:9,4:1,5:3},towerBest:"12"},
    ZDL:null,ZYD:{classicWins:2},ZSQ:{skinEquipped:true}
  };
  ctx.localStorage={getItem:()=>JSON.stringify({lastChar:"unknown",chars})};
  g.saveData=g._loadSave();
  g.selectedCharId=g.saveData.lastChar;
  assert.equal(g.selectedCharId,"ZYF");
  assert.equal(g.getCharSave("ZXX").classicWins,1);
  assert.equal(g.getCharSave("ZXX").towerBest,12);
  assert.deepEqual({...g.getCharSave("ZXX").bestStars},{0:3,4:1});
  assert.ok(g._hasSkin(g.getCharSave("ZYD")));
  assert.ok(!g.getCharSave("ZSQ").skinEquipped);
  g.startNewRun();
  assert.equal(g.world.player.hp,300);
});

test("One plasma explosion hits a guard and overlapping boss only once",()=>{
  const {game:g,stages}=createGame();
  g.selectedCharId="ZDL";
  g.startNewRun();
  const w=g.world;
  g._spawnBoss(stages[0],0);
  w.enemies=[w.enemies[0]];
  const e=w.enemies[0],b=w.boss;
  Object.assign(e,{x:b.x,y:b.y});
  w.projectiles=[{from:"player",kind:"plasma",x:b.x,y:b.y-.08,vx:0,vy:0,mult:1,life:1}];
  let hits=0;
  g._hitBoss=()=>{hits++};
  g._updateProjectiles(1/120);
  assert.equal(hits,1);
  assert.ok(e.hp<e.maxHp);
  assert.equal(w.projectiles.length,0);
});

test("A fatal hit cannot be reversed by leech during the same tick",()=>{
  const {game:g}=createGame();
  g.startNewRun(true);
  g.tower.ranks.leech=1;
  const w=g.world;
  g._hurtPlayer(9999);
  g._hitEnemy(w.enemies[0],9999);
  g._updateWorld(1/120);
  assert.equal(w.player.hp,0);
  assert.ok(w.playerDead);
  assert.equal(w.huntCount,0);
});

test("Pills consume one bounce per contact, meteors and boss impacts splash nearby enemies",()=>{
  for (const kind of ["overlap","ground","boss","meteor"]) {
    const {game:g,stages}=createGame();
    g.selectedCharId="ZGL";
    g.startNewRun();
    g._spawnBoss(stages[0],0);
    const w=g.world;
    const y=kind==="ground" ? w.floorY-.019 : .55;
    w.enemies=w.enemies.slice(0,2);
    for (const e of w.enemies) Object.assign(e,{x:.5+(kind==="boss" ? .08 : 0),y:y+.05});
    if(kind==="meteor") w.enemies[1].x+=.08;
    Object.assign(w.boss,{x:.5,y:y+.10});
    const pr={from:"player",kind:"power",x:.5,y,vx:0,vy:0,mult:1,life:1,gravity:1.55,
      ...(kind==="meteor"?{isMeteor:true}:{bouncesLeft:2})};
    w.projectiles=[pr];
    for(let i=0;i<4;i++)g._updateProjectiles(1/120);
    assert.equal(w.popups.length,3,kind);
    assert.ok(w.enemies.every(e=>e.hp<e.maxHp) && w.boss.hp<w.boss.maxHp);
    if(kind==="meteor")assert.equal(w.projectiles.length,0);
    else {
      assert.equal(w.projectiles.length,1);
      assert.equal(pr.bouncesLeft,1);
    }
  }
});

test("Full-screen ultimate deals all six hits without a graphics backend",()=>{
  const {game:g}=createGame();
  g.startNewRun();
  let hits=0;
  g._damageArea=()=>hits++;
  g.triggerSkill("O");
  for(let i=0;i<75;i++)g._updateWorld(1/120);
  assert.equal(hits,6);
});

test("Power pills hit the actual ground in each map, including the mirrored zone",()=>{
  const {game:g,stages,ctx}=createGame();
  g.startNewRun();
  for(const stage of stages){
    g.run.cleared=stage.index;
    g._enterBattle(stage.index);
    const w=g.world;
    const floor=ctx.window.PIG_ASSETS.layouts[w.mapKey].platforms.find(p=>p.w>=1).y;
    for(const zone of [0,1,2]){
      w.camX=zone;
      w.projectiles=[{from:"player",kind:"power",isMeteor:true,x:zone+.68,y:floor-.04,vx:0,vy:1,life:1}];
      w.enemies=[];
      const strikes=[];
      g._detonatePowerPill=(x,y)=>strikes.push(y);
      for(let i=0;i<10;i++)g._updateProjectiles(1/120);
      assert.equal(strikes.length,1);
      assert.ok(Math.abs(strikes[0]-(floor-.05))<.001,stage.mapKey);
    }
  }
});

test("New zones cannot move old pickups through locked walls",()=>{
  const {game:g}=createGame();
  g.startNewRun();
  const w=g.world;
  for(const e of w.enemies)g._hitEnemy(e,9999);
  g._updateWorld(1/120);
  g._spawnDrop("heal",.15,.84);
  w.player.x=1.05;
  w.player.hp-=80;
  const hp=w.player.hp;
  g._updateWorld(1/120);
  assert.equal(w.player.hp,hp);
  assert.ok(!w.drops.some(d=>d.x===w.walkMinX));
});

test("Walk across the living-room stairs in either direction after a clear",()=>{
  for(const zone of [0,1])for(const hz of [60,120]) {
    const {game:g,stages}=createGame();
    g.startNewRun();
    if(zone) g._startZoneWave(zone,stages[0]);
    const w=g.world,p=w.player;
    w.enemies=[];
    const start=zone ? 1.12 : .49;
    Object.assign(p,{x:start,physicsX:start,y:zone ? .4199 : .4681,isGround:true});
    g.keys={KeyD:true};
    for(let i=0;i<4*hz&&w.zoneIndex===zone;i++)g._updateWorld(1/hz);
    assert.equal(w.zoneIndex,zone+1,`blocked at ${p.x}, ${p.y} at ${hz} Hz`);
  }
});

test("Cards from an earlier round cannot be picked twice, even after leaving",()=>{
  const {game:g,ctx}=createGame();
  const cards=[];
  ctx.document.getElementById("draftCards").append=button=>cards.push(button);
  g.startNewRun(true);
  const t=g.tower;
  g.world.enemies=[];
  g._updateWorld(1/120);
  const stale=cards[0].onclick;
  t.roll(g);
  stale();
  assert.equal(t.floor,1);
  t.pick(g,1);
  assert.equal(t.floor,2);
  g.world.enemies=[];
  g.world.wavePending=0;
  g._updateWorld(1/120);
  assert.ok(ctx.document.getElementById("draftBuild").textContent.includes("×1"));
  g.setScene("Menu");
  t.pick(g,0);
  assert.equal(g.run,null);
});

test("Buffered ultimate waits for energy and cooldown without blocking the final combo hit",()=>{
  const {game:g}=createGame();
  g.startNewRun();
  const w=g.world,p=w.player;
  p.mp=2.9;
  p.cds.O=.49;
  Object.assign(w.enemies[0],{x:p.x+.06,y:p.y});
  g.keys={KeyJ:true,KeyD:true};
  g.triggerSkill("O");
  for(let i=0;i<90&&!p.cast;i++)g._updateWorld(1/120);
  assert.equal(p.cast.key,"O");
  assert.ok(p.cast.start>=.49);
  assert.equal(p.queuedSkill,null);
});

test("Merging progress is idempotent, preserves higher scores, and never changes a run",()=>{
  const {game:g}=createGame();
  const s=g.getCharSave();
  Object.assign(s,{towerBest:28,classicWins:2,bestStars:{0:3,1:1},bestTimes:{0:21,1:61}});
  const b={game:"PigApartment",version:1,chars:{ZYF:{classicWins:1,towerBest:19,bestStars:{0:2,1:3},bestTimes:{0:37,1:29}},ZDL:{towerBest:41}}};
  assert.equal(g._mergeProgress({}),false);
  for(let i=0;i<2;i++)assert.ok(g._mergeProgress(b));
  assert.equal(s.towerBest,28);
  assert.equal(s.classicWins,2);
  assert.deepEqual(s.bestStars,{0:3,1:3});
  assert.deepEqual(s.bestTimes,{0:21,1:29});
  assert.equal(g.getCharSave("ZDL").towerBest,41);
  g.startNewRun();
  assert.equal(g._mergeProgress(b),false);
});

test("A read failure or failed recovery copy leaves the original untouched",()=>{
  for(const getItem of [()=>{throw new Error("blocked")},()=>"{"]){
    const {game:g,ctx}=createGame();
    const writes=[];
    ctx.localStorage={getItem,setItem(key){writes.push(key);throw new Error("full")}};
    delete g.saveNow;
    g.saveData=g._loadSave();
    assert.equal(g.saveNow(true),false);
    assert.ok(writes.every(k=>k.endsWith(".recovery")));
    g.startNewRun();
    assert.ok(g._canPlay());
  }
});
