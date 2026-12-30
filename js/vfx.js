// 《猪猪公寓》Web 移植版 - 独立 2D Canvas VFX 特效系统 (1080p 自适应比例)
(function () {
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function addEffect(world, fx) {
    if (!world.vfx) world.vfx = [];
    fx.layer = fx.layer || "front";
    fx.life = fx.life !== undefined ? fx.life : 0.35;
    fx.maxLife = fx.maxLife !== undefined ? fx.maxLife : fx.life;
    world.vfx.push(fx);
    return fx;
  }

  const PigVFX = {
    spawnSlashArc(world, opts) {
      return addEffect(world, {
        type: "slashArc",
        layer: opts.layer || "front",
        x: opts.x,
        y: opts.y,
        facing: opts.facing || 1,
        angle: opts.angle || 0,
        radius: opts.radius || 0.085,
        startAngle: opts.startAngle !== undefined ? opts.startAngle : -1.25,
        endAngle: opts.endAngle !== undefined ? opts.endAngle : 1.05,
        thickness: opts.thickness || 26,
        color: opts.color || "#ff5c7a",
        edgeColor: opts.edgeColor || "#ffcf5c",
        coreColor: opts.coreColor || "#ffffff",
        doubleSlash: Boolean(opts.doubleSlash),
        cross: Boolean(opts.cross),
        life: opts.life || 0.24,
        maxLife: opts.life || 0.24,
      });
    },

    spawnWhirlwind(world, opts) {
      return addEffect(world, {
        type: "whirlwind",
        layer: opts.layer || "front",
        x: opts.x,
        y: opts.y,
        followPlayer: Boolean(opts.followPlayer),
        radiusX: opts.radiusX || 0.11,
        radiusY: opts.radiusY || 0.06,
        height: opts.height || 0.14,
        rings: opts.rings || 3,
        spin: 0,
        spinSpeed: opts.spinSpeed || 20,
        color: opts.color || "#ff5c7a",
        edgeColor: opts.edgeColor || "#ffd56b",
        life: opts.life || 0.65,
        maxLife: opts.life || 0.65,
      });
    },

    spawnBeam(world, opts) {
      return addEffect(world, {
        type: opts.kind || "laserBeam", // lanceBeam | hydroBeam | laserBeam
        layer: opts.layer || "front",
        x: opts.x,
        y: opts.y,
        facing: opts.facing || 1,
        offsetX: opts.offsetX || 0,
        length: opts.length || 0.42,
        width: opts.width || 44,
        color: opts.color || "#3ad1ff",
        outerColor: opts.outerColor || "#ff7b54",
        followPlayer: Boolean(opts.followPlayer),
        offsetY: opts.offsetY !== undefined ? opts.offsetY : -0.075,
        seed: Math.random() * 100,
        life: opts.life || 0.35,
        maxLife: opts.life || 0.35,
      });
    },

    spawnGroundCrack(world, opts) {
      const shards = [];
      const count = opts.shards !== undefined ? opts.shards : 12;
      for (let i = 0; i < count; i++) {
        shards.push({
          dx: rand(-0.04, 0.04),
          dy: rand(-0.01, 0),
          vx: rand(-0.18, 0.18) * (opts.spread || 1),
          vy: rand(-0.48, -0.18),
          size: rand(6, 15),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-10, 10),
          color: i % 3 === 0 ? opts.color || "#ff9248" : "#6a5a6e",
        });
      }
      const cracks = [];
      const branchCount = 7;
      for (let i = 0; i < branchCount; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        cracks.push({
          dir,
          len: rand(0.05, opts.width || 0.14),
          kink: rand(-0.012, 0.012),
          w: rand(3, 6),
        });
      }
      return addEffect(world, {
        type: "groundCrack",
        layer: opts.layer || "back",
        x: opts.x,
        y: opts.y,
        color: opts.color || "#ff7b54",
        pillarHeight: opts.pillarHeight || 0.24,
        pillarWidth: opts.pillarWidth || 0.06,
        cracks,
        shards,
        life: opts.life || 0.55,
        maxLife: opts.life || 0.55,
      });
    },

    spawnSonicRing(world, opts) {
      return addEffect(world, {
        type: "sonicRing",
        layer: opts.layer || "front",
        x: opts.x,
        y: opts.y,
        facing: opts.facing || 1,
        fullCircle: Boolean(opts.fullCircle),
        startR: opts.startR || 18,
        endR: opts.endR || 180,
        rings: opts.rings || 2,
        color: opts.color || "#5ce1e6",
        life: opts.life || 0.42,
        maxLife: opts.life || 0.42,
      });
    },

    spawnComicPop(world, opts) {
      return addEffect(world, {
        type: "comicPop",
        layer: "front",
        x: opts.x,
        y: opts.y,
        text: opts.text || "啪!",
        color: opts.color || "#ffe066",
        stroke: opts.stroke || "#200b2d",
        bgColor: opts.bgColor || "#ff4d6d",
        scale: opts.scale || 1,
        tilt: rand(-0.18, 0.18),
        life: opts.life || 0.48,
        maxLife: opts.life || 0.48,
      });
    },

    spawnLightning(world, opts) {
      const x1 = opts.x1 !== undefined ? opts.x1 : opts.x;
      const y1 = opts.y1 !== undefined ? opts.y1 : 0.02;
      const x2 = opts.x2 !== undefined ? opts.x2 : opts.x;
      const y2 = opts.y2 !== undefined ? opts.y2 : opts.y;
      const segs = opts.segments || 11;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const j = i === 0 || i === segs ? 0 : rand(-0.032, 0.032) * (opts.jitter || 1);
        pts.push({
          x: x1 + (x2 - x1) * t + j,
          y: y1 + (y2 - y1) * t + j * 0.45,
        });
      }
      // 预生成 2 条闪电分叉支流，避免每帧乱闪
      const branches = [];
      for (let b = 0; b < 2; b++) {
        const idx = Math.floor(segs * (0.28 + b * 0.28));
        const origin = pts[idx] || pts[0];
        const bdir = b === 0 ? -1 : 1;
        branches.push([
          { x: origin.x, y: origin.y },
          { x: origin.x + bdir * rand(0.025, 0.055), y: origin.y + rand(0.05, 0.11) },
          { x: origin.x + bdir * rand(0.05, 0.09), y: origin.y + rand(0.11, 0.19) },
        ]);
      }
      return addEffect(world, {
        type: "lightning",
        followPlayer: !!opts.followPlayer,
        originX: world.player?.x, originY: world.player?.y,
        layer: opts.layer || "front",
        pts,
        branches,
        color: opts.color || "#ffd54f",
        coreColor: opts.coreColor || "#ffffff",
        width: opts.width || 11,
        pillar: Boolean(opts.pillar),
        life: opts.life || 0.26,
        maxLife: opts.life || 0.26,
      });
    },

    spawnScreenSlash(world, opts) {
      return addEffect(world, {
        type: "screenSlash",
        layer: "screen",
        x: opts.x !== undefined ? opts.x : 0.5,
        y: opts.y !== undefined ? opts.y : 0.5,
        angle: opts.angle !== undefined ? opts.angle : rand(-0.7, 0.7),
        length: opts.length || 1.35,
        thickness: opts.thickness || 18,
        color: opts.color || "#ff3b5c",
        edgeColor: opts.edgeColor || "#ffd54f",
        life: opts.life || 0.30,
        maxLife: opts.life || 0.30,
      });
    },

    spawnDiscoLight(world, opts) {
      const notes = [];
      const count = opts.notes !== undefined ? opts.notes : 8;
      for (let i = 0; i < count; i++) {
        notes.push({
          x: rand(0.1, 0.9),
          y: rand(0.35, 0.85),
          vx: rand(-0.04, 0.04),
          vy: rand(-0.18, -0.08),
          glyph: i % 2 === 0 ? "♪" : "♫",
          color: ["#ff5c8a", "#4cc9f0", "#ffe066", "#72efdd", "#c77dff"][i % 5],
          size: rand(22, 34),
        });
      }
      return addEffect(world, {
        type: "discoLight",
        layer: opts.layer || "screen",
        fullScreen: Boolean(opts.fullScreen),
        x: opts.x !== undefined ? opts.x : 0.5,
        y: opts.y !== undefined ? opts.y : 0.6,
        notes,
        phase: Math.random() * 6,
        life: opts.life || 1.6,
        maxLife: opts.life || 1.6,
      });
    },

    spawnGavelSlam(world, opts) {
      return addEffect(world, {
        type: "gavelSlam",
        layer: "front",
        x: opts.x,
        y: opts.y,
        facing: opts.facing || 1,
        scale: opts.scale || 1,
        color: opts.color || "#ffd166",
        impacted: false,
        life: opts.life || 0.72,
        maxLife: opts.life || 0.72,
      });
    },

    spawnFlash(world, color, alpha = 0.45, life = 0.18) {
      return addEffect(world, {
        type: "flash",
        layer: "screen",
        color,
        alpha,
        life,
        maxLife: life,
      });
    },

    spawnSteamPuff(world, x, y, count = 2, color = "rgba(255,255,255,0.85)") {
      for (let i = 0; i < count; i++) {
        addEffect(world, {
          type: "steamPuff",
          layer: "back",
          x: x + rand(-0.015, 0.015),
          y: y + rand(-0.015, 0.01),
          vx: rand(-0.05, 0.05),
          vy: rand(-0.18, -0.09),
          r0: rand(12, 22),
          r1: rand(34, 52),
          color,
          life: rand(0.45, 0.72),
          maxLife: 0.72,
        });
      }
    },

    spawnPetals(world, x, y, count = 8, color = "#ff85b3") {
      for (let i = 0; i < count; i++) {
        addEffect(world, {
          type: "petal",
          layer: "front",
          x: x + rand(-0.02, 0.02),
          y: y + rand(-0.04, 0.02),
          vx: rand(-0.22, 0.22),
          vy: rand(-0.20, 0.06),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-8, 8),
          size: rand(7, 13),
          color: i % 3 === 0 ? "#ffd6e7" : color,
          life: rand(0.45, 0.85),
          maxLife: 0.85,
        });
      }
    },

    spawnDust(world, x, y, count = 5, dir = 0) {
      for (let i = 0; i < count; i++) {
        addEffect(world, {
          type: "dust",
          layer: "back",
          x: x + rand(-0.015, 0.015),
          y: y - rand(0, 0.01),
          vx: dir * rand(0.05, 0.14) + rand(-0.06, 0.06),
          vy: rand(-0.09, -0.02),
          r0: rand(6, 12),
          r1: rand(18, 28),
          color: "rgba(235, 220, 200, 0.72)",
          life: rand(0.26, 0.44),
          maxLife: 0.44,
        });
      }
    },

    spawnFlame(world, x, y, count = 2, color = "#ff5a36") {
      for (let i = 0; i < count; i++) {
        addEffect(world, {
          type: "flame",
          layer: "back",
          x: x + rand(-0.028, 0.028),
          y: y + rand(-0.04, 0.01),
          vx: rand(-0.03, 0.03),
          vy: rand(-0.22, -0.10),
          size: rand(8, 16),
          color: i % 2 === 0 ? "#ffd166" : color,
          life: rand(0.28, 0.50),
          maxLife: 0.50,
        });
      }
    },

    spawnHitSparks(world, x, y, color = "#ffd56b", count = 10, dir = 0) {
      // 命中瞬爆光环 + 四角星闪
      addEffect(world, {
        type: "hitRing",
        layer: "front",
        x,
        y,
        color,
        r0: 8,
        r1: 58,
        life: 0.18,
        maxLife: 0.18,
      });
      for (let i = 0; i < count; i++) {
        const baseA = dir === 0 ? Math.random() * Math.PI * 2 : (dir > 0 ? 0 : Math.PI) + rand(-1.05, 1.05);
        const sp = rand(0.16, 0.48);
        addEffect(world, {
          type: "spark",
          layer: "front",
          x,
          y,
          vx: Math.cos(baseA) * sp,
          vy: Math.sin(baseA) * sp - 0.06,
          len: rand(16, 34),
          color: i % 3 === 0 ? "#ffffff" : color,
          life: rand(0.18, 0.34),
          maxLife: 0.34,
        });
      }
    },

    spawnStarBurst(world, x, y, color = "#ffe066", count = 6) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rand(-0.2, 0.2);
        const sp = rand(0.12, 0.26);
        addEffect(world, {
          type: "petal",
          layer: "front",
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          rot: a,
          vrot: rand(-10, 10),
          size: rand(6, 11),
          color,
          isStar: true,
          life: rand(0.28, 0.48),
          maxLife: 0.48,
        });
      }
    },

    update(world, dt) {
      if (!world.vfx) return;
      const p = world.player;
      for (let i = world.vfx.length - 1; i >= 0; i--) {
        const fx = world.vfx[i];
        fx.life -= dt;
        if (fx.life <= 0) {
          world.vfx.splice(i, 1);
          continue;
        }
        if (fx.followPlayer && p) {
          fx.x = p.x + (fx.offsetX || 0) * (fx.facing || 1);
          fx.y = fx.type === "whirlwind" ? p.y : p.y + (fx.offsetY || 0);
        }
        if (fx.type === "whirlwind") {
          fx.spin += fx.spinSpeed * dt;
        } else if (fx.type === "groundCrack") {
          for (const sh of fx.shards) {
            sh.dx += sh.vx * dt;
            sh.dy += sh.vy * dt;
            sh.vy += 1.45 * dt;
            sh.rot += sh.vrot * dt;
          }
        } else if (fx.type === "discoLight") {
          fx.phase += dt * 4;
          for (const n of fx.notes) {
            n.x += n.vx * dt;
            n.y += n.vy * dt;
            if (n.y < 0.08) n.y = 0.85;
          }
        } else if (fx.type === "steamPuff" || fx.type === "dust" || fx.type === "flame") {
          fx.x += fx.vx * dt;
          fx.y += fx.vy * dt;
          if (fx.type === "dust") fx.vx *= 0.94;
        } else if (fx.type === "petal") {
          fx.x += fx.vx * dt;
          fx.y += fx.vy * dt;
          fx.vy += (fx.isStar ? 0.35 : 0.16) * dt;
          fx.vx += Math.sin(world.time * 9 + fx.rot) * 0.02 * dt;
          fx.rot += fx.vrot * dt;
        } else if (fx.type === "spark") {
          fx.x += fx.vx * dt;
          fx.y += fx.vy * dt;
          fx.vx *= 0.92;
          fx.vy *= 0.92;
        }
      }
    },

    render(ctx, world, W, H, layer) {
      if (!world.vfx || !world.vfx.length) return;
      const S = H / 720;
      for (const fx of world.vfx) {
        if (fx.layer !== layer) continue;
        const t = 1 - fx.life / Math.max(0.001, fx.maxLife);
        const alpha = Math.max(0, Math.min(1, fx.life / Math.max(0.001, fx.maxLife)));
        switch (fx.type) {
          case "slashArc":
            this._drawSlashArc(ctx, fx, W, H, S, t, alpha);
            break;
          case "whirlwind":
            this._drawWhirlwind(ctx, fx, W, H, S, t, alpha);
            break;
          case "lanceBeam":
          case "hydroBeam":
          case "laserBeam":
            this._drawBeam(ctx, fx, W, H, S, t, alpha, world.time);
            break;
          case "groundCrack":
            this._drawGroundCrack(ctx, fx, W, H, S, t, alpha);
            break;
          case "sonicRing":
            this._drawSonicRing(ctx, fx, W, H, S, t, alpha);
            break;
          case "comicPop":
            this._drawComicPop(ctx, fx, W, H, S, t, alpha);
            break;
          case "lightning":
            this._drawLightning(ctx, fx, W, H, S, t, alpha);
            break;
          case "screenSlash":
            this._drawScreenSlash(ctx, fx, W, H, S, t, alpha);
            break;
          case "discoLight":
            this._drawDiscoLight(ctx, fx, W, H, S, t, alpha);
            break;
          case "gavelSlam":
            this._drawGavelSlam(ctx, fx, W, H, S, t, alpha);
            break;
          case "flash":
            ctx.save();
            ctx.globalAlpha = fx.alpha * alpha;
            ctx.fillStyle = fx.color;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
            break;
          case "steamPuff":
          case "dust": {
            const r = (fx.r0 + (fx.r1 - fx.r0) * t) * S;
            ctx.save();
            ctx.globalAlpha = alpha * 0.78;
            ctx.fillStyle = fx.color;
            ctx.beginPath();
            ctx.arc(fx.x * W, fx.y * H, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            break;
          }
          case "flame": {
            const sz = fx.size * S * (0.45 + 0.65 * alpha);
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = alpha * 0.92;
            const fg = ctx.createRadialGradient(fx.x * W, fx.y * H, 1, fx.x * W, fx.y * H, sz * 1.4);
            fg.addColorStop(0, "#ffffff");
            fg.addColorStop(0.35, fx.color);
            fg.addColorStop(1, "rgba(255, 60, 20, 0)");
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.ellipse(fx.x * W, fx.y * H, sz * 0.85, sz * 1.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            break;
          }
          case "hitRing": {
            const cx = fx.x * W;
            const cy = fx.y * H;
            const r = (fx.r0 + (fx.r1 - fx.r0) * Math.sqrt(t)) * S;
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = alpha * 0.95;
            ctx.strokeStyle = fx.color;
            ctx.lineWidth = Math.max(1.5 * S, 6 * alpha * S);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.stroke();
            // 中心四角十字星芒
            this._drawCrossFlare(ctx, cx, cy, r * 0.78, "#ffffff", fx.color, S);
            ctx.restore();
            break;
          }
          case "petal": {
            ctx.save();
            if (fx.isStar) ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = Math.min(1, alpha * 1.5);
            ctx.translate(fx.x * W, fx.y * H);
            ctx.rotate(fx.rot);
            ctx.fillStyle = fx.color;
            ctx.shadowColor = fx.color;
            ctx.shadowBlur = (fx.isStar ? 14 : 6) * S;
            if (fx.isStar) {
              this._drawStarPath(ctx, 0, 0, 4, fx.size * 1.35 * S, fx.size * 0.36 * S);
              ctx.fill();
              ctx.fillStyle = "#ffffff";
              this._drawStarPath(ctx, 0, 0, 4, fx.size * 0.65 * S, fx.size * 0.18 * S);
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.ellipse(0, 0, fx.size * S, fx.size * 0.52 * S, 0, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
            break;
          }
          case "spark": {
            const x = fx.x * W;
            const y = fx.y * H;
            const ang = Math.atan2(fx.vy, fx.vx);
            const len = fx.len * S * (0.35 + 0.65 * alpha);
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = Math.min(1, alpha * 1.7);
            ctx.strokeStyle = fx.color;
            ctx.shadowColor = fx.color;
            ctx.shadowBlur = 10 * S;
            ctx.lineWidth = 4.2 * S * alpha;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x - Math.cos(ang) * len, y - Math.sin(ang) * len);
            ctx.lineTo(x + Math.cos(ang) * len * 0.45, y + Math.sin(ang) * len * 0.45);
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.8 * S * alpha;
            ctx.stroke();
            ctx.restore();
            break;
          }
        }
      }
    },

    _drawCrossFlare(ctx, x, y, size, coreCol, glowCol, S) {
      ctx.save();
      ctx.translate(x, y);
      const rg = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 0.7);
      rg.addColorStop(0, coreCol);
      rg.addColorStop(0.45, glowCol);
      rg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = coreCol;
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(-size, 0);
        ctx.lineTo(0, -size * 0.14);
        ctx.lineTo(size, 0);
        ctx.lineTo(0, size * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    },

    _drawSlashArc(ctx, fx, W, H, S, t, alpha) {
      const r = fx.radius * W * (0.86 + t * 0.24);
      const drawCrescent = (ang, flipY) => {
        ctx.save();
        ctx.translate(fx.x * W, fx.y * H);
        ctx.scale(fx.facing, flipY ? -1 : 1);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.min(1, alpha * 1.7);

        const a0 = fx.startAngle;
        const a1 = fx.endAngle;
        const thick = fx.thickness * 1.45 * (1 - t * 0.42) * S;
        const steps = 16;

        // 渐变尖锐月牙刀光多边形（两头尖、中腹厚）
        const buildRibbon = (radius, width) => {
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const a = a0 + (a1 - a0) * u;
            const w = Math.sin(u * Math.PI) * width;
            const px = Math.cos(a) * (radius + w * 0.65);
            const py = Math.sin(a) * (radius + w * 0.65);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          for (let i = steps; i >= 0; i--) {
            const u = i / steps;
            const a = a0 + (a1 - a0) * u;
            const w = Math.sin(u * Math.PI) * width;
            const px = Math.cos(a) * Math.max(4, radius - w * 0.45);
            const py = Math.sin(a) * Math.max(4, radius - w * 0.45);
            ctx.lineTo(px, py);
          }
          ctx.closePath();
        };

        // 1. 外层霓虹辉光宽带
        ctx.fillStyle = fx.edgeColor;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 28 * S;
        buildRibbon(r * 0.96, thick * 1.15);
        ctx.fill();

        // 2. 主色炫光刃面
        ctx.fillStyle = fx.color;
        ctx.shadowBlur = 14 * S;
        buildRibbon(r * 1.02, thick * 0.78);
        ctx.fill();

        // 3. 白热锋刃核
        ctx.shadowBlur = 0;
        ctx.fillStyle = fx.coreColor;
        buildRibbon(r * 1.06, thick * 0.34);
        ctx.fill();

        // 4. 剑尖星芒闪光
        const tipA = a0 + (a1 - a0) * Math.min(0.95, 0.25 + t * 0.9);
        const tx = Math.cos(tipA) * r * 1.04;
        const ty = Math.sin(tipA) * r * 1.04;
        this._drawCrossFlare(ctx, tx, ty, 30 * S * alpha, "#ffffff", fx.edgeColor, S);

        ctx.restore();
      };

      drawCrescent(fx.angle, false);
      if (fx.doubleSlash) drawCrescent(fx.angle + 0.26, true);
      if (fx.cross) drawCrescent(fx.angle - 0.58, true);
    },

    _drawWhirlwind(ctx, fx, W, H, S, t, alpha) {
      const cx = fx.x * W;
      const cy = fx.y * H;
      const rx = fx.radiusX * W;
      const ry = fx.radiusY * H;
      const h = fx.height * H;
      const fade = Math.min(1, alpha * 2.2) * Math.min(1, t * 8 + 0.3);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade;

      // 地面炫光魔法风环
      const fg = ctx.createRadialGradient(cx, cy - 8 * S, 8 * S, cx, cy - 8 * S, rx * 1.35);
      fg.addColorStop(0, fx.edgeColor);
      fg.addColorStop(0.55, fx.color);
      fg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.globalAlpha = fade * 0.42;
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 8 * S, rx * 1.35, ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 龙卷风漏斗光柱核
      const vg = ctx.createLinearGradient(cx, cy, cx, cy - h * 1.15);
      vg.addColorStop(0, fx.color);
      vg.addColorStop(0.6, fx.edgeColor);
      vg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.globalAlpha = fade * 0.28;
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.45, cy);
      ctx.lineTo(cx - rx * 1.05, cy - h * 1.15);
      ctx.lineTo(cx + rx * 1.05, cy - h * 1.15);
      ctx.lineTo(cx + rx * 0.45, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 多层双螺旋狂风刀刃环
      for (let i = 0; i < fx.rings; i++) {
        const frac = i / Math.max(1, fx.rings - 1);
        const yOff = -h * (0.14 + frac * 0.88);
        const rrX = rx * (0.62 + frac * 0.62);
        const rrY = ry * (0.52 + frac * 0.42);
        const phase = fx.spin + i * 1.85;

        ctx.save();
        ctx.translate(cx, cy + yOff);
        ctx.strokeStyle = i % 2 === 0 ? fx.color : fx.edgeColor;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 22 * S;
        ctx.lineWidth = (13 - frac * 3.5) * S;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.ellipse(0, 0, rrX, rrY, 0, phase, phase + Math.PI * 1.4);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3.8 * S;
        ctx.beginPath();
        ctx.ellipse(0, 0, rrX * 0.96, rrY * 0.94, 0, phase + 0.2, phase + Math.PI * 1.1);
        ctx.stroke();

        // 旋风火星光点
        const sx = Math.cos(phase + 0.5) * rrX;
        const sy = Math.sin(phase + 0.5) * rrY;
        this._drawCrossFlare(ctx, sx, sy, 18 * S, "#ffffff", fx.edgeColor, S);
        ctx.restore();
      }
      ctx.restore();
    },

    _drawBeam(ctx, fx, W, H, S, t, alpha, worldTime) {
      const sx = fx.x * W;
      const sy = fx.y * H;
      const len = fx.length * W;
      const ex = sx + fx.facing * len;
      const pulse = 1 + Math.sin(worldTime * 52 + fx.seed) * 0.16;
      const w = fx.width * S * pulse * Math.min(1, alpha * 2.1);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, alpha * 2.2);

      if (fx.type === "hydroBeam") {
        // 超高压璀璨冰蓝盐汽水洪流
        ctx.strokeStyle = "rgba(24, 180, 255, 0.65)";
        ctx.shadowColor = "#38d9ff";
        ctx.shadowBlur = 34 * S;
        ctx.lineWidth = w * 1.55;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        ctx.strokeStyle = "#7cf6ff";
        ctx.lineWidth = w * 0.92;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = w * 0.38;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        // 沿水流疾驰的高压水波环与气泡
        for (let r = 0; r < 4; r++) {
          const rt = ((r / 4) + worldTime * 4.5) % 1;
          const rx = sx + fx.facing * len * rt;
          ctx.strokeStyle = "rgba(220, 252, 255, 0.85)";
          ctx.lineWidth = 3.5 * S;
          ctx.beginPath();
          ctx.ellipse(rx, sy, 10 * S, w * 0.72, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const bCount = Math.max(8, Math.floor(len / (36 * S)));
        for (let i = 0; i < bCount; i++) {
          const bt = ((i / bCount) + worldTime * 4.2) % 1;
          const bx = sx + fx.facing * len * bt;
          const by = sy + Math.sin(bt * 20 + worldTime * 24 + i) * w * 0.55;
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(bx, by, (3.5 + (i % 4) * 2.5) * S, 0, Math.PI * 2);
          ctx.fill();
        }
        this._drawCrossFlare(ctx, ex, sy, w * 1.15, "#ffffff", "#38d9ff", S);
      } else if (fx.type === "laserBeam") {
        // 高压电浆激光炮 + 双螺旋电弧 + 疾驰能量环
        ctx.strokeStyle = fx.outerColor;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 38 * S;
        ctx.lineWidth = w * 1.45;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        ctx.strokeStyle = fx.color;
        ctx.lineWidth = w * 0.78;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = w * 0.34;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, sy);
        ctx.stroke();

        for (let r = 0; r < 3; r++) {
          const rt = ((r / 3) + worldTime * 5.2) % 1;
          const rx = sx + fx.facing * len * rt;
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 3 * S;
          ctx.beginPath();
          ctx.ellipse(rx, sy, 8 * S, w * 0.82, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 双股反相闪电缠绕
        for (let strand = 0; strand < 2; strand++) {
          ctx.strokeStyle = strand === 0 ? "#e0fbff" : "#ffe066";
          ctx.lineWidth = (strand === 0 ? 3.5 : 2.5) * S;
          ctx.beginPath();
          const segs = 12;
          for (let i = 0; i <= segs; i++) {
            const p = i / segs;
            const ax = sx + fx.facing * len * p;
            const ay = sy + (i === 0 || i === segs ? 0 : Math.sin(worldTime * 68 + i * 2.5 + strand * Math.PI) * w * 0.85);
            if (i === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);
          }
          ctx.stroke();
        }
        this._drawCrossFlare(ctx, ex, sy, w * 1.25, "#ffffff", fx.color, S);
      } else {
        // lanceBeam：炽亮尖枪穿刺光锥 + 音爆环
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(fx.facing, 1);
        ctx.fillStyle = fx.color;
        ctx.shadowColor = fx.outerColor;
        ctx.shadowBlur = 30 * S;
        ctx.beginPath();
        ctx.moveTo(0, -w * 0.52);
        ctx.lineTo(len * 0.74, -w * 0.20);
        ctx.lineTo(len * 1.06, 0);
        ctx.lineTo(len * 0.74, w * 0.20);
        ctx.lineTo(0, w * 0.52);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -w * 0.22);
        ctx.lineTo(len * 0.94, 0);
        ctx.lineTo(0, w * 0.22);
        ctx.closePath();
        ctx.fill();

        // 2 道穿刺气爆环
        ctx.strokeStyle = fx.outerColor;
        ctx.lineWidth = 3.5 * S;
        ctx.beginPath();
        ctx.ellipse(len * 0.28, 0, 9 * S, w * 0.88, 0, 0, Math.PI * 2);
        ctx.ellipse(len * 0.58, 0, 7 * S, w * 0.60, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 炮口/枪口星芒爆发
      this._drawCrossFlare(ctx, sx, sy, w * 1.05, "#ffffff", fx.color, S);
      ctx.restore();
    },

    _drawGroundCrack(ctx, fx, W, H, S, t, alpha) {
      const cx = fx.x * W;
      const cy = fx.y * H;

      ctx.save();
      // 炽亮升腾能量光柱 + 地面冲击光环
      if (fx.pillarHeight > 0 && t < 0.78) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const pAlpha = Math.max(0, 1 - t / 0.78);
        const ph = fx.pillarHeight * H * Math.min(1, t * 7 + 0.25);
        const pw = fx.pillarWidth * W * (0.45 + 0.75 * pAlpha);
        const grad = ctx.createLinearGradient(cx, cy, cx, cy - ph);
        grad.addColorStop(0, fx.color);
        grad.addColorStop(0.5, "#ffffff");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = pAlpha * 0.9;
        ctx.fillStyle = grad;
        ctx.fillRect(cx - pw / 2, cy - ph, pw, ph);
        // 中心白热光柱
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(cx - pw * 0.2, cy - ph * 0.9, pw * 0.4, ph * 0.9);
        // 地面椭圆形扩散能量波
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = Math.max(2 * S, 8 * pAlpha * S);
        ctx.beginPath();
        ctx.ellipse(cx, cy - 4 * S, (30 + t * 190) * S, (10 + t * 44) * S, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 熔岩/能量地裂纹
      ctx.globalAlpha = Math.min(1, alpha * 1.6);
      for (const cr of fx.cracks) {
        ctx.strokeStyle = "#160a20";
        ctx.lineWidth = (cr.w + 4) * S;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx, cy - 2 * S);
        ctx.lineTo(cx + cr.dir * cr.len * 0.5 * W, cy + cr.kink * H);
        ctx.lineTo(cx + cr.dir * cr.len * W, cy + 4 * S);
        ctx.stroke();

        ctx.strokeStyle = fx.color;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 14 * S;
        ctx.lineWidth = cr.w * 0.7 * S;
        ctx.stroke();
      }

      // 飞溅发光碎岩
      ctx.shadowBlur = 0;
      for (const sh of fx.shards) {
        ctx.save();
        ctx.translate(cx + sh.dx * W, cy + sh.dy * H);
        ctx.rotate(sh.rot);
        ctx.fillStyle = sh.color;
        const sz = sh.size * S;
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz * 0.72);
        ctx.restore();
      }
      ctx.restore();
    },

    _drawSonicRing(ctx, fx, W, H, S, t, alpha) {
      const cx = fx.x * W;
      const cy = fx.y * H;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, alpha * 1.5);
      for (let i = 0; i < fx.rings; i++) {
        const delay = i * 0.14;
        const lt = Math.max(0, Math.min(1, (t - delay) / Math.max(0.1, 1 - delay)));
        if (lt <= 0) continue;
        const r = (fx.startR + (fx.endR - fx.startR) * lt) * S;
        ctx.save();
        ctx.strokeStyle = i % 2 === 0 ? fx.color : "#ffffff";
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 22 * S;
        ctx.lineWidth = Math.max(2 * S, (15 * (1 - lt) + 2.5) * S);
        ctx.beginPath();
        if (fx.fullCircle) {
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        } else {
          ctx.translate(cx, cy);
          ctx.scale(fx.facing, 1);
          ctx.arc(0, 0, r, -1.0, 1.0);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    },

    _drawComicPop(ctx, fx, W, H, S, t, alpha) {
      const popScale = t < 0.2 ? 0.35 + (t / 0.2) * 0.85 : 1.2 - (t - 0.2) * 0.25;
      ctx.save();
      ctx.translate(fx.x * W, fx.y * H - t * 24 * S);
      ctx.rotate(fx.tilt);
      ctx.scale(fx.scale * popScale, fx.scale * popScale);
      ctx.globalAlpha = Math.min(1, alpha * 2.1);

      // Jagged comic starburst
      ctx.fillStyle = fx.bgColor;
      ctx.strokeStyle = fx.stroke;
      ctx.lineWidth = 4.5 * S;
      this._drawStarPath(ctx, 0, 0, 10, 56 * S, 36 * S);
      ctx.fill();
      ctx.stroke();

      ctx.font = `900 ${Math.round(30 * S)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5 * S;
      ctx.strokeStyle = fx.stroke;
      ctx.strokeText(fx.text, 0, 2 * S);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.text, 0, 2 * S);
      ctx.restore();
    },

    _drawLightning(ctx, fx, W, H, S, t, alpha) {
      if (!fx.pts || fx.pts.length < 2) return;
      ctx.save();
      if(fx.followPlayer)ctx.translate((fx.x-fx.originX)*W,(fx.y-fx.originY)*H);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, alpha * 2.2);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const endPt = fx.pts[fx.pts.length - 1];
      if (fx.pillar) {
        const x = endPt.x * W;
        const grad = ctx.createLinearGradient(x - 90 * S, 0, x + 90 * S, 0);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.5, fx.color);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillRect(x - 95 * S, 0, 190 * S, H);
        ctx.globalAlpha = Math.min(1, alpha * 2.2);
      }

      const strokePoly = (arr, w, col, blur) => {
        ctx.strokeStyle = col;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = blur;
        ctx.lineWidth = w;
        ctx.beginPath();
        arr.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * W, pt.y * H);
          else ctx.lineTo(pt.x * W, pt.y * H);
        });
        ctx.stroke();
      };

      strokePoly(fx.pts, fx.width * 2.1 * S * alpha, fx.color, 30 * S);
      strokePoly(fx.pts, Math.max(2.5 * S, fx.width * 0.72 * S * alpha), fx.coreColor, 0);

      // 闪电分叉支流
      if (fx.branches) {
        for (const br of fx.branches) {
          strokePoly(br, fx.width * 0.9 * S * alpha, fx.color, 16 * S);
          strokePoly(br, Math.max(1.5 * S, fx.width * 0.32 * S * alpha), fx.coreColor, 0);
        }
      }

      // 落雷地面爆闪星芒
      this._drawCrossFlare(ctx, endPt.x * W, endPt.y * H, 72 * S * alpha, "#ffffff", fx.color, S);
      ctx.restore();
    },

    _drawScreenSlash(ctx, fx, W, H, S, t, alpha) {
      const cx = fx.x * W;
      const cy = fx.y * H;
      const half = fx.length * Math.hypot(W, H) * 0.5;
      const thickness = fx.thickness * S * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.85 + 0.15) * alpha * 1.9;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(cx, cy);
      ctx.rotate(fx.angle);
      ctx.globalAlpha = Math.min(1, alpha * 2.4);

      ctx.fillStyle = fx.color;
      ctx.shadowColor = fx.edgeColor;
      ctx.shadowBlur = 34 * S;
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(0, -thickness * 1.15);
      ctx.lineTo(half, 0);
      ctx.lineTo(0, thickness * 1.15);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(0, -thickness * 0.42);
      ctx.lineTo(half, 0);
      ctx.lineTo(0, thickness * 0.42);
      ctx.closePath();
      ctx.fill();

      this._drawCrossFlare(ctx, 0, 0, 90 * S * alpha, "#ffffff", fx.edgeColor, S);
      ctx.restore();
    },

    _drawDiscoLight(ctx, fx, W, H, S, t, alpha) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 1.5);
      if (fx.fullScreen) {
        const colors = ["#ff5c8a", "#4cc9f0", "#ffe066", "#c77dff"];
        for (let i = 0; i < 4; i++) {
          const sx = (0.15 + i * 0.24) * W;
          const sway = Math.sin(fx.phase + i * 1.6) * 0.26;
          ctx.save();
          ctx.translate(sx, 0);
          ctx.rotate(sway);
          const grad = ctx.createLinearGradient(0, 0, 0, H);
          grad.addColorStop(0, colors[i]);
          grad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = grad;
          ctx.globalAlpha = alpha * 0.26;
          ctx.beginPath();
          ctx.moveTo(-24 * S, 0);
          ctx.lineTo(24 * S, 0);
          ctx.lineTo(155 * S, H);
          ctx.lineTo(-155 * S, H);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        // Dizzy rotating halo around player
        const cx = fx.x * W;
        const cy = fx.y * H - 100 * S;
        ctx.strokeStyle = "#ffe066";
        ctx.lineWidth = 3 * S;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 44 * S, 14 * S, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Floating musical notes
      ctx.globalAlpha = Math.min(1, alpha * 1.9);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const n of fx.notes) {
        ctx.font = `900 ${Math.round(n.size * S)}px "Segoe UI Symbol", sans-serif`;
        ctx.fillStyle = n.color;
        ctx.shadowColor = n.color;
        ctx.shadowBlur = 12 * S;
        ctx.fillText(n.glyph, n.x * W, n.y * H);
      }
      ctx.restore();
    },

    _drawGavelSlam(ctx, fx, W, H, S, t, alpha) {
      const cx = fx.x * W;
      const groundY = fx.y * H;
      const slamT = Math.min(1, t / 0.28);
      const ease = slamT * slamT;
      const dropY = groundY - (1 - ease) * H * 0.62;
      const rot = fx.facing * (-0.95 + ease * 0.95);

      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 1.8);

      // Golden rune shockwave after impact
      if (t >= 0.24) {
        const rt = (t - 0.24) / 0.76;
        ctx.save();
        ctx.strokeStyle = fx.color;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 18 * S;
        ctx.lineWidth = Math.max(2 * S, 12 * (1 - rt) * S);
        ctx.beginPath();
        ctx.ellipse(cx, groundY - 6 * S, (45 + 240 * rt) * S, (16 + 55 * rt) * S, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Giant golden gavel
      ctx.translate(cx, dropY - 36 * S);
      ctx.rotate(rot);
      ctx.scale(fx.scale, fx.scale);

      // Handle
      ctx.fillStyle = "#8a4f26";
      ctx.strokeStyle = "#3a1d0d";
      ctx.lineWidth = 4 * S;
      ctx.beginPath();
      ctx.roundRect(-12 * S, -140 * S, 24 * S, 130 * S, 10 * S);
      ctx.fill();
      ctx.stroke();

      // Golden hammer head
      const grad = ctx.createLinearGradient(-74 * S, -36 * S, 74 * S, 36 * S);
      grad.addColorStop(0, "#fff2a8");
      grad.addColorStop(0.5, "#f5a623");
      grad.addColorStop(1, "#a66300");
      ctx.fillStyle = grad;
      ctx.shadowColor = "#ffd166";
      ctx.shadowBlur = 22 * S;
      ctx.beginPath();
      ctx.roundRect(-78 * S, -36 * S, 156 * S, 72 * S, 16 * S);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillRect(-58 * S, -22 * S, 116 * S, 10 * S);
      ctx.restore();
    },

    _drawStarPath(ctx, cx, cy, spikes, outerR, innerR) {
      let rot = (Math.PI / 2) * 3;
      const step = Math.PI / spikes;
      ctx.beginPath();
      ctx.moveTo(cx, cy - outerR);
      for (let i = 0; i < spikes; i++) {
        ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
        rot += step;
        ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
        rot += step;
      }
      ctx.closePath();
    },
  };

  window.PigVFX = PigVFX;
})();
