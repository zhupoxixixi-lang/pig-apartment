// 《猪猪公寓》Web 移植版 - 核心角色、技能、关卡与公式数据
// 所有初始数值与成长公式提取自原版 APK (zzgy_v2.6.2.apk) 的 Assembly-CSharp.dll 与 level4 场景数据

window.PIG_DATA = {
  version: "Web v21 (基于原版 v2.6.2)",

  // 8 位猪猪角色完整配置 (源自 level4 PlayerGrow / PlayerBehavior / SkillManager)
  characters: [
    {
      id: "ZYF",
      name: "猪一飞",
      title: "武神学霸",
      quote: "大家好，我是非非非、非常美丽的猪一飞！",
      role: "全屏剑圣",
      color: "#ff5c7a",
      renderType: "rig",
      nativeFacing: 1, // GroundMovement: 向右为 +0.1
      card: "card_ZYF",
      cutin: "cutin_ZYF",
      stats: { hpMax: 300, hpBase: 1.2, ack: 3, ackBase: 1.1, fang: 5, fangBase: 1.0, speed: 1.0, jumpForce: 3.0 },
      skills: {
        J: { name: "剑气斩", short: "剑气斩", mult: 2.0, cd: 0.25, dur: 0.25, mp: 0, range: 0.14, desc: "挥舞宝剑快速斩击前方敌人" },
        U: { name: "旋风斩", short: "旋风斩", mult: 10.0, cd: 1.2, dur: 0.66, mp: 1, range: 0.20, desc: "高倍率近战连斩，击退周围敌人" },
        I: { name: "裂地突刺", short: "裂地刺", mult: 8.0, cd: 2.0, dur: 0.50, mp: 1, range: 0.24, dash: true, desc: "向前突进挥斩并短暂无敌" },
        O: { name: "弹一闪", short: "弹一闪", mult: 10.0, cd: 10.0, dur: 1.6, mp: 3, range: 1.0, screenClear: true, desc: "消耗3格能量，释放原版弹一闪全屏爆发！" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZXX",
      name: "猪小咸",
      title: "好猪头就是我",
      quote: "好猪头就是我，我就是猪小咸！",
      role: "控场弹幕",
      color: "#4a90e2",
      renderType: "rig",
      nativeFacing: 1,
      card: "card_ZXX",
      cutin: "cutin_ZXX",
      stats: { hpMax: 200, hpBase: 1.2, ack: 3, ackBase: 1.05, fang: 5, fangBase: 0.9, speed: 1.0, jumpForce: 3.0 },
      skills: {
        J: { name: "贱人拍击", short: "拍击", mult: 3.0, cd: 0.30, dur: 0.30, mp: 0, range: 0.13, desc: "滑稽近战拍打" },
        U: { name: "长嗝冲击", short: "长嗝波", mult: 4.0, cd: 1.8, dur: 0.72, mp: 1, range: 0.28, knockback: 2.4, projectile: "burp", desc: "标志性打嗝声波，击退前方所有敌人" },
        I: { name: "滑步挑衅", short: "滑步", mult: 5.0, cd: 2.2, dur: 0.75, mp: 1, range: 0.22, stun: 1.5, desc: "花式扭动造成小范围眩晕" },
        O: { name: "眉毛舞", short: "眉毛舞", mult: 6.0, cd: 10.0, dur: 2.0, mp: 3, range: 1.0, stun: 3.0, clearBullets: true, desc: "全屏眉毛舞！清除所有弹幕并眩晕全场敌人3秒" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZYD",
      name: "猪益达",
      title: "最有种的律师猪",
      quote: "我是猪益达，全公寓最有种的猪！",
      role: "法典回旋",
      color: "#f5a623",
      renderType: "sheet",
      nativeFacing: 1,
      card: "card_ZYD",
      cutin: "cutin_ZYD",
      danmu: "danmu_ZYD",
      stats: { hpMax: 270, hpBase: 1.1, ack: 5, ackBase: 1.5, fang: 5, fangBase: 1.2, speed: 1.0, jumpForce: 3.0 },
      skills: {
        J: { name: "律政拳击", short: "律政拳", mult: 3.0, cd: 0.25, dur: 0.25, mp: 0, range: 0.14, desc: "快速近身出拳" },
        U: { name: "法典投掷", short: "回旋典", mult: 5.0, cd: 2.4, dur: 0.42, mp: 1, range: 0.45, projectile: "zyd_wuqi", desc: "远程丢出法律法典穿透敌人并飞回" },
        I: { name: "抗议冲击", short: "抗议!", mult: 6.5, cd: 2.2, dur: 0.46, mp: 1, range: 0.24, stun: 1.0, dash: true, desc: "嘴炮突进打击前方敌人" },
        O: { name: "律政先锋", short: "律政法", mult: 8.0, cd: 10.0, dur: 2.2, mp: 3, range: 0.9, projectileBurst: "zyd_wuqi", desc: "弹出律政先锋弹幕，向四周狂射法典弹幕并砸下法槌！" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZXB",
      name: "猪小布",
      title: "浪里小白猪",
      quote: "马中赤兔，猪中小布！",
      role: "吕布变身",
      color: "#e63946",
      renderType: "sheet",
      nativeFacing: 1,
      card: "card_ZXB",
      cutin: "cutin_ZXB",
      hasLvbuMode: true,
      stats: { hpMax: 270, hpBase: 1.1, ack: 5, ackBase: 1.2, fang: 5, fangBase: 1.0, speed: 0.85, jumpForce: 3.0 },
      skills: {
        J: { name: "扫把/方天戟", short: "扫把戟", mult: 2.5, cd: 0.30, dur: 0.32, mp: 0, range: 0.16, desc: "常态挥扫把，吕布形态挥方天画戟（伤害×1.5）" },
        U: { name: "策马连斩", short: "三连斩", mult: 4.5, cd: 1.4, dur: 0.52, mp: 1, range: 0.24, desc: "三段急速突刺连招，吕布形态追加火浪" },
        I: { name: "残影瞬步", short: "残影步", mult: 0, cd: 1.0, dur: 0.25, mp: 0, isDash: true, dashSpeed: 3.5, desc: "原版专属残影冲刺（ShadowPool），无消耗快速位移" },
        O: { name: "吕布无双", short: "吕布!", mult: 6.0, cd: 18.0, dur: 15.0, mp: 3, isTransform: true, desc: "变身战神吕布15秒！全伤害×1.5并解锁L键无双终结技" },
        L: { name: "无双终结斩", short: "无双斩", mult: 12.0, cd: 5.0, dur: 2.8, mp: 0, lvbuOnly: true, range: 0.36, desc: "吕布形态专属终结连斩（还原79帧Lvbu_superHunt）" },
      },
      icons: { J: "btn_zxb_sk1", U: "btn_zxb_sk1", I: "btn_zxb_sk2", O: "btn_zxb_ult", L: "btn_zxb_ult" },
    },
    {
      id: "ZDL",
      name: "猪大力",
      title: "天才科学少女",
      quote: "科学就是力量！看我的挖掘机！",
      role: "挖掘机召唤",
      color: "#ff7b54",
      renderType: "sheet",
      nativeFacing: -1, // GroundMovement: 向右为 -0.1
      card: "card_ZDL",
      cutin: "cutin_ZDL",
      stats: { hpMax: 280, hpBase: 1.2, ack: 5, ackBase: 1.4, fang: 5, fangBase: 1.3, speed: 1.0, jumpForce: 3.0 },
      skills: {
        J: { name: "科研连击", short: "科研击", mult: 3.0, cd: 0.36, dur: 0.55, mp: 0, range: 0.16, desc: "精准动作连打" },
        U: { name: "科学爆破", short: "离子球", mult: 6.0, cd: 2.6, dur: 0.85, mp: 1, range: 0.42, projectile: "plasma", desc: "抛出等离子能量球引发范围爆破" },
        I: { name: "超频疾斩", short: "激光束", mult: 7.0, cd: 2.8, dur: 0.72, mp: 1, range: 0.50, dash: true, desc: "瞬发高压激光电弧光束切割敌人" },
        O: { name: "科学就是力量", short: "挖掘机", mult: 8.0, cd: 10.0, dur: 3.56, mp: 3, summonExcavator: true, desc: "浮空召唤原版挖掘机轰炸碾压全场5秒！" },
      },
      icons: { J: "btn_zdl_atk", U: "btn_zdl_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZGL",
      name: "猪咖喱",
      title: "逛吃逛吃美少女",
      quote: "我的人生就像一列火车，逛吃，逛吃！",
      role: "弹跳爆破",
      color: "#d97706",
      renderType: "rig",
      nativeFacing: -1, // GroundMovement: 向右为 -0.1
      card: "card_ZGL",
      cutin: null,
      stats: { hpMax: 230, hpBase: 1.2, ack: 3, ackBase: 1.1, fang: 5, fangBase: 0.95, speed: 1.05, jumpForce: 3.05 },
      skills: {
        J: { name: "吃货拍击", short: "重拍", mult: 4.0, cd: 0.34, dur: 0.42, mp: 0, range: 0.15, desc: "高基础倍率近战打击" },
        U: { name: "大力丸投掷", short: "弹跳丸", mult: 5.5, cd: 1.5, dur: 0.58, mp: 1, range: 0.48, projectile: "power", desc: "扔出大颗大力丸弹跳爆破敌人" },
        I: { name: "逛吃冲锋", short: "火车冲", mult: 6.0, cd: 2.0, dur: 0.62, mp: 1, range: 0.24, dash: true, desc: "火车般喷蒸汽向前冲撞击飞敌人" },
        O: { name: "美食狂欢", short: "流星雨", mult: 9.0, cd: 10.0, dur: 1.8, mp: 3, range: 0.9, projectileBurst: "power", healPct: 0.2, desc: "召唤大力丸流星雨轰炸并回复20%生命值" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZDC",
      name: "猪貂蝉",
      title: "公寓颜值担当",
      quote: "猪小布，你要去哪里浪！一口盐汽水喷死你！",
      role: "盐汽水洪流",
      color: "#ec4899",
      renderType: "sheet",
      nativeFacing: 1,
      card: "card_ZDC",
      cutin: null,
      stats: { hpMax: 180, hpBase: 1.2, ack: 5, ackBase: 1.1, fang: 5, fangBase: 1.3, speed: 1.05, jumpForce: 3.05 },
      skills: {
        J: { name: "粉拳出击", short: "粉拳", mult: 3.0, cd: 0.25, dur: 0.25, mp: 0, range: 0.14, desc: "轻快近战连击" },
        U: { name: "盐汽水喷射", short: "水柱", mult: 5.0, cd: 1.6, dur: 0.50, mp: 1, range: 0.36, knockback: 2.0, desc: "喷出高压盐汽水水柱击退敌人" },
        I: { name: "闪避步", short: "花瓣步", mult: 4.0, cd: 1.6, dur: 0.32, mp: 1, range: 0.20, dash: true, desc: "无敌樱花瞬步反击" },
        O: { name: "一口盐汽水喷死你", short: "盐汽水", mult: 9.5, cd: 10.0, dur: 1.4, mp: 3, range: 0.95, knockback: 3.0, desc: "超高压盐汽水洪流横扫全屏！" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
    {
      id: "ZSQ",
      name: "猪神奇",
      title: "功夫隐藏角色",
      quote: "武林高手猪神奇参上！（原版锁定，Web版解禁！）",
      role: "瞬移功夫",
      color: "#8b5cf6",
      renderType: "sheet",
      nativeFacing: -1, // GroundMovement: 向右为 -0.1
      card: "card_ZSQ",
      cutin: null,
      stats: { hpMax: 280, hpBase: 1.2, ack: 5, ackBase: 1.4, fang: 5, fangBase: 1.3, speed: 1.05, jumpForce: 3.1 },
      skills: {
        J: { name: "飞踢突袭", short: "飞踢", mult: 3.5, cd: 0.28, dur: 0.28, mp: 0, range: 0.18, dash: true, anim: "kick", desc: "还原原版 zsq_flying_kick，附带位移飞踢" },
        U: { name: "扫堂腿", short: "扫堂腿", mult: 5.5, cd: 1.5, dur: 0.38, mp: 1, range: 0.24, anim: "sweep", desc: "还原原版 zsq_sweep_leg，地面旋风横扫" },
        I: { name: "极速下砸", short: "极速砸", mult: 6.5, cd: 1.8, dur: 0.52, mp: 1, range: 0.26, slamDown: true, anim: "down", desc: "还原原版 QuickDown，从空中高速下砸震击！" },
        O: { name: "猪神奇暴走连踢", short: "暴走踢", mult: 12.0, cd: 10.0, dur: 1.6, mp: 3, range: 0.85, screenClear: true, selfRisk: true, desc: "瞬移5段暴走连踢（致敬剧中暴走梗，自身扣除10%血量）" },
      },
      icons: { J: "btn_sk1", U: "btn_sk1", I: "btn_sk2", O: "btn_ult" },
    },
  ],

  // 5 张原版关卡地图 (MapChoose.Level1..Level5 -> MapNum 0..4)
  stages: [
    {
      index: 0,
      mapKey: "map1",
      icon: "level1",
      name: "1 · 3601客厅",
      subtitle: "复式楼梯与沙发阳台，梦开始的地方",
      spawnPoints: [
        { x: 0.22, y: 0.40 }, { x: 0.46, y: 0.40 }, { x: 0.78, y: 0.34 },
        { x: 0.30, y: 0.82 }, { x: 0.72, y: 0.82 }, { x: 0.88, y: 0.82 },
      ],
      playerSpawn: { x: 0.14, y: 0.84 },
      bossSpawn: { x: 0.74, y: 0.84 },
    },
    {
      index: 1,
      mapKey: "map2",
      icon: "level2",
      name: "2 · 3602套房",
      subtitle: "阶梯平台交错，注意空中肉丸偷袭",
      spawnPoints: [
        { x: 0.15, y: 0.32 }, { x: 0.72, y: 0.32 }, { x: 0.48, y: 0.42 },
        { x: 0.26, y: 0.86 }, { x: 0.62, y: 0.86 }, { x: 0.86, y: 0.86 },
      ],
      playerSpawn: { x: 0.14, y: 0.86 },
      bossSpawn: { x: 0.75, y: 0.86 },
    },
    {
      index: 2,
      mapKey: "map3",
      icon: "level3",
      name: "3 · 温馨卧室",
      subtitle: "双层高台林立，善用二段跳拉开身位",
      spawnPoints: [
        { x: 0.14, y: 0.34 }, { x: 0.74, y: 0.18 }, { x: 0.48, y: 0.70 },
        { x: 0.25, y: 0.82 }, { x: 0.65, y: 0.82 }, { x: 0.86, y: 0.82 },
      ],
      playerSpawn: { x: 0.14, y: 0.82 },
      bossSpawn: { x: 0.75, y: 0.82 },
    },
    {
      index: 3,
      mapKey: "map4",
      icon: "level4",
      name: "4 · 书房露台",
      subtitle: "高空阶梯纵深拉满，辣酱魔王火力升级",
      spawnPoints: [
        { x: 0.16, y: 0.17 }, { x: 0.78, y: 0.34 }, { x: 0.45, y: 0.48 },
        { x: 0.22, y: 0.74 }, { x: 0.64, y: 0.74 }, { x: 0.86, y: 0.74 },
      ],
      playerSpawn: { x: 0.14, y: 0.74 },
      bossSpawn: { x: 0.75, y: 0.74 },
    },
    {
      index: 4,
      mapKey: "map5",
      icon: "level5",
      name: "5 · 辣椒山顶",
      subtitle: "终极对决！击败辣酱大魔王赢取金标老干妈",
      spawnPoints: [
        { x: 0.12, y: 0.38 }, { x: 0.66, y: 0.26 }, { x: 0.88, y: 0.48 },
        { x: 0.26, y: 0.76 }, { x: 0.58, y: 0.76 }, { x: 0.84, y: 0.76 },
      ],
      playerSpawn: { x: 0.14, y: 0.76 },
      bossSpawn: { x: 0.76, y: 0.76 },
    },
  ],

  // 严格还原 REA CIL 数值公式
  formulas: {
    enemyStats(mapNum) {
      const m = mapNum + 1;
      return {
        hp: Math.round(100 * m * 1.2),
        ack: +(6 * m * 1.4).toFixed(1),
        fang: +(7 * m * 1.1).toFixed(1),
      };
    },
    bossStats(mapNum) {
      const m = mapNum + 1;
      return {
        hp: Math.round(600 * m * 1.5),
        ack: +(15 * m * 1.4).toFixed(1),
        fang: +(10 * m * 1.2).toFixed(1),
      };
    },
    // 降低升级难度（原版 APK 公式为 power=(level+1)*10, money=(level+1)*25）
    upgradeCost(level) {
      return {
        power: 3 + level * 2,
        money: 10 + level * 8,
      };
    },
    // SkillManager.OnTriggerEnter2D 原版公式:
    // mult * Random.Range(ACK / ACK_base, ACK * ACK_base) / targetFang * 10
    calcPlayerDamage(mult, ack, ackBase, targetFang, isLvbuDazhao = false, rng = Math.random) {
      const lo = ack / ackBase;
      const hi = ack * ackBase;
      const roll = lo + (hi - lo) * rng();
      let dmg = (mult * roll / Math.max(0.5, targetFang)) * 10;
      if (isLvbuDazhao) dmg *= 1.5;
      return Math.max(1, Math.round(dmg));
    },
    // Fly.OnTriggerEnter2D 原版公式: enemyAck / playerFang * 8
    calcBulletDamage(enemyAck, playerFang) {
      return Math.max(1, Math.round((enemyAck / Math.max(1, playerFang)) * 8));
    },
  },
};
