// 食物小怪专属弹体、拖尾与香肠冲锋特效（原版饺子肉丸保留由主控绘制）
const MobAttacks = (() => {
  // 预编译静态 Path2D，避免逐帧重复解析路径字符串
  const P = {
    // 1. 香肠飞轮（runner）
    runnerGrill: new Path2D("M-7 -9L-1 8M2 -10L8 7"),

    // 2. 蘑菇孢子炸弹（lob）
    lobCap: new Path2D("M-19 2C-22 -12 -10 -22 1 -22C13 -22 22 -11 19 2Q0 7 -19 2Z"),
    lobStem: new Path2D("M-9 2Q-11 12 -6 17Q0 20 7 17Q11 12 9 2Z"),

    // 3. 胡萝卜狙击箭（sniper）
    sniperLeaf: new Path2D("M-16 0Q-29 -13 -35 -9Q-28 -2 -22 0Q-31 -4 -37 1Q-29 4 -22 2Q-29 8 -34 11Q-23 11 -16 1Z"),
    sniperBody: new Path2D("M-18 -8Q-21 0 -18 8L24 2Q31 0 24 -2Z"),
    sniperShade: new Path2D("M-18 2L24 0.5L24 2L-18 8Q-20 5 -18 2Z"),
    sniperRidges: new Path2D("M-10 -6.5L-9 -1.5M-1 -5.2L0 0.2M8 -3.6L9 0.5M-5 2.5L-4 5.5M5 1.5L6 3.8"),
    sniperTip: new Path2D("M14 -3.2L29 0L14 3.2L18 0Z"),

    // 4. 豌豆弹（fan）
    fanLeaf: new Path2D("M-13 0Q-21 -8 -26 -4Q-22 1 -15 1Q-22 3 -24 8Q-17 8 -13 1Z"),

    // 5. 饭团盾波（guard）
    guardWave: new Path2D("M6 -25Q29 -12 29 0Q29 12 6 25Q17 11 17 0Q17 -11 6 -25Z"),
    guardRim: new Path2D("M9 -22Q26 -10 26 0Q26 10 9 22"),
    guardBody: new Path2D("M-20 12L-5 -16Q0 -23 5 -16L17 12Q20 18 11 18H-14Q-23 18 -20 12Z"),
    guardNori: new Path2D("M-10 5Q-1 2 8 5L10 18H-12Z"),
    guardGem: new Path2D("M-1 6L4 11.5L-1 16.5L-6 11.5Z"),

    // 6. 香肠冲锋特效（rush，单位同 MobArt: h / 100）
    rushGhost: new Path2D("M-46 -18C-42 -42 8 -46 34 -19C56 5 36 34 12 24Q-4 8 -30 12Q-52 12 -46 -18Z"),
    rushConeOuter: new Path2D("M22 -96Q86 -52 24 -8Q62 -52 22 -96Z"),
    rushConeInner: new Path2D("M32 -84Q78 -52 34 -20Q60 -52 32 -84Z"),
  };

  function drawRunner(ctx, time, tailGrow, spinDir) {
    // 绯红头带热浪拖尾 + 跳动火星
    const baseAlpha = ctx.globalAlpha;
    const wave = Math.sin(time * 28) * 3.5;
    ctx.globalAlpha = baseAlpha * 0.85;
    ctx.fillStyle = "#f94d55";
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.quadraticCurveTo(-28 * tailGrow, -13 + wave, -52 * tailGrow, -4 - wave * 0.6);
    ctx.lineTo(-64 * tailGrow, wave * 0.4);
    ctx.lineTo(-48 * tailGrow, 6 + wave * 0.5);
    ctx.quadraticCurveTo(-26 * tailGrow, 11 - wave * 0.5, -8, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffae76";
    ctx.beginPath();
    ctx.moveTo(-6, -3);
    ctx.lineTo(-44 * tailGrow, wave * 0.35);
    ctx.lineTo(-6, 3);
    ctx.closePath();
    ctx.fill();

    // 3 颗热油火星
    for (let i = 0; i < 3; i++) {
      const ph = ((time * 9 + i * 0.33) % 1);
      const sx = -(16 + ph * 46 * tailGrow);
      const sy = Math.sin(time * 22 + i * 2.4) * (6 + ph * 8);
      const sr = (3.4 - ph * 2.2);
      ctx.fillStyle = i === 1 ? "#ffe066" : "#ff6b4a";
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 旋转烤肠切片本体（复用当前坐标系直接旋转，无需嵌套 save/restore）
    ctx.globalAlpha = baseAlpha;
    ctx.rotate(time * 15 * spinDir);

    // 深红肠衣外环
    ctx.fillStyle = "#c8463e";
    ctx.strokeStyle = "#8a292f";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 暖橘烤肉断面
    ctx.fillStyle = "#ffae76";
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // 下半明暗分层
    ctx.fillStyle = "#e67058";
    ctx.beginPath();
    ctx.ellipse(1.5, 2.2, 12.5, 8.2, 0, 0.15, Math.PI - 0.15);
    ctx.fill();

    // 焦香烤痕
    ctx.strokeStyle = "#b54233";
    ctx.lineWidth = 2.8;
    ctx.stroke(P.runnerGrill);

    // 脂肪高光点
    ctx.fillStyle = "#fff2d6";
    ctx.beginPath();
    ctx.arc(-6, -3.5, 2.3, 0, Math.PI * 2);
    ctx.arc(5.5, -4, 1.8, 0, Math.PI * 2);
    ctx.arc(-1, 5.5, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLob(ctx, time, tailGrow, spinDir) {
    // 抛物线孢子烟团拖尾
    const baseAlpha = ctx.globalAlpha;
    for (let i = 0; i < 4; i++) {
      const k = i / 3;
      const puffX = -(16 + i * 14 * tailGrow);
      const puffY = Math.sin(time * 12 + i * 1.9) * (3 + k * 5);
      const r = (9.5 - i * 1.6) * (0.85 + 0.15 * Math.sin(time * 16 + i));
      ctx.globalAlpha = baseAlpha * (0.56 - k * 0.36);
      ctx.fillStyle = i % 2 === 0 ? "#f3c593" : "#ffb481";
      ctx.beginPath();
      ctx.arc(puffX, puffY, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 飘散亮孢子点
    ctx.globalAlpha = baseAlpha * 0.85;
    ctx.fillStyle = "#fff0ce";
    for (let i = 0; i < 3; i++) {
      const sx = -(20 + i * 16 * tailGrow);
      const sy = (i - 1) * 8 + Math.cos(time * 14 + i * 2) * 3;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 翻滚蘑菇孢子炸弹本体
    ctx.globalAlpha = baseAlpha;
    const pulse = 1 + Math.sin(time * 18) * 0.05;
    ctx.rotate(time * 8.5 * spinDir);
    ctx.scale(pulse, pulse);

    // 温暖外晕提示高伤害抛射物
    ctx.fillStyle = "rgba(255, 150, 96, 0.28)";
    ctx.beginPath();
    ctx.arc(0, -1, 24, 0, Math.PI * 2);
    ctx.fill();

    // 小菌蒂
    ctx.fillStyle = "#f2d2a2";
    ctx.strokeStyle = "#a67954";
    ctx.lineWidth = 2.4;
    ctx.fill(P.lobStem);
    ctx.stroke(P.lobStem);

    // 红伞孢子囊主体
    ctx.fillStyle = "#d94f56";
    ctx.strokeStyle = "#8a2b34";
    ctx.lineWidth = 2.8;
    ctx.fill(P.lobCap);
    ctx.stroke(P.lobCap);

    // 顶部亮红高光与孢子斑点
    ctx.fillStyle = "#ff9283";
    ctx.beginPath();
    ctx.ellipse(-2, -13, 12, 5.5, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fff0ce";
    ctx.beginPath();
    ctx.ellipse(-9, -8, 4.6, 3.4, -0.45, 0, Math.PI * 2);
    ctx.ellipse(7, -11, 4.0, 3.1, 0.3, 0, Math.PI * 2);
    ctx.ellipse(12, -2, 2.8, 3.3, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // 伞下菌褶亮边
    ctx.fillStyle = "#ffdcbd";
    ctx.beginPath();
    ctx.ellipse(0, 3, 14, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSniper(ctx, time, tailGrow) {
    // 细长高速青白音爆拖尾
    const baseAlpha = ctx.globalAlpha;
    const tailLen = 84 * tailGrow;
    ctx.globalAlpha = baseAlpha * 0.38;
    ctx.fillStyle = "#7ad0d6";
    ctx.beginPath();
    ctx.moveTo(10, -8);
    ctx.lineTo(-tailLen, 0);
    ctx.lineTo(10, 8);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = baseAlpha * 0.72;
    ctx.strokeStyle = "#ebffff";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-tailLen * 0.92, 0);
    ctx.moveTo(-10, -7);
    ctx.lineTo(-tailLen * 0.55, -10);
    ctx.moveTo(-10, 7);
    ctx.lineTo(-tailLen * 0.55, 10);
    ctx.stroke();

    // 胡萝卜绿叶尾羽
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = "#549d55";
    ctx.strokeStyle = "#3a7344";
    ctx.lineWidth = 2.2;
    ctx.fill(P.sniperLeaf);
    ctx.stroke(P.sniperLeaf);

    // 尖锐胡萝卜箭身
    ctx.fillStyle = "#ffae47";
    ctx.strokeStyle = "#a84c20";
    ctx.lineWidth = 2.5;
    ctx.fill(P.sniperBody);
    ctx.fillStyle = "#e8682c";
    ctx.fill(P.sniperShade);
    ctx.stroke(P.sniperBody);

    // 萝卜横纹
    ctx.strokeStyle = "#b84f1f";
    ctx.lineWidth = 2;
    ctx.stroke(P.sniperRidges);

    // 上缘高光条
    ctx.strokeStyle = "#ffe5a8";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(10, -2.5);
    ctx.stroke();

    // 瞄准镜青白穿甲尖头
    const glint = 0.85 + 0.15 * Math.sin(time * 32);
    ctx.globalAlpha = baseAlpha * glint;
    ctx.fillStyle = "#ebffff";
    ctx.strokeStyle = "#4fa8b5";
    ctx.lineWidth = 1.8;
    ctx.fill(P.sniperTip);
    ctx.stroke(P.sniperTip);
  }

  function drawFan(ctx, time, tailGrow) {
    // 轻盈嫩绿流线尾迹 + 露珠点
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * 0.45;
    ctx.fillStyle = "#a0d557";
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.lineTo(-42 * tailGrow, 0);
    ctx.lineTo(-8, 6);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = baseAlpha * 0.72;
    ctx.fillStyle = "#e3f7a8";
    ctx.beginPath();
    ctx.arc(-26 * tailGrow, -4.5, 2.3, 0, Math.PI * 2);
    ctx.arc(-34 * tailGrow, 3.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // 嫩绿小豆叶蒂
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = "#62ab48";
    ctx.strokeStyle = "#34743e";
    ctx.lineWidth = 1.8;
    ctx.fill(P.fanLeaf);
    ctx.stroke(P.fanLeaf);

    // 弹性微拉长的翠绿豌豆本体
    const wobble = Math.sin(time * 22) * 0.04;
    const rx = 15.5 * (1.06 + wobble);
    const ry = 13.5 * (0.96 - wobble);
    ctx.fillStyle = "#9bd654";
    ctx.strokeStyle = "#34743e";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // 底部柔和翠绿阴影月牙
    ctx.fillStyle = "#5ca33f";
    ctx.beginPath();
    ctx.ellipse(1, 2.6, rx * 0.86, ry * 0.74, 0, 0.12, Math.PI - 0.12);
    ctx.fill();

    // 轮廓描边
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 顶部亮绿与洁白高光
    ctx.fillStyle = "#d9f28d";
    ctx.beginPath();
    ctx.ellipse(-3, -4.5, 7.5, 4.2, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(-5.5, -5.5, 3.8, 2.0, -0.4, 0, Math.PI * 2);
    ctx.arc(3, -6.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGuard(ctx, time, tailGrow, flipY) {
    // 厚重青玉气流尾带 + 后退冲击弧 + 翻飞米粒
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * 0.34;
    ctx.fillStyle = "#66956b";
    ctx.beginPath();
    ctx.moveTo(4, -17);
    ctx.lineTo(-56 * tailGrow, -9);
    ctx.lineTo(-46 * tailGrow, 0);
    ctx.lineTo(-56 * tailGrow, 9);
    ctx.lineTo(4, 17);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = baseAlpha * 0.62;
    ctx.strokeStyle = "#b5fff3";
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 2; i++) {
      const ox = -(26 + i * 16) * tailGrow;
      const r = 16 - i * 3;
      ctx.beginPath();
      ctx.arc(ox, 0, r, -0.85, 0.85);
      ctx.stroke();
    }

    // 翻飞米粒
    ctx.globalAlpha = baseAlpha * 0.9;
    ctx.fillStyle = "#fffdf0";
    for (let i = 0; i < 3; i++) {
      const rx = -(22 + i * 14 * tailGrow);
      const ry = (i - 1) * 9 + Math.sin(time * 15 + i * 2) * 2.5;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 3.2, 1.8, 0.4 * (i - 1), 0, Math.PI * 2);
      ctx.fill();
    }

    // 保持饭团尖顶始终朝上，不因向左飞行倒置
    ctx.globalAlpha = baseAlpha;
    if (flipY) ctx.scale(1, -1);
    const tilt = Math.sin(time * 12) * 0.08;
    ctx.rotate(tilt);

    // 三角饭团本体
    ctx.fillStyle = "#fffdf0";
    ctx.strokeStyle = "#a68c72";
    ctx.lineWidth = 2.6;
    ctx.fill(P.guardBody);
    ctx.fillStyle = "#ecd7bc";
    ctx.beginPath();
    ctx.moveTo(-17, 9);
    ctx.quadraticCurveTo(0, 14, 15, 9);
    ctx.lineTo(13, 17);
    ctx.lineTo(-14, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke(P.guardBody);

    // 饭团海苔贴片与米粒点缀
    ctx.fillStyle = "#2b4d47";
    ctx.fill(P.guardNori);
    ctx.fillStyle = "#d7b998";
    ctx.beginPath();
    ctx.ellipse(-6, -5, 1.5, 2.7, 0.35, 0, Math.PI * 2);
    ctx.ellipse(4, -7, 1.5, 2.7, -0.3, 0, Math.PI * 2);
    ctx.ellipse(-9, 2, 1.5, 2.5, 0.5, 0, Math.PI * 2);
    ctx.fill();

    // 金色盾徽
    ctx.fillStyle = "#f2c770";
    ctx.strokeStyle = "#b56e35";
    ctx.lineWidth = 1.6;
    ctx.fill(P.guardGem);
    ctx.stroke(P.guardGem);

    // 前置青玉护盾月牙冲击波
    ctx.fillStyle = "#66956b";
    ctx.strokeStyle = "#254c47";
    ctx.lineWidth = 2.6;
    ctx.fill(P.guardWave);
    ctx.stroke(P.guardWave);

    ctx.strokeStyle = "#b5fff3";
    ctx.lineWidth = 3.2;
    ctx.stroke(P.guardRim);
  }

  function draw(ctx, proj, S, time) {
    if (!ctx || !proj) return false;
    const kind = proj.mobKind;
    if (kind !== "runner" && kind !== "lob" && kind !== "sniper" && kind !== "fan" && kind !== "guard") {
      return false;
    }

    const scale = S > 0 ? S : 1;
    const t = time || 0;
    const vx = proj.vx || 0;
    const vy = proj.vy || 0;
    // 归一化坐标转画布像素空间飞行角，避免 16:9 下箭矢/拖尾偏斜
    const aspect = ctx.canvas && ctx.canvas.height ? ctx.canvas.width / ctx.canvas.height : 16 / 9;
    const ang = vx || vy ? Math.atan2(vy, vx * aspect) : 0;

    const maxL = proj.maxLife > 0 ? proj.maxLife : 2.2;
    const life = proj.life != null ? proj.life : maxL;
    const age = Math.max(0, maxL - life);
    const pop = age < 0.08 ? 0.72 + 0.28 * (age / 0.08) : 1;
    const tailGrow = age < 0.14 ? 0.35 + 0.65 * (age / 0.14) : 1;
    const fade = life < 0.16 ? Math.max(0, life / 0.16) : 1;
    const spinDir = vx < 0 ? -1 : 1;

    ctx.save();
    ctx.globalAlpha *= fade;
    ctx.scale(scale * pop, scale * pop);
    ctx.rotate(ang);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (kind === "runner") {
      drawRunner(ctx, t, tailGrow, spinDir);
    } else if (kind === "lob") {
      drawLob(ctx, t, tailGrow, spinDir);
    } else if (kind === "sniper") {
      drawSniper(ctx, t, tailGrow);
    } else if (kind === "fan") {
      drawFan(ctx, t, tailGrow);
    } else {
      drawGuard(ctx, t, tailGrow, Math.cos(ang) < 0);
    }

    ctx.restore();
    return true;
  }

  function rush(ctx, e, x, y, h) {
    if (!ctx || !e || !(e.rush > 0) || e.dead || !(h > 0)) return;
    const dir = e.rushDir || e.facing || 1;
    const u = h / 100;
    const prog = Math.min(1, Math.max(0, e.rush / 0.36));
    const t = e.animTime || 0;
    const alpha = ctx.globalAlpha * Math.min(1, 0.35 + prog * 0.65);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir * u, u);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // 1. 身后两道渐隐香肠残影（错位在主体之后，避免遮挡表情）
    for (let i = 1; i >= 0; i--) {
      const ox = -(40 + i * 34);
      const oy = -52 + i * 2;
      ctx.globalAlpha = alpha * (0.28 - i * 0.11);
      ctx.fillStyle = i === 0 ? "#ff8c61" : "#f94d55";
      ctx.translate(ox, oy);
      ctx.fill(P.rushGhost);
      ctx.translate(-ox, -oy);
    }

    // 2. 忍者红头带烈焰彩带拖尾
    const w1 = Math.sin(t * 36) * 7;
    const w2 = Math.cos(t * 32) * 6;
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = "#f94d55";
    ctx.beginPath();
    ctx.moveTo(-36, -64);
    ctx.quadraticCurveTo(-82, -74 + w1, -138, -62 - w2 * 0.6);
    ctx.lineTo(-120, -54 + w2 * 0.5);
    ctx.lineTo(-144, -46 + w1 * 0.6);
    ctx.quadraticCurveTo(-88, -44 - w1 * 0.4, -36, -48);
    ctx.closePath();
    ctx.fill();

    // 暖橘内焰条纹
    ctx.globalAlpha = alpha * 0.72;
    ctx.fillStyle = "#ffd27d";
    ctx.beginPath();
    ctx.moveTo(-36, -58);
    ctx.quadraticCurveTo(-76, -63 + w1 * 0.7, -112, -55);
    ctx.quadraticCurveTo(-74, -50 - w2 * 0.5, -36, -52);
    ctx.closePath();
    ctx.fill();

    // 3. 四道利落卡通速度线
    ctx.globalAlpha = alpha * 0.86;
    ctx.strokeStyle = "#fff4cf";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-42, -80); ctx.lineTo(-116 - w1, -80);
    ctx.moveTo(-48, -32); ctx.lineTo(-124 + w2, -32);
    ctx.moveTo(-32, -18); ctx.lineTo(-86 - w2, -18);
    ctx.stroke();

    ctx.strokeStyle = "#ffae76";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-54, -68); ctx.lineTo(-132 + w1, -68);
    ctx.stroke();

    // 4. 身前破风冲击锥（提示冲锋撞击范围）
    ctx.globalAlpha = alpha * 0.48;
    ctx.fillStyle = "#f94d55";
    ctx.fill(P.rushConeOuter);

    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = "#fff8df";
    ctx.strokeStyle = "#ff9b5e";
    ctx.lineWidth = 3.5;
    ctx.fill(P.rushConeInner);
    ctx.stroke(P.rushConeInner);

    // 5. 脚底摩擦烟尘与迸溅火星
    for (let i = 0; i < 3; i++) {
      const ph = (t * 8 + i * 0.33) % 1;
      const dx = -14 - ph * 64;
      const dy = -5 - ph * 14;
      const dr = (10 - ph * 5.5);
      ctx.globalAlpha = alpha * (0.68 - ph * 0.5);
      ctx.fillStyle = i === 0 ? "#fff0ce" : "#f3c593";
      ctx.beginPath();
      ctx.ellipse(dx, dy, dr * 1.25, dr * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = alpha * 0.92;
    for (let i = 0; i < 4; i++) {
      const ph = (t * 11 + i * 0.25) % 1;
      const sx = -8 - ph * 58;
      const sy = -6 - Math.sin(ph * Math.PI) * (16 + (i % 2) * 12);
      ctx.fillStyle = i % 2 === 0 ? "#ffe066" : "#ff582d";
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6 - ph * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  return { draw, rush };
})();
