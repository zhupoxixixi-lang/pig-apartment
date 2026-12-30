import {createGame} from "./harness.mjs";
const [mode="classic",seed="42",style="skills",start="1",filter=""]=process.argv.slice(2);
const report={};
for(let run=0;run<Number(process.argv[7]||1);run++)
for(const c of createGame().characters.filter(c=>c.id.includes(filter))){
  const {game:g}=createGame(+seed+run*31);
  g.selectedCharId=c.id;
  g.startNewRun(mode==="tower");
  if(+start>1){
    g.checkAutoLevelUp(1500);
    g.tower.floor=+start;
    const build=["power","crit","heart","armor","leech","tempo","power","crit","charge","armor","heart","power","crit","leech","tempo","power","heart","armor","crit","power"];
    for(let i=1;i<+start;i++){
      const key=build[(i-1)%build.length];
      g.tower.ranks[key]=(g.tower.ranks[key]||0)+1;
    }
    g.setScene("Game");
  }
  let log=[];
  for(let floor=+start;floor<=(g.tower?60:5);floor++){
    const w=g.world,p=w.player;
    let frames=0,low=1,exitPlatform=0;
    while(!w.stageCleared&&!w.playerDead&&frames<60*170){
      if(frames%9===0){
        const enemies=[...w.enemies,w.boss].filter(e=>e&&!e.dead);
        const dist=e=>Math.hypot(e.x-p.x,e.y-p.y);
        const target=enemies.sort((a,b)=>dist(a)-dist(b))[0];
        const dx=target?target.x-p.x:0,dy=target?target.y-p.y:0;
        const dir=w.zoneCleared?1:Math.abs(dx)>0.085||Math.abs(dy)>0.2?Math.sign(dx):0;
        g.keys={KeyD:dir>0,KeyA:dir<0};
        if(!target || dy<=.115 || w.zoneCleared) exitPlatform=0;
        if(target && Math.abs(dx)<.22 && dy>.115 && p.isGround){
          g.keys.KeyS=true;g.jump();
          // Stay committed to the edge of a solid ledge. Reversing at .75
          // each frame can trap the bot on the centre of the same platform.
          if(p.isGround && !exitPlatform)exitPlatform=p.x-Math.floor(p.x)<.5 ? 1 : -1;
          if(!p.isGround)exitPlatform=0;
        }
        if(exitPlatform)g.keys={KeyD:exitPlatform>0,KeyA:exitPlatform<0};
        if(target && dy< -.06 && Math.abs(dx)<.32 && p.isGround && frames%54===0)g.jump();
        if(target && dy<-.22 && p.jumpCount===1 && p.vy>=-.1 && !p.isGround)g.jump();
        if(target&&Math.abs(dx)<0.25&&Math.abs(dy)<0.22){
          if(!dir && p.facing*dx<0)g.keys[dx>0?"KeyD":"KeyA"]=true;
          if(style!=="basic"&&p.actionTimer<0.08){
            const k=["L","O","U","I"].find(k=>c.skills[k]&&(!c.skills[k].lvbuOnly||p.lvbuTimer>0)&&p.cds[k]<=0&&p.mp>=c.skills[k].mp);
            if(k)g.triggerSkill(k);
          }
          g.keys.KeyJ=true;
        }
      }
      g._updateWorld(1/120);g._updateWorld(1/120);frames++;low=Math.min(low,p.hp/p.hpMax);
    }
    if(!w.stageCleared&&!w.playerDead){
      console.error("超时",c.name,floor,w.zoneIndex,p.x,p.y,w.enemies.filter(e=>!e.dead).map(e=>[e.x,e.y]),w.boss?.y);
      process.exitCode=1;
    }
    log.push([floor,Math.round(frames/60),Math.round(low*100),g.run.statsBase.level].join("/")+(w.playerDead?"死亡":!w.stageCleared?"超时":""));
    if(!w.stageCleared)break;
    if(g.tower){
      const order=["power","crit","armor","heart","leech","tempo","charge","rage"];
      const best=g.tower.offers.map(([k])=>order.includes(k)?order.indexOf(k):4);
      g.tower.pick(g,best.indexOf(Math.min(...best)));
    }else if(floor<5)g._enterBattle(floor);
  }
  if(!process.argv[7]) console.log(c.name,log.slice(-7).join(" "));
  (report[c.name]??=[]).push(g.tower?g.tower.floor-1:g.run.cleared);
}
if(process.argv[7])console.log(report);
