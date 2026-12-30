import assert from "node:assert/strict";
import {createGame} from "./harness.mjs";

const {game:g,ctx,characters}=createGame();
for(const record of [{classicWins:2},{bestStars:{4:1}},{bestStars:{0:3}},{mapNum:4},{}]){
  ctx.localStorage={getItem:()=>JSON.stringify({chars:{ZYF:record}})};
  g.saveData=g._loadSave();
  const save=g.getCharSave();
  assert.equal(g._hasSkin(save),!!(record.classicWins||record.bestStars));
  assert.equal(save.classicWins||0,record.classicWins||(record.bestStars?.[4]?1:0));
}
for(const c of characters){
  g.selectedCharId=c.id;
  g.startNewRun();
  const w=g.world,p=w.player;
  g.keys={KeyD:true,KeyJ:true};
  g.triggerSkill("J");
  g.triggerSkill("O");
  assert.equal(p.queuedSkill,"O");
  const x=p.x;
  for(let i=0;i<80&&!p.cast;i++)g._updateWorld(1/120);
  assert.equal(p.cast.key,"O");
  assert.ok(p.x>x);
  for(const e of w.enemies)g._hitEnemy(e,10000);
  g._updateWorld(1/120);
  assert.ok(w.zoneCleared);
  const next=w.nextWave;
  assert.equal(next.length,7);
  p.x=1.05;
  g._updateWorld(1/120);
  assert.equal(w.enemies[0],next[0]);
  assert.equal(w.wavePending,0);
}
g.selectedCharId="ZSQ";
g.startNewRun();
const hero=g.world.player;
Object.assign(hero,{x:.59,physicsX:.59,y:.46,vy:0,berserkTimer:1});
g._stepPhysics(hero,1/120,true);
assert.equal(hero.y,.4251);
console.log("PASS: legacy rewards, moving ultimates, wave handoff, teleport landing");
