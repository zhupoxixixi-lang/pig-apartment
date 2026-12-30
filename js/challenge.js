// 每次从主页出发都创建新挑战，进度不从角色存档恢复。
class Challenge {
  static awakenings = {
    ZYF:["剑意", "大招后 4 秒伤害 +22%"],
    ZXX:["静场", "大招后获得 2.5 秒无敌"],
    ZYD:["再审", "大招返还 1 格能量"],
    ZXB:["战魂", "变身时回复 8% 生命"],
    ZDL:["超频", "大招重置 U、I 冷却"],
    ZGL:["盛宴", "大招额外回复 12% 生命"],
    ZDC:["潮汐", "大招后 5 秒命中额外回能 0.15 格"],
    ZSQ:["金身", "暴走连踢不再消耗生命"]
  };
  constructor(id,endless) {
    this.id=id;

    this.stars=0;
    this.endless=endless;
    this.cleared=0;
    this.alive=true;
  }
  clear(index,p,save) {
    if (!this.alive || this.endless || p.hp<=0 || p.charId!==this.id || index!==this.cleared) return false;
    this.cleared++;
    if (this.cleared!==5) return false;
    save.classicWins=(save.classicWins||0)+1;
    return true;
  }
  static awaken(p) {
    if (!p.awakened) return;
    switch(p.charId) {
      case "ZYF": p.swordTime=4; break;
      case "ZXX": p.hurtIframes=Math.max(p.hurtIframes,2.5); break;
      case "ZYD": p.mp=Math.min(3,p.mp+1); break;
      case "ZXB": case "ZGL":
        p.hp=Math.min(p.hpMax,p.hp+Math.round(p.hpMax*(p.charId==="ZXB"?0.08:0.12))); break;
      case "ZDL": p.cds.U=p.cds.I=0; break;
      case "ZDC": p.tideTime=5; break;
    }
  }
  stats(index,boss) {
    const base=window.PIG_DATA.formulas[boss?"bossStats":"enemyStats"](0);
    return {
      hp:Math.round(base.hp*(boss?[0.88,1.62,2.24,3.08,3.85]:[0.9,1.55,2.15,2.8,3.45])[index]),
      fang:base.fang*(1+0.66*index),
      ack:base.ack*(1+0.65*index)
    };
  }
}
