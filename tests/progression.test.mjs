import assert from "node:assert/strict";
import {createGame} from "./harness.mjs";
const {game:g,stages}=createGame();
Object.assign(g.getCharSave(),{level:15,hpMax:900,ack:600,fang:600,money:9999,power:9999,classicWins:1});
for (const endless of [true,false]) {
  g.startNewRun(endless);
  const w=g.world,p=w.player,stats=g.run.statsBase;
  assert.deepEqual([stats.level,stats.xp,p.hp,p.ack,p.fang,p.awakened],[1,0,300,3,5,true]);
  p.hp=50;
  for(const kind of ["power","heal"]){
    g._spawnDrop(kind,p.x,p.y);
    g._updateDrops(1/60);
    assert.equal(stats.xp,0);
  }
  for(const e of w.enemies.slice(0,endless?3:5)){
    const before=stats.xp;
    g._hitEnemy(e,1000);
    g._hitEnemy(e,1000);
    assert.equal(stats.xp,(before+(endless?10:e.elite?13:7))%30);
  }
  assert.equal(stats.level,2);
  assert.equal(p.hp,336);
  g._spawnEnemy(stages[0],0,true);
  g._hitEnemy(w.enemies.at(-1),1000);
  assert.equal(stats.xp,endless?18:24);
}
const kinds=new Set(),bosses=new Set(),patterns=new Set();
for(const stage of stages){
  g._enterBattle(stage.index);
  const w=g.world;
  for(let i=0;i<6;i++)g._spawnEnemy(stage);
  for(const e of w.enemies) {
    kinds.add(e.kind);
    const count=w.projectiles.length;
    g._enemyAttack(e,w.player);
    const shots=w.projectiles.slice(count);
    if(e.kind==="runner")assert.ok(e.rush>0);
    assert.equal(shots.length,e.kind==="runner"?0:e.kind==="fan"?3:1);
    for(const shot of shots){
      assert.equal(shot.kind,e.kind==="shot"?"meatball":"mobShot");
      assert.equal(shot.mobKind,e.kind);
    }
  }
  w.projectiles=[];
  g._spawnBoss(stage,0);
  bosses.add(w.boss.name);
  w.boss.skillTimer=0;
  g._updateBoss(1/60);
  g._updateBoss(1/60);
  patterns.add(w.projectiles.length);
  w.hitsTaken=999;
  w.time=30;
  g._hitBoss(100000);
  assert.equal(g.getCharSave().bestStars[stage.index],3);
}
assert.equal(kinds.size,6);
assert.equal(bosses.size,5);
assert.equal(patterns.size,5);
console.log("PASS: old saves, XP, pickup isolation, stars, 6 mobs and 5 boss patterns");

g.startNewRun();
const hero=g.world.player;
g.keys.KeyS=true;
hero.x=.32;
hero.y=.8986;
hero.isGround=true;
g.jump();
assert.equal(hero.y,.8986,"Drop command cannot sink into solid floor");
hero.y=.4685;
g.jump();
assert.ok(hero.y>.4685 && !hero.isGround);
const floor=hero.y;
g.jump();
assert.equal(hero.y,floor,"Cannot force repeated drops midair");
console.log("PASS: one-way descent and solid ground");

Object.assign(hero,{x:.59,y:.65,physicsX:.59,vy:-1.8,dropThroughTimer:0});
g._stepPhysics(hero,.05,true);
assert.ok(hero.y>=.4251+.0442+.16 && hero.vy===0);
Object.assign(hero,{x:.49,y:.55,physicsX:.49,vx:1.5,vy:0});
g._stepPhysics(hero,.05,true);
assert.ok(hero.x<.5386);
Object.assign(hero,{x:.59,y:.36,physicsX:.59,vx:0,vy:1.65});
g._stepPhysics(hero,.05,true);
assert.equal(hero.y,.4251);
console.log("PASS: solid platform head, side and high-speed landing");
