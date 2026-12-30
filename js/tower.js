// 每局只保存最高通关层数，强化独立于角色存档。
class TowerRun {
  static perks = [
    ["power", "破阵", "攻击力 +25%", "#ff8278", "剑"],
    ["heart", "铁心", "生命上限 +25%\n回复等量生命", "#6cefc1", "心"],
    ["tempo", "疾风", "技能冷却缩短 15%", "#77dfff", "风", 6],
    ["charge", "聚气", "每次命中额外回复\n0.12 格能量", "#c7a6ff", "气", 5],
    ["armor", "金钟罩", "受到的伤害降低 15%", "#ffda81", "盾", 5],
    ["leech", "回春", "每次击杀回复\n3% 最大生命", "#7ce8b0", "愈", 4],
    ["crit", "会心", "暴击率 +15%\n暴击造成双倍伤害", "#ff98bc", "锋", 6],
    ["execute","追猎","对生命低于 35% 的敌人\n伤害 +35%","#ff908d","猎",4],
    ["duel","破军","对精英与首领\n伤害 +24%","#ffcc7a","破",4],
    ["rhythm","四重奏","每第 4 次命中\n额外造成 85% 伤害","#83ddff","奏",4],
    ["burst","蓄势","能量至少 2 格时\n伤害 +22%","#a7a4ff","蓄",4],
    ["shield","护身符","每层抵挡 1 次伤害","#7adffd","护",3],
    ["feast","补给站","进入新楼层时\n回复 8% 最大生命","#8ce7a9","补",3],
    ["flow","回响","释放大招时减少\nU、I 冷却 2 秒","#e6adff","响",3],
    ["frost","寒霜","暴击冻结小怪 0.45 秒\n叠加延长冻结时间","#acf2ff","霜",2],
    ["rage", "背水", "半血以下时\n伤害 +60%", "#ff9d67", "焰"],
  ];
  floor = 1;
  hits = 0;
  rerolls = 2;
  ranks = {};
  offers = [];
  kills = 0;
  get boss() { return this.floor % 5 === 0; }
  get elite() { return this.floor % 5 === 3; }
  get count() { return Math.min(9, 3 + Math.floor(this.floor / 2)); }
  get build() {
    return TowerRun.perks.filter(([key]) => this.ranks[key])
      .map(([key,name]) => name + " ×" + this.ranks[key]).join("　") || "清层后可选强化";
  }
  stats(boss) {
    const n = this.floor - 1;
    const base = window.PIG_DATA.formulas[boss ? "bossStats" : "enemyStats"](0);
    return {
      hp: Math.round(base.hp * (0.62 + n * 0.24 + n*n*0.012) * (boss ? 1 + Math.max(0,n-14)*0.011 : 1 + Math.min(0.35,n*0.012))),
      ack: base.ack * (1 + n * 0.42 + n*n*0.006),
      fang: base.fang * (1 + n * 0.07)
    };
  }
  apply(p, save) {
    p.hpMax = Math.round(save.hpMax * (1 + (this.ranks.heart || 0) * 0.25));
    p.shields ??= this.ranks.shield || 0;
    p.ack = save.ack * (1 + (this.ranks.power || 0) * 0.25);
  }
  healOnKill(p) {
    if (this.ranks.leech) p.hp = Math.min(p.hpMax, p.hp + Math.ceil(p.hpMax * 0.03 * this.ranks.leech));
  }
  damage(p, dmg, target) {
    const crit = Math.random() < (this.ranks.crit || 0) * 0.15;
    const rage = p.hp < p.hpMax / 2 ? (this.ranks.rage || 0) * 0.6 : 0;
    const r=this.ranks;
    this.hits++;
    const boss=target.id==="boss_lajiang";
    if (crit && r.frost && !boss) target.stunTimer=Math.max(target.stunTimer,0.45*r.frost);
    const bonus=rage + (target.hp<0.35*target.maxHp ? (r.execute||0)*0.35 : 0)
      + (boss||target.elite ? (r.duel||0)*0.24 : 0)
      + (this.hits%4===0 ? (r.rhythm||0)*0.85 : 0)
      + (p.mp>=2 ? (r.burst||0)*0.22 : 0);
    return Math.round(dmg * (crit ? 2 : 1) * (1 + bonus));
  }
  draft(game) {
    const w = game.world, save = game.getCharSave();
    if (game.tower !== this || w.stageCleared || w.player.hp <= 0) return;
    game.paused = true;
    game._releaseInputs();
    document.getElementById("bossBarWrap").classList.remove("visible");
    document.getElementById("toast").classList.remove("show");
    w.stageCleared = true;
    this.kills += w.huntCount + Number(this.boss);
    w.drops.length = 0;
    save.towerBest = Math.max(save.towerBest || 0, this.floor);

    game.saveNow(true);
    game.audio.sfx("clear");
    if(this.boss) this.rerolls++;
    const next = this.floor + 1;
    document.getElementById("draftProgress").textContent = `通过 ${this.floor} 层 · 击杀 ${this.kills} · HP ${Math.ceil(w.player.hp)}/${w.player.hpMax}`;
    document.getElementById("draftNext").textContent = `下一层 · ${next%5===0 ? "首领" : next%5===3 ? "精英" : "围攻"}`;
    this.roll(game);
  }
  roll(game) {
    if (game.tower !== this || !game.world.stageCleared || !game.paused) return;
    const pool = TowerRun.perks.filter(([key,,,,,limit]) => (!limit || (this.ranks[key] || 0) < limit)
      && (key!=="frost" || this.ranks.crit));
    const canRefresh=pool.length>3;
    const fresh=pool.filter(perk=>!this.offers.includes(perk));
    // Exhaust new choices first, including when only one or two remain.
    const repeat=pool.filter(perk=>this.offers.includes(perk));
    const offers=this.offers=Array.from({length:3}, () => {
      const choices=fresh.length ? fresh : repeat;
      return choices.splice(Math.floor(Math.random()*choices.length),1)[0];
    });
    const refresh=document.getElementById("reroll");
    refresh.disabled=this.rerolls<=0 || !canRefresh;
    refresh.textContent=canRefresh ? "刷新 · 剩 "+this.rerolls+" 次" : "已列出全部强化";
    refresh.onclick=()=>{
      if (!canRefresh || !this.rerolls || this.offers!==offers || game.tower!==this) return;
      this.rerolls--;
      this.roll(game);
    };
    document.getElementById("draftBuild").textContent=Object.keys(this.ranks).length ? this.build : "";
    const cards = document.getElementById("draftCards");
    cards.replaceChildren();
    this.offers.forEach(([key,name,desc,color,icon],i) => {
      const b = document.createElement("button");
      b.style.setProperty("--accent",color);
      b.innerHTML = `<kbd>${i+1}</kbd><i>${icon}</i><strong>${name}</strong><span>${desc}</span><small>升至 Lv.${(this.ranks[key]||0)+1}</small>`;
      b.onclick = () => { if(this.offers===offers)this.pick(game,i); };
      cards.append(b);
    });
    document.getElementById("draft").hidden = false;
    document.getElementById("hudLayer").inert = true;
    game._focusResult(cards.firstChild);
  }
  pick(game,i) {
    if (!this.offers[i] || game.tower !== this || !game.world.stageCleared || !game.paused) return;
    const [key,name] = this.offers[i];
    this.offers = [];
    this.ranks[key] = (this.ranks[key] || 0) + 1;
    this.floor++;
    this.hits=0;
    game.setScene("Game");
    game.showToast(`${name} +1 · ${this.boss ? "首领来袭" : this.elite ? "精英突袭" : "第 " + this.floor + " 层"}`);
  }
}
