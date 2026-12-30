import assert from "node:assert/strict";
import {createGame} from "./harness.mjs";
import fs from "node:fs";

const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
assert.doesNotMatch(html,/toggleCheatMode|toggleKillsMode|换人/);
for (const c of createGame().characters) {
  const {game:g,stages}=createGame();
  g.selectedCharId=c.id;
  g.startNewRun();
  const save=g.getCharSave();
  const p=g.world.player;
  assert.equal(g.run.clear(4,p,save),false);
  assert.equal(g.run.clear(0,{...p,charId:"other"},save),false);
  assert.equal(g.run.cleared,0);
  g.selectedCharId=c.id==="ZYF"?"ZXX":"ZYF";
  g._enterBattle(0);
  assert.equal(g.world.player,p);
  g.selectedCharId=c.id;
  p.hp=0;
  g._updateWorld(1/60);
  assert.equal(g.run.alive,false);
  assert.equal(g.run.clear(0,{...p,hp:1},save),false);
  g.startNewRun();
  for(let i=0;i<5;i++) {
    if(i)g._enterBattle(i);
    const w=g.world;
    assert.equal(w.player.charId,c.id);
    assert.equal(w.player.awakened,false);
    g._spawnBoss(stages[i],2);
    w.boss.hp=1;
    w.projectiles=[{life:1},{from:"player",life:1,x:w.boss.x,y:w.boss.y-.12,vx:0,vy:0,mult:100}];
    w.camX=2;
    g._updateProjectiles(1/60);
    assert.ok(w.stageCleared);
    assert.equal(g.run.cleared,i+1);
    assert.equal(save.classicWins||0,Number(i===4));
    assert.equal(g.run.clear(i,w.player,save),false);
    assert.equal(save.classicWins||0,Number(i===4));
  }
  g.startNewRun(true);
  const q=g.world.player;
  assert.equal(q.awakened,true);
  assert.equal(g.run.clear(0,q,save),false);
  q.hp=100;
  q.cds.U=q.cds.I=2;
  g.triggerSkill("O");
  const effects={ZYF:q.swordTime===4,ZXX:q.hurtIframes>=2.5,ZYD:q.mp===1,ZXB:q.hp>100,
    ZDL:q.cds.U===0&&q.cds.I===0,ZGL:q.hp>100+Math.round(q.hpMax*.2),ZDC:q.tideTime===5,ZSQ:q.hp===100};
  assert.ok(effects[c.id],c.id);
  g.setScene("Menu");
  assert.equal(g.run,null);
  assert.equal(g.tower,null);
}
console.log("PASS: character lock, death, sequential clears, projectile finish and all eight awakenings.");
