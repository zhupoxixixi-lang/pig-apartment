#!/usr/bin/env python3
"""
《猪猪公寓》三星解锁皮肤贴图生成器
基于原版 assets/ 贴图做选择性服装、发饰、武器配色与纹饰变体：
- 严格保持原图尺寸、动作帧布局与 Alpha 透明通道完全一致
- 保护人物肤色、五官与轮廓，不做整图滤镜偏色
- 覆盖全部 8 名角色的 rigs / sheets（含猪小布吕布形态）及 card 头像
- 输出到 assets/skins/ 并生成 assets/skins/manifest.js

用法：python tests/build-skins.py
依赖：Pillow, numpy
"""

import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
SKINS_DIR = ASSETS_DIR / "skins"


# ---------- 基础色彩空间与软遮罩工具 ----------

def rgb_to_hsv(rgb_f):
    """rgb_f: (..., 3) float32 in [0, 1] -> (H in [0, 360), S in [0, 1], V in [0, 1])"""
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    df = mx - mn
    h = np.zeros_like(mx)
    nz = df > 1e-6
    mr = nz & (mx == r)
    mg = nz & (mx == g) & (~mr)
    mb = nz & (~mr) & (~mg)
    h[mr] = (60.0 * ((g[mr] - b[mr]) / df[mr]) + 360.0) % 360.0
    h[mg] = (60.0 * ((b[mg] - r[mg]) / df[mg]) + 120.0) % 360.0
    h[mb] = (60.0 * ((r[mb] - g[mb]) / df[mb]) + 240.0) % 360.0
    s = np.where(mx > 1e-6, df / np.maximum(mx, 1e-6), 0.0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    """H in [0, 360), S in [0, 1], V in [0, 1] -> (..., 3) float32 in [0, 1]"""
    h = np.mod(h, 360.0)
    c = v * s
    x = c * (1.0 - np.abs(np.mod(h / 60.0, 2.0) - 1.0))
    m = v - c
    z = np.zeros_like(h)

    r = np.zeros_like(h)
    g = np.zeros_like(h)
    b = np.zeros_like(h)

    i0 = (h >= 0) & (h < 60)
    i1 = (h >= 60) & (h < 120)
    i2 = (h >= 120) & (h < 180)
    i3 = (h >= 180) & (h < 240)
    i4 = (h >= 240) & (h < 300)
    i5 = (h >= 300) & (h < 360)

    r[i0], g[i0], b[i0] = c[i0], x[i0], z[i0]
    r[i1], g[i1], b[i1] = x[i1], c[i1], z[i1]
    r[i2], g[i2], b[i2] = z[i2], c[i2], x[i2]
    r[i3], g[i3], b[i3] = z[i3], x[i3], c[i3]
    r[i4], g[i4], b[i4] = x[i4], z[i4], c[i4]
    r[i5], g[i5], b[i5] = c[i5], z[i5], x[i5]

    return np.stack([r + m, g + m, b + m], axis=-1).clip(0.0, 1.0)


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def band_mask(x, lo, hi, feather=0.04):
    return smoothstep(lo - feather, lo + feather, x) * (1.0 - smoothstep(hi - feather, hi + feather, x))


def hue_dist(h, center):
    d = np.abs(h - center)
    return np.minimum(d, 360.0 - d)


def hue_band(h, lo, hi, feather=10.0):
    """支持跨越 0/360 度的色相软遮罩"""
    if lo <= hi:
        center = 0.5 * (lo + hi)
        half = 0.5 * (hi - lo)
    else:
        span = (360.0 - lo) + hi
        center = (lo + 0.5 * span) % 360.0
        half = 0.5 * span
    d = hue_dist(h, center)
    return 1.0 - smoothstep(half - feather, half + feather, d)


def dilate_mask(mask_bool, radius):
    if radius <= 0:
        return mask_bool
    pil = Image.fromarray((mask_bool.astype(np.uint8) * 255), mode="L")
    k = max(3, radius * 2 + 1)
    out = pil.filter(ImageFilter.MaxFilter(k))
    return np.array(out) > 127


def erode_mask(mask_bool, radius):
    if radius <= 0:
        return mask_bool
    pil = Image.fromarray((mask_bool.astype(np.uint8) * 255), mode="L")
    k = max(3, radius * 2 + 1)
    out = pil.filter(ImageFilter.MinFilter(k))
    return np.array(out) > 127


def blur_mask(mask_f, radius=1.2):
    if radius <= 0:
        return mask_f
    pil = Image.fromarray(np.clip(mask_f * 255.0, 0, 255).astype(np.uint8), mode="L")
    out = pil.filter(ImageFilter.GaussianBlur(radius))
    return np.array(out, dtype=np.float32) / 255.0


def recolor_hsv(rgb_f, mask, target_h, s_scale=1.0, s_add=0.0, s_min=0.0, s_max=1.0,
                v_scale=1.0, v_add=0.0, v_min=0.0, v_max=1.0):
    """在保留明暗与纹理层次的前提下，将 mask 区域重映射到目标色相/饱和度/明度"""
    h, s, v = rgb_to_hsv(rgb_f)
    nh = np.full_like(h, float(target_h))
    ns = np.clip(s * s_scale + s_add, s_min, s_max)
    nv = np.clip(v * v_scale + v_add, v_min, v_max)
    new_rgb = hsv_to_rgb(nh, ns, nv)
    w = np.clip(mask, 0.0, 1.0)[..., None]
    return rgb_f * (1.0 - w) + new_rgb * w


def tint_towards(rgb_f, mask, target_rgb, preserve_luma=0.65):
    """将 mask 区域按原亮度层次映射到目标 RGB（适合浅色/无彩色服装转深色或金属色）"""
    luma = 0.299 * rgb_f[..., 0] + 0.587 * rgb_f[..., 1] + 0.114 * rgb_f[..., 2]
    tr = np.array(target_rgb, dtype=np.float32) / 255.0
    # 以区域相对明度调制目标色，保留布料折痕与阴影
    scale = (1.0 - preserve_luma) + preserve_luma * (luma / 0.85)
    new_rgb = np.clip(tr[None, None, :] * scale[..., None], 0.0, 1.0)
    w = np.clip(mask, 0.0, 1.0)[..., None]
    return rgb_f * (1.0 - w) + new_rgb * w


def blend_color(rgb_f, mask, color_rgb):
    c = np.array(color_rgb, dtype=np.float32) / 255.0
    w = np.clip(mask, 0.0, 1.0)[..., None]
    return rgb_f * (1.0 - w) + c[None, None, :] * w


def norm_grid(H, W):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    return xx / max(W - 1, 1), yy / max(H - 1, 1)


def edge_band_from_mask(mask_bool, thickness, top_only=False, bottom_only=False):
    """提取遮罩内部距边界 thickness 像素以内的滚边/镶边区域"""
    if not np.any(mask_bool):
        return np.zeros_like(mask_bool, dtype=np.float32)
    eroded = erode_mask(mask_bool, max(1, int(thickness)))
    border = mask_bool & (~eroded)
    if top_only or bottom_only:
        H, W = mask_bool.shape
        out = np.zeros_like(border)
        # 逐列找遮罩的顶边和底边，实现贴合轮廓的腰带/裙摆金边
        for x in range(W):
            ys = np.flatnonzero(mask_bool[:, x])
            if ys.size < thickness * 2:
                continue
            y_top, y_bot = ys[0], ys[-1]
            if top_only:
                out[y_top:min(H, y_top + thickness), x] = True
            if bottom_only:
                out[max(0, y_bot - thickness + 1):y_bot + 1, x] = True
        return (out & mask_bool).astype(np.float32)
    return border.astype(np.float32)


# ---------- 各角色专属皮肤变体规则 ----------

def skin_zyf_body(rgb_f, alpha, is_card=False):
    """ZYF 猪一飞 - 「紫禁女武神」：红裙->皇家紫金战袍+鎏金腰带裙边，蓝发圈->赤金发饰，蓝灰发->墨紫光泽"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    # 1. 红裙（严格限定在嘴部以下，保护嘴唇、舌头和粉色皮肤）
    y_cut = 0.67 if is_card else 0.56
    dress_m = (
        hue_band(h, 336, 18, feather=10.0)
        * smoothstep(0.50, 0.66, s)
        * smoothstep(0.35, 0.50, v)
        * smoothstep(y_cut - 0.02, y_cut + 0.02, yn)
        * vis
    )
    out = recolor_hsv(rgb_f, dress_m, target_h=278.0, s_scale=0.82, s_max=0.78, v_scale=0.70, v_min=0.18)

    # 裙身暗金菱格织锦纹 + 顶部金腰带/底部鎏金裙边
    dress_b = dress_m > 0.45
    if np.any(dress_b):
        step = max(14, int(W * 0.045))
        yy, xx = np.mgrid[0:H, 0:W]
        diag1 = np.abs(((xx + yy) % step) - step * 0.5) < 1.3
        diag2 = np.abs(((xx - yy) % step) - step * 0.5) < 1.3
        brocade = (diag1 | diag2).astype(np.float32) * dress_m * 0.28
        out = blend_color(out, brocade, (244, 200, 78))

        band_t = max(7, int(H * (0.022 if is_card else 0.020)))
        top_trim = blur_mask(edge_band_from_mask(dress_b, band_t, top_only=True), 0.9) * dress_m
        bot_trim = blur_mask(edge_band_from_mask(dress_b, max(5, int(band_t * 0.7)), bottom_only=True), 0.8) * dress_m
        gold_trim = np.clip(top_trim + (0.0 if is_card else bot_trim), 0.0, 1.0)
        out = tint_towards(out, gold_trim, (248, 206, 84), preserve_luma=0.35)

    # 2. 蓝色发圈 -> 皇家赤金发饰（收紧饱和度与 B-R 阈值，彻底避免波及发丝边缘）
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    if is_card:
        tie_region = smoothstep(0.80, 0.85, xn) * band_mask(yn, 0.20, 0.34, 0.02)
        tie_m = (
            hue_band(h, 200, 245, feather=10.0)
            * smoothstep(0.46, 0.62, s)
            * smoothstep(0.20, 0.34, b - r)
            * tie_region
            * vis
        )
    else:
        tie_region = (1.0 - smoothstep(0.26, 0.33, xn)) * band_mask(yn, 0.06, 0.24, 0.025)
        tie_m = (
            hue_band(h, 198, 244, feather=10.0)
            * smoothstep(0.28, 0.44, s)
            * band_mask(v, 0.28, 0.72, 0.05)
            * tie_region
            * vis
        )
    out = recolor_hsv(out, tie_m, target_h=41.0, s_scale=1.25, s_min=0.72, s_max=0.90, v_scale=1.55, v_max=0.96)

    # 3. 暗蓝灰马尾 -> 深邃墨紫光泽（卡面排除亮蓝背景）
    hair_m = (
        hue_band(h, 205, 260, feather=12.0)
        * band_mask(s, 0.10, 0.56, 0.05)
        * band_mask(v, 0.14, 0.58, 0.05)
        * (1.0 - tie_m)
        * vis
    )
    if is_card:
        # 排除左上与顶部的亮蓝背景柱
        bg_guard = 1.0 - (smoothstep(0.50, 0.65, s) * (1.0 - smoothstep(0.28, 0.35, yn)))
        hair_m = hair_m * bg_guard
    out = recolor_hsv(out, hair_m, target_h=268.0, s_scale=1.08, s_max=0.48, v_scale=0.88)
    return out


def skin_zyf_sword(rgb_f, alpha):
    """ZYF_5.webp 宝剑 -> 「弹一闪·紫金圣剑」"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    out = rgb_f.copy()
    # 剑刃 (y < 0.73)：淡银蓝剑身 -> 紫晶光泽钢刃 + 中央金色血槽流光
    blade_m = (1.0 - smoothstep(0.71, 0.74, yn)) * vis
    out = tint_towards(out, blade_m, (216, 198, 245), preserve_luma=0.72)

    # 剑脊中心金色符文流光
    cx = 0.50
    ridge = np.exp(-((xn - cx) / 0.11) ** 2) * band_mask(yn, 0.14, 0.70, 0.04) * blade_m
    out = blend_color(out, ridge * 0.78, (250, 212, 88))

    # 剑格 (0.71 <= y <= 0.82)：24K 帝王金 + 中央紫晶宝石
    guard_m = band_mask(yn, 0.72, 0.81, 0.015) * vis
    out = tint_towards(out, guard_m, (248, 200, 62), preserve_luma=0.45)
    gem = np.exp(-(((xn - 0.50) / 0.14) ** 2 + ((yn - 0.765) / 0.025) ** 2)) * guard_m
    out = blend_color(out, np.clip(gem * 1.4, 0.0, 1.0), (146, 52, 234))

    # 剑柄 (y > 0.81)：皇家深紫缠柄 + 金丝交叉缠绕
    hilt_m = smoothstep(0.80, 0.825, yn) * vis
    out = tint_towards(out, hilt_m, (108, 40, 162), preserve_luma=0.55)
    yy, xx = np.mgrid[0:H, 0:W]
    wrap = (np.abs(((xx + yy * 1.3) % 14) - 7) < 1.6).astype(np.float32) * hilt_m * 0.75
    out = blend_color(out, wrap, (244, 198, 70))
    return out


def skin_zxx(rgb_f, alpha, part="body"):
    """ZXX 猪小咸 - 「深夜金牌主播」：蓝白运动服/帽 -> 复古酒红丝绒 + 香槟金双杠条纹"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    blue_m = hue_band(h, 198, 254, feather=12.0) * smoothstep(0.24, 0.42, s) * smoothstep(0.20, 0.35, v) * vis
    if part == "card":
        # 严格限制在下半身外套与衣袖，不碰上方蓝绿色背景
        blue_m = blue_m * smoothstep(0.52, 0.58, yn)

    # 蓝衣 -> 复古酒红丝绒 (#96193B)
    out = recolor_hsv(rgb_f, blue_m, target_h=344.0, s_scale=1.08, s_min=0.58, s_max=0.86, v_scale=0.68, v_min=0.18)

    if part in ("sleeve", "card"):
        # 白色条纹：必须在蓝色袖子紧邻范围内，彻底避开粉色双手与面部
        blue_b = blue_m > 0.35
        if np.any(blue_b):
            near_blue = dilate_mask(blue_b, max(5, int(W * (0.025 if part == "card" else 0.14))))
            stripe_m = (
                (1.0 - smoothstep(0.14, 0.28, s))
                * smoothstep(0.68, 0.82, v)
                * near_blue.astype(np.float32)
                * vis
            )
            if part == "card":
                stripe_m = stripe_m * smoothstep(0.62, 0.68, xn) * smoothstep(0.58, 0.64, yn)
            out = tint_towards(out, stripe_m, (248, 212, 102), preserve_luma=0.35)

    if part == "body":
        # 帽子下沿与衣领上沿加香槟金滚边
        hat_b = (blue_m > 0.4) & (yn < 0.34)
        collar_b = (blue_m > 0.4) & (yn > 0.54)
        hat_trim = blur_mask(edge_band_from_mask(hat_b, max(4, int(H * 0.015)), bottom_only=True), 0.7) * blue_m
        col_trim = blur_mask(edge_band_from_mask(collar_b, max(5, int(H * 0.016)), top_only=True), 0.7) * blue_m
        out = tint_towards(out, np.clip(hat_trim + col_trim, 0.0, 1.0), (248, 214, 104), preserve_luma=0.30)

    if part == "card":
        # 卡面衣领顶部金滚边
        jkt_b = blue_m > 0.45
        jkt_trim = blur_mask(edge_band_from_mask(jkt_b, max(8, int(H * 0.014)), top_only=True), 1.0) * blue_m
        out = tint_towards(out, jkt_trim, (248, 214, 104), preserve_luma=0.30)

    return out


def skin_zyd(rgb_f, alpha, is_card=False, has_cannon=False):
    """ZYD 猪益达 - 「律政大状」：粉底白点浴巾->皇家藏青鎏金圆点浴袍，绿黄瓜->24K金箔护肤贴，大炮->蓝金律政炮"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    # 1. 粉红浴巾（精确特征：H∈[305,352], B > G，完全区别于橘桃色肤色 G > B！）
    towel_m = (
        hue_band(h, 305, 353, feather=8.0)
        * smoothstep(0.18, 0.34, s)
        * smoothstep(0.45, 0.62, v)
        * smoothstep(0.01, 0.045, b - g)
        * vis
    )
    if is_card:
        towel_m = towel_m * smoothstep(0.56, 0.62, yn)

    out = recolor_hsv(rgb_f, towel_m, target_h=224.0, s_scale=1.18, s_min=0.52, s_max=0.80, v_scale=0.50, v_min=0.14)

    # 2. 浴巾内部白圆点 -> 24K 鎏金圆点（通过小半径形态闭运算仅锁定被浴巾包裹的圆点，绝不误伤大本白色法典或眼白！）
    towel_b = towel_m > 0.35
    if np.any(towel_b):
        rad = max(14, int(W * 0.042)) if is_card else max(7, int(min(W, 400) * 0.030))
        closed = erode_mask(dilate_mask(towel_b, rad), rad)
        inside_dots = closed & (~towel_b)
        dot_m = (
            inside_dots.astype(np.float32)
            * (1.0 - smoothstep(0.24, 0.38, s))
            * smoothstep(0.74, 0.86, v)
            * vis
        )
        out = tint_towards(out, dot_m, (248, 212, 92), preserve_luma=0.28)

        # 浴巾上沿鎏金滚边
        towel_full = towel_b | (dot_m > 0.4)
        trim_t = max(8, int(H * 0.014)) if is_card else max(3, int(min(H, 420) * 0.014))
        top_trim = blur_mask(edge_band_from_mask(towel_full, trim_t, top_only=True), 0.7) * towel_full.astype(np.float32)
        out = tint_towards(out, top_trim, (246, 206, 82), preserve_luma=0.30)

    # 3. 绿色黄瓜片 -> 24K 金箔柠檬护肤贴
    cuc_m = hue_band(h, 72, 148, feather=12.0) * smoothstep(0.22, 0.42, s) * smoothstep(0.45, 0.62, v) * vis
    out = recolor_hsv(out, cuc_m, target_h=45.0, s_scale=1.05, s_min=0.48, s_max=0.88, v_scale=1.05, v_max=0.99)

    # 4. skill1 律政大炮（仅在 ZYD_skill1 中，将灰炮筒与棕木轮调为蓝金配色）
    if has_cannon:
        # 深灰炮筒（低饱和中暗灰，排除黑色轮廓与纯白眼白）
        barrel_m = (1.0 - smoothstep(0.10, 0.20, s)) * band_mask(v, 0.26, 0.62, 0.04) * vis
        out = tint_towards(out, barrel_m, (68, 94, 152), preserve_luma=0.80)
        # 棕木炮轮（暖棕 H∈[16,42], 中暗亮度 V<0.58）
        wheel_m = hue_band(h, 14, 42, feather=8.0) * smoothstep(0.25, 0.42, s) * band_mask(v, 0.16, 0.56, 0.04) * vis
        out = recolor_hsv(out, wheel_m, target_h=42.0, s_scale=1.25, s_max=0.85, v_scale=1.35, v_max=0.92)

    return out


def skin_zxb_normal(rgb_f, alpha, is_card=False, is_attack=False):
    """ZXB 猪小布常态 - 「黑金策神」：米白西装->曜黑鎏金礼服，红领结->香槟金领结，拖把->紫金派对权杖"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    # 1. 米白西装 -> 曜黑缎面礼服
    if is_card:
        # 卡面西装位于 y>0.57，严格排除粉色皮肤 (r-g>0.09)、红领结 (s>0.36) 与左侧蓝布 (b-r>0.05)
        raw_blz = (
            (yn > 0.56)
            & (v > 0.72)
            & (s < 0.26)
            & ((r - g) < 0.085)
            & ((b - r) < 0.035)
            & (alpha > 0.08)
        )
        # 轻量闭运算消除 WebP 压缩颗粒感，边缘羽化保持顺滑
        raw_blz = erode_mask(dilate_mask(raw_blz, 4), 4)
        # 再次剔除领结和皮肤像素，避免闭运算吞入边缘
        not_bow_skin = (s < 0.34) & ((r - g) < 0.095) & ((b - r) < 0.05)
        blazer_m = blur_mask((raw_blz & not_bow_skin).astype(np.float32), 1.2) * smoothstep(0.55, 0.59, yn) * vis
    else:
        # 战斗帧固定单帧高度 ch=380：利用单帧纵向坐标 y_in_frame 精准覆盖西装（含挥拖把半透明扫光下的灰白衣襟），绝不误伤眼睛/牙齿
        yy = np.mgrid[0:H, 0:W][0].astype(np.float32)
        y_frame = np.mod(yy, 380.0) / 380.0
        # 暖米白西装本体
        cream_m = (
            hue_band(h, 18, 72, feather=10.0)
            * band_mask(s, 0.045, 0.24, 0.02)
            * smoothstep(0.68, 0.80, v)
            * smoothstep(0.025, 0.055, r - b)
            * (1.0 - smoothstep(0.065, 0.11, r - g))
        )
        # 挥动残影叠加在胸口米白衣襟上的微冷灰白区域（仅限 attack 帧，避免影响 skill1 拖把白光特效）
        if is_attack:
            overlay_chest_m = (
                smoothstep(0.53, 0.57, y_frame)
                * (1.0 - smoothstep(0.84, 0.88, y_frame))
                * (1.0 - smoothstep(0.14, 0.22, s))
                * smoothstep(0.62, 0.74, v)
                * (1.0 - smoothstep(0.055, 0.095, r - g))
                * (1.0 - smoothstep(0.12, 0.20, b - r))
            )
            blazer_m = np.maximum(cream_m, overlay_chest_m) * vis
        else:
            blazer_m = cream_m * vis

    # 曜黑缎面礼服
    out = tint_towards(rgb_f, blazer_m, (42, 46, 62), preserve_luma=0.52)

    # 西装领口/袖边微鎏金滚边
    blz_b = blazer_m > 0.45
    if np.any(blz_b):
        trim_t = max(7, int(H * 0.011)) if is_card else max(3, int(min(W, 360) * 0.012))
        lapel = blur_mask(edge_band_from_mask(blz_b, trim_t, top_only=True), 0.7) * blazer_m
        out = tint_towards(out, lapel, (244, 202, 82), preserve_luma=0.35)

    # 2. 鲜红领结 -> 帝国香槟金领结（避开深红口腔 V<0.75，且卡面限定 y>0.60）
    bowtie_m = (
        hue_band(h, 342, 16, feather=10.0)
        * smoothstep(0.54, 0.68, s)
        * smoothstep(0.75, 0.84, v)
        * vis
    )
    if is_card:
        bowtie_m = bowtie_m * smoothstep(0.60, 0.65, yn)
    out = recolor_hsv(out, bowtie_m, target_h=43.0, s_scale=1.05, s_min=0.68, s_max=0.90, v_scale=1.02, v_max=0.98)

    # 3. 拖把武器（仅战斗帧）：青蓝拖把杆 -> 鎏金权杖杆；品红拖把头 -> 霓虹紫晶
    if not is_card:
        mop_handle_m = hue_band(h, 162, 212, feather=12.0) * smoothstep(0.32, 0.50, s) * smoothstep(0.45, 0.60, v) * vis
        out = recolor_hsv(out, mop_handle_m, target_h=44.0, s_scale=0.95, s_min=0.58, s_max=0.85, v_scale=1.04, v_max=0.98)

        mop_head_m = hue_band(h, 295, 336, feather=10.0) * smoothstep(0.42, 0.58, s) * smoothstep(0.40, 0.55, v) * vis
        out = recolor_hsv(out, mop_head_m, target_h=274.0, s_scale=1.05, s_min=0.60, s_max=0.88, v_scale=0.92)

    return out


def skin_zxb_lvbu(rgb_f, alpha):
    """ZXB 吕布形态全5张 - 「魔神吕布·黑金无双」：棕皮甲->玄黑魔神战甲，金徽->炽金，橙红雉翎->耀金紫焰双翎，灰戟->暗金方天画戟"""
    h, s, v = rgb_to_hsv(rgb_f)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    vis = (alpha > 0.08).astype(np.float32)

    # 保护粉色猪猪肤色（V>0.74 且 H∈[335,12] 且 S<0.48）
    skin_guard = hue_band(h, 334, 14, feather=8.0) * (1.0 - smoothstep(0.42, 0.54, s)) * smoothstep(0.68, 0.78, v)

    # 1. 橙红双雉鸡翎 (H∈[0,24], S>0.48, V>0.45) -> 炽烈帝王金橙双翎
    feather_m = hue_band(h, 356, 24, feather=8.0) * smoothstep(0.48, 0.62, s) * smoothstep(0.44, 0.58, v) * (1.0 - skin_guard) * vis
    out = recolor_hsv(rgb_f, feather_m, target_h=40.0, s_scale=1.18, s_min=0.72, s_max=0.95, v_scale=1.18, v_max=0.99)

    # 2. 棕色皮革战甲 & 戟杆（暖褐/棕红，V∈[0.18, 0.72]，严格避开亮粉皮肤）
    armor_m = (
        hue_band(h, 350, 38, feather=10.0)
        * smoothstep(0.16, 0.30, s)
        * band_mask(v, 0.16, 0.70, 0.05)
        * (1.0 - feather_m)
        * (1.0 - skin_guard)
        * vis
    )
    out = tint_towards(out, armor_m, (42, 42, 56), preserve_luma=0.58)

    # 3. 金冠/胸徽/甲饰 -> 强化炽金光泽
    gold_m = hue_band(h, 32, 60, feather=8.0) * smoothstep(0.28, 0.44, s) * smoothstep(0.55, 0.68, v) * (1.0 - feather_m) * vis
    out = recolor_hsv(out, gold_m, target_h=45.0, s_scale=1.25, s_min=0.68, s_max=0.95, v_scale=1.08, v_max=1.0)

    # 4. 钢蓝方天画戟刃 -> 鎏金紫钢神戟
    blade_m = hue_band(h, 172, 232, feather=14.0) * band_mask(s, 0.06, 0.45, 0.04) * band_mask(v, 0.32, 0.80, 0.05) * vis
    out = recolor_hsv(out, blade_m, target_h=43.0, s_scale=2.2, s_min=0.45, s_max=0.72, v_scale=1.28, v_max=0.96)

    return out


def skin_zdl(rgb_f, alpha, is_card=False):
    """ZDL 猪大力 - 「翡翠科研·学霸风衣」：红夹克/藏青裙->科技翡翠青，冰白裙->洁白科研服，黄蓝锤->青金科研离子锤"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    if is_card:
        # 头像红夹克 (y > 0.60, 高饱和红粉) -> 科技翡翠青 (#10917B)
        jkt_m = (
            hue_band(h, 336, 18, feather=10.0)
            * smoothstep(0.52, 0.66, s)
            * smoothstep(0.45, 0.60, v)
            * smoothstep(0.58, 0.64, yn)
            * vis
        )
        out = recolor_hsv(rgb_f, jkt_m, target_h=168.0, s_scale=0.96, s_min=0.62, s_max=0.86, v_scale=0.66, v_min=0.18)

        # 夹克领口金边点缀
        jkt_b = jkt_m > 0.45
        if np.any(jkt_b):
            trim = blur_mask(edge_band_from_mask(jkt_b, max(7, int(H * 0.011)), top_only=True), 0.9) * jkt_m
            out = tint_towards(out, trim, (245, 206, 84), preserve_luma=0.35)

        # 藏青书包带 (y > 0.58) -> 深翡翠金暗青
        strap_m = hue_band(h, 210, 265, feather=12.0) * smoothstep(0.16, 0.30, s) * band_mask(v, 0.14, 0.50, 0.05) * smoothstep(0.56, 0.62, yn) * vis
        out = recolor_hsv(out, strap_m, target_h=172.0, s_scale=1.25, s_max=0.72, v_scale=0.92)
        return out

    # 战斗帧（所有 ZDL 动作帧单帧高度统一为 ch=380）：
    yy = np.mgrid[0:H, 0:W][0].astype(np.float32)
    y_frame = np.mod(yy, 380.0) / 380.0

    # 1. 藏青/暗紫裙摆、领结与袖边（按 B >= R-0.015 兼容大招微紫灯光，同时严格避开棕色头发 R-B >= 0.06！）
    navy_m = (
        band_mask(v, 0.16, 0.58, 0.04)
        * smoothstep(-0.02, 0.015, b - r)
        * smoothstep(0.44, 0.52, y_frame)
        * vis
    )
    out = recolor_hsv(rgb_f, navy_m, target_h=168.0, s_scale=2.2, s_min=0.60, s_max=0.84, v_scale=1.24, v_max=0.68)

    # 2. 锤柄/离子旋风中蓝 (H∈[192, 250], V>0.46) -> 荧光青碧离子蓝
    blue_m = (
        hue_band(h, 192, 250, feather=12.0)
        * smoothstep(0.20, 0.36, s)
        * smoothstep(0.44, 0.56, v)
        * vis
    )
    out = recolor_hsv(out, blue_m, target_h=170.0, s_scale=1.18, s_min=0.62, s_max=0.90, v_scale=1.02)

    # 3. 浅冰灰蓝连衣裙主体 (y_frame > 0.48, 低饱和亮色，严格避开粉色脸庞 r-g>0.09 与纯白书页/眼白) -> 清透薄荷科研白
    dress_light_m = (
        smoothstep(0.46, 0.54, y_frame)
        * (1.0 - smoothstep(0.14, 0.22, s))
        * band_mask(v, 0.72, 0.96, 0.03)
        * (1.0 - smoothstep(0.06, 0.11, r - g))
        * smoothstep(-0.02, 0.01, b - r)
        * vis
    )
    out = tint_towards(out, dress_light_m, (214, 248, 236), preserve_luma=0.55)

    # 4. 锤头明黄 / 旋风金光 -> 科技香槟金
    yel_m = hue_band(h, 30, 68, feather=10.0) * smoothstep(0.24, 0.40, s) * smoothstep(0.62, 0.74, v) * vis
    out = recolor_hsv(out, yel_m, target_h=43.0, s_scale=1.22, s_min=0.52, s_max=0.88, v_scale=1.02, v_max=0.99)

    return out


def skin_zgl(rgb_f, alpha, part="body"):
    """ZGL 猪咖喱 - 「黄金咖喱·美食主播」：浅粉卫衣->金黄咖喱卫衣，蓝紫袖口领口->薄荷青滚边，大力丸->黄金秘制丸"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    if part == "pill":
        # ZGL_7.webp 大力丸：红橙丸体 -> 黄金秘制咖喱丸，保留高对比字标
        orb_m = hue_band(h, 342, 32, feather=10.0) * smoothstep(0.32, 0.48, s) * smoothstep(0.38, 0.52, v) * vis
        out = recolor_hsv(rgb_f, orb_m, target_h=42.0, s_scale=1.05, s_min=0.68, s_max=0.92, v_scale=1.04, v_max=0.98)
        # 白色/浅黄“大力丸”字样稍微提亮为暖金白并保持锐利
        txt_m = (1.0 - orb_m) * smoothstep(0.75, 0.88, v) * vis
        out = tint_towards(out, txt_m, (255, 250, 232), preserve_luma=0.35)
        return out

    if part == "sleeve_full":
        # ZGL_4, ZGL_5 纯衣袖（无肤色）：整体转金黄咖喱卫衣色
        sleeve_m = smoothstep(0.15, 0.30, s) * smoothstep(0.65, 0.80, v) * vis
        return recolor_hsv(rgb_f, sleeve_m, target_h=43.0, s_scale=1.75, s_min=0.58, s_max=0.78, v_scale=1.0, v_max=0.98)

    if part == "sleeve_hand":
        # ZGL_8, ZGL_9 衣袖+袖口+手：精确利用 B > G (粉袖) vs G > B (焦糖肤色手) 完全分离！
        pink_m = (
            hue_band(h, 320, 358, feather=8.0)
            * smoothstep(0.18, 0.30, s)
            * smoothstep(0.76, 0.86, v)
            * smoothstep(0.015, 0.045, b - g)
            * vis
        )
        out = recolor_hsv(rgb_f, pink_m, target_h=43.0, s_scale=1.80, s_min=0.58, s_max=0.78, v_scale=1.0, v_max=0.98)

        cuff_m = (
            hue_band(h, 230, 316, feather=10.0)
            * smoothstep(0.12, 0.24, s)
            * band_mask(v, 0.45, 0.86, 0.05)
            * (1.0 - pink_m)
            * vis
        )
        out = recolor_hsv(out, cuff_m, target_h=162.0, s_scale=2.1, s_min=0.55, s_max=0.78, v_scale=0.96)
        return out

    if part == "body":
        # ZGL_1.webp 身体：下部 y>0.50 的浅粉卫衣(B>G) -> 金黄咖喱；蓝紫衣领 -> 薄荷青；红徽标 -> 焦糖红金
        lower = smoothstep(0.49, 0.54, yn)
        pink_m = (
            hue_band(h, 290, 358, feather=10.0)
            * smoothstep(0.10, 0.24, s)
            * smoothstep(0.72, 0.84, v)
            * smoothstep(0.01, 0.04, b - g)
            * lower
            * vis
        )
        out = recolor_hsv(rgb_f, pink_m, target_h=43.0, s_scale=1.9, s_min=0.56, s_max=0.78, v_scale=0.99, v_max=0.98)

        collar_m = (
            hue_band(h, 215, 288, feather=12.0)
            * smoothstep(0.14, 0.28, s)
            * band_mask(v, 0.45, 0.88, 0.05)
            * lower
            * vis
        )
        out = recolor_hsv(out, collar_m, target_h=162.0, s_scale=1.85, s_min=0.55, s_max=0.78, v_scale=0.95)

        badge_m = (
            hue_band(h, 344, 16, feather=8.0)
            * smoothstep(0.55, 0.68, s)
            * smoothstep(0.60, 0.72, v)
            * smoothstep(0.62, 0.68, yn)
            * vis
        )
        out = recolor_hsv(out, badge_m, target_h=162.0, s_scale=0.92, s_max=0.80, v_scale=0.85)
        return out

    if part == "card":
        # card_ZGL.webp：保持面部(G>B)、梅子发色不变；下部蓝白衣袖->薄荷青金；左下大红零食袋->金黄咖喱美食袋；右侧红筒->通体薄荷翡翠
        lower = smoothstep(0.64, 0.70, yn)
        blue_m = hue_band(h, 200, 268, feather=12.0) * smoothstep(0.20, 0.36, s) * smoothstep(0.45, 0.60, v) * lower * vis
        out = recolor_hsv(rgb_f, blue_m, target_h=162.0, s_scale=1.25, s_min=0.56, s_max=0.82, v_scale=0.90)

        # 左下大红条纹零食袋 (x < 0.64, y > 0.70) -> 金黄咖喱美食袋
        bag_red_m = (
            hue_band(h, 336, 18, feather=10.0)
            * smoothstep(0.52, 0.66, s)
            * smoothstep(0.42, 0.58, v)
            * (1.0 - smoothstep(0.60, 0.66, xn))
            * smoothstep(0.69, 0.74, yn)
            * vis
        )
        out = recolor_hsv(out, bag_red_m, target_h=42.0, s_scale=0.96, s_min=0.68, s_max=0.90, v_scale=1.02, v_max=0.98)

        # 右侧长条红零食筒 (x > 0.64, y ∈ [0.44, 0.88]) -> 通体一致的薄荷翡翠色，无色块断层
        tube_m = (
            hue_band(h, 326, 14, feather=10.0)
            * smoothstep(0.44, 0.58, s)
            * smoothstep(0.48, 0.62, v)
            * smoothstep(0.62, 0.68, xn)
            * band_mask(yn, 0.45, 0.88, 0.02)
            * (1.0 - bag_red_m)
            * vis
        )
        out = recolor_hsv(out, tube_m, target_h=162.0, s_scale=1.05, s_min=0.56, s_max=0.82, v_scale=0.92)
        return out

    return rgb_f


def skin_zdc(rgb_f, alpha, is_card=False):
    """ZDC 猪貂蝉 - 「海盐汽水·冰晶甜心」：淡紫裙/黄上衣->清透海盐汽水冰蓝+气泡高光，黄发球->冰晶银青"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    if is_card:
        # 1. 下方明黄上衣 (y > 0.70) -> 海盐汽水冰蓝 (#3CC4F2)，白色小熊图标(低饱和)自动保留！
        top_m = (
            hue_band(h, 32, 68, feather=10.0)
            * smoothstep(0.42, 0.58, s)
            * smoothstep(0.55, 0.70, v)
            * smoothstep(0.68, 0.74, yn)
            * vis
        )
        out = recolor_hsv(rgb_f, top_m, target_h=197.0, s_scale=0.86, s_min=0.58, s_max=0.80, v_scale=0.96, v_max=0.98)

        # 海盐汽水气泡闪光点（裁切在上衣内）
        top_b = top_m > 0.45
        if np.any(top_b):
            yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            gx = np.mod(xx, 64.0) - 32.0
            gy = np.mod(yy + np.floor(xx / 64.0) * 32.0, 64.0) - 32.0
            r2 = gx * gx + gy * gy
            fizz = np.exp(-r2 / (6.5 * 6.5)) * top_m * 0.48
            out = blend_color(out, fizz, (240, 252, 255))

        # 2. 顶部黄色发球 (y < 0.45) -> 冰晶银青珠光
        bun_m = (
            hue_band(h, 32, 68, feather=10.0)
            * smoothstep(0.42, 0.58, s)
            * smoothstep(0.55, 0.70, v)
            * (1.0 - smoothstep(0.40, 0.48, yn))
            * vis
        )
        out = recolor_hsv(out, bun_m, target_h=188.0, s_scale=0.45, s_min=0.22, s_max=0.42, v_scale=1.05, v_max=1.0)
        return out

    # 战斗帧：
    # 1. 淡紫连衣裙 (H∈[242, 306]) -> 海盐汽水冰蓝 (#46C8F5)
    dress_m = (
        hue_band(h, 242, 306, feather=12.0)
        * smoothstep(0.14, 0.28, s)
        * smoothstep(0.48, 0.62, v)
        * vis
    )
    out = recolor_hsv(rgb_f, dress_m, target_h=197.0, s_scale=1.85, s_min=0.52, s_max=0.76, v_scale=1.02, v_max=0.98)

    # 气泡细闪高光
    if np.any(dress_m > 0.45):
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        gx = np.mod(xx, 26.0) - 13.0
        gy = np.mod(yy + np.floor(xx / 26.0) * 13.0, 26.0) - 13.0
        fizz = np.exp(-(gx * gx + gy * gy) / (2.8 * 2.8)) * dress_m * 0.45
        out = blend_color(out, fizz, (242, 253, 255))

    # 2. 黄色发球与领口金饰 -> 冰晶银青珠光
    acc_m = hue_band(h, 30, 68, feather=10.0) * smoothstep(0.26, 0.42, s) * smoothstep(0.60, 0.72, v) * vis
    out = recolor_hsv(out, acc_m, target_h=188.0, s_scale=0.55, s_min=0.22, s_max=0.44, v_scale=1.06, v_max=1.0)
    return out


def skin_zsq(rgb_f, alpha, is_card=False):
    """ZSQ 猪神奇 - 「绯红浪人·漫画武士」：深灰棕忍服->绯红武士战衣，淡黄额带->鎏金额带，粉镜框->古金镜框"""
    H, W = alpha.shape
    xn, yn = norm_grid(H, W)
    r, g, b = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    h, s, v = rgb_to_hsv(rgb_f)
    vis = (alpha > 0.08).astype(np.float32)

    # 1. 深灰棕忍服 (V∈[0.16, 0.48], 低饱和；精确保留黑色瞳孔 V<0.15、亮银刀刃 V>0.52 及粉红猪耳/肚皮 V>0.75)
    # 保护刀柄(左下角极暗)与瞳孔(V<0.155)
    suit_m = (
        band_mask(v, 0.165, 0.47, 0.025)
        * (1.0 - smoothstep(0.36, 0.50, s))
        * (1.0 - smoothstep(0.04, 0.08, b - r))  # 排除刀身冷灰蓝反光
        * vis
    )
    if is_card:
        # 保留纯黑瞳孔区域附近的深黑描边，同时保留左下武士刀柄（深灰偏冷）
        pass
    # 映射到饱满的深绯红武士衣（深色十字束带自动呈现为更沉稳的暗绛红，层次完整）
    out = tint_towards(rgb_f, suit_m, (224, 46, 66), preserve_luma=0.92)
    # 对偏暗的束带/阴影区保持深绛红质感
    dark_sash = suit_m * (1.0 - smoothstep(0.24, 0.30, v))
    out = tint_towards(out, dark_sash * 0.52, (122, 20, 38), preserve_luma=0.85)

    # 2. 橄榄黄额带 -> 璀璨鎏金额带
    band_m = (
        hue_band(h, 30, 74, feather=10.0)
        * smoothstep(0.18, 0.34, s)
        * band_mask(v, 0.44, 0.90, 0.05)
        * vis
    )
    out = recolor_hsv(out, band_m, target_h=45.0, s_scale=1.55, s_min=0.66, s_max=0.92, v_scale=1.15, v_max=0.99)

    # 3. 鲑红方形镜框 (中亮暖红 V∈[0.48, 0.84], S∈[0.24, 0.52]，严格避开 V>0.85 的亮粉猪耳、眼睑与肚皮)
    glasses_m = (
        hue_band(h, 344, 22, feather=10.0)
        * band_mask(s, 0.25, 0.56, 0.04)
        * band_mask(v, 0.48, 0.81, 0.04)
        * vis
    )
    if is_card:
        glasses_m = glasses_m * smoothstep(0.45, 0.55, xn) * band_mask(yn, 0.22, 0.52, 0.03)
    out = recolor_hsv(out, glasses_m, target_h=43.0, s_scale=1.55, s_min=0.62, s_max=0.86, v_scale=1.12, v_max=0.95)

    return out


# ---------- 资源清单与调度 ----------

SKIN_CONFIG = {
    "ZYF": {
        "name": "紫禁女武神",
        "theme": "《决战紫禁之巅》皇家紫金战袍与弹一闪圣剑",
        "rigs": [f"assets/rigs/ZYF_{i}.webp" for i in range(10)],
        "card": "assets/ui/card_ZYF.webp",
    },
    "ZXX": {
        "name": "深夜金牌主播",
        "theme": "《你的月亮我的心》复古酒红丝绒与香槟金主播礼服",
        "rigs": [f"assets/rigs/ZXX_{i}.webp" for i in range(11)],
        "card": "assets/ui/card_ZXX.webp",
    },
    "ZYD": {
        "name": "律政大状",
        "theme": "皇家藏青鎏金浴袍、24K金箔护肤贴与蓝金律政炮",
        "sheets": [
            "assets/sheets/ZYD_idle.webp",
            "assets/sheets/ZYD_run.webp",
            "assets/sheets/ZYD_attack.webp",
            "assets/sheets/ZYD_skill1.webp",
            "assets/sheets/ZYD_dazhao.webp",
        ],
        "card": "assets/ui/card_ZYD.webp",
    },
    "ZXB": {
        "name": "黑金策神·魔神吕布",
        "theme": "厉小布曜黑鎏金派对礼服与魔神吕布黑金战甲",
        "sheets": [
            "assets/sheets/ZXB_idle.webp",
            "assets/sheets/ZXB_run.webp",
            "assets/sheets/ZXB_attack.webp",
            "assets/sheets/ZXB_skill1.webp",
            "assets/sheets/ZXB_lvbu_idle.webp",
            "assets/sheets/ZXB_lvbu_run.webp",
            "assets/sheets/ZXB_lvbu_attack.webp",
            "assets/sheets/ZXB_lvbu_skill.webp",
            "assets/sheets/ZXB_lvbu_super.webp",
        ],
        "card": "assets/ui/card_ZXB.webp",
    },
    "ZDL": {
        "name": "翡翠科研·学霸风衣",
        "theme": "全能学霸科技翡翠风衣、科研白裙与青金离子锤",
        "sheets": [
            "assets/sheets/ZDL_idle.webp",
            "assets/sheets/ZDL_run.webp",
            "assets/sheets/ZDL_attack.webp",
            "assets/sheets/ZDL_skill1.webp",
            "assets/sheets/ZDL_skill2.webp",
            "assets/sheets/ZDL_dazhao.webp",
        ],
        "card": "assets/ui/card_ZDL.webp",
    },
    "ZGL": {
        "name": "黄金咖喱·美食主播",
        "theme": "逛吃主播黄金咖喱卫衣、薄荷青滚边与秘制黄金丸",
        "rigs": [f"assets/rigs/ZGL_{i}.webp" for i in range(11)],
        "card": "assets/ui/card_ZGL.webp",
    },
    "ZDC": {
        "name": "海盐汽水·冰晶甜心",
        "theme": "「一口盐汽水」冰晶海盐蓝霓裳、气泡闪光与银青发饰",
        "sheets": [
            "assets/sheets/ZDC_idle.webp",
            "assets/sheets/ZDC_run.webp",
            "assets/sheets/ZDC_attack.webp",
        ],
        "card": "assets/ui/card_ZDC.webp",
    },
    "ZSQ": {
        "name": "绯红浪人·漫画武士",
        "theme": "漫画家武士绯红战衣、鎏金额带与古金镜框",
        "sheets": [
            "assets/sheets/ZSQ_idle.webp",
            "assets/sheets/ZSQ_jump.webp",
            "assets/sheets/ZSQ_kick.webp",
            "assets/sheets/ZSQ_sweep.webp",
            "assets/sheets/ZSQ_up.webp",
            "assets/sheets/ZSQ_down.webp",
        ],
        "card": "assets/ui/card_ZSQ.webp",
    },
}


def transform_asset(char_id, rel_path, rgb_f, alpha):
    fname = os.path.basename(rel_path)
    is_card = rel_path.startswith("assets/ui/card_")

    if char_id == "ZYF":
        if is_card:
            return skin_zyf_body(rgb_f, alpha, is_card=True)
        if fname == "ZYF_6.webp":
            return skin_zyf_body(rgb_f, alpha, is_card=False)
        if fname == "ZYF_5.webp":
            return skin_zyf_sword(rgb_f, alpha)
        return rgb_f  # 纯肤色四肢保持原样

    if char_id == "ZXX":
        if is_card:
            return skin_zxx(rgb_f, alpha, part="card")
        if fname == "ZXX_8.webp":
            return skin_zxx(rgb_f, alpha, part="body")
        if fname in ("ZXX_0.webp", "ZXX_1.webp", "ZXX_4.webp", "ZXX_5.webp"):
            return skin_zxx(rgb_f, alpha, part="sleeve")
        return rgb_f  # 纯肤色腿脚、鼻子与嘴巴保持原样

    if char_id == "ZYD":
        return skin_zyd(rgb_f, alpha, is_card=is_card, has_cannon=("skill1" in fname))

    if char_id == "ZXB":
        if "lvbu" in fname:
            return skin_zxb_lvbu(rgb_f, alpha)
        return skin_zxb_normal(rgb_f, alpha, is_card=is_card, is_attack=("attack" in fname))

    if char_id == "ZDL":
        return skin_zdl(rgb_f, alpha, is_card=is_card)

    if char_id == "ZGL":
        if is_card:
            return skin_zgl(rgb_f, alpha, part="card")
        if fname == "ZGL_1.webp":
            return skin_zgl(rgb_f, alpha, part="body")
        if fname in ("ZGL_4.webp", "ZGL_5.webp"):
            return skin_zgl(rgb_f, alpha, part="sleeve_full")
        if fname in ("ZGL_8.webp", "ZGL_9.webp"):
            return skin_zgl(rgb_f, alpha, part="sleeve_hand")
        if fname == "ZGL_7.webp":
            return skin_zgl(rgb_f, alpha, part="pill")
        return rgb_f  # 纯肤色腿脚与独立头发保持原样

    if char_id == "ZDC":
        return skin_zdc(rgb_f, alpha, is_card=is_card)

    if char_id == "ZSQ":
        return skin_zsq(rgb_f, alpha, is_card=is_card)

    return rgb_f


def to_skin_path(orig_rel):
    assert orig_rel.startswith("assets/"), f"Unexpected path: {orig_rel}"
    return SKINS_DIR / orig_rel[len("assets/"):]


def process_one(char_id, orig_rel):
    src_path = ROOT / orig_rel
    dst_path = to_skin_path(orig_rel)
    dst_path.parent.mkdir(parents=True, exist_ok=True)

    im = Image.open(src_path)
    orig_mode = im.mode
    has_alpha = ("A" in orig_mode)

    rgba = im.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    rgb_f = arr[..., :3].astype(np.float32) / 255.0
    alpha_u8 = arr[..., 3]
    alpha_f = alpha_u8.astype(np.float32) / 255.0

    out_rgb_f = transform_asset(char_id, orig_rel, rgb_f, alpha_f)
    out_rgb_u8 = np.clip(np.rint(out_rgb_f * 255.0), 0, 255).astype(np.uint8)

    # 透明像素清零 RGB 以避免边缘伪影，严格沿用原始 Alpha 通道
    if has_alpha:
        out_arr = np.dstack([out_rgb_u8, alpha_u8])
        out_im = Image.fromarray(out_arr, mode="RGBA")
        # alpha_quality=100 确保 libwebp 对 Alpha 通道采用无损编码，透明度零偏差
        out_im.save(dst_path, "WEBP", quality=90, alpha_quality=100, method=4)
    else:
        out_im = Image.fromarray(out_rgb_u8, mode="RGB")
        out_im.save(dst_path, "WEBP", quality=90, method=4)

    # 计算实际变化像素占比（可见区域中 RGB 最大通道差 >= 12）
    vis_mask = alpha_u8 > 24
    diff = np.max(np.abs(out_rgb_u8.astype(np.int16) - arr[..., :3].astype(np.int16)), axis=-1)
    changed_pct = float(np.mean(diff[vis_mask] >= 12) * 100.0) if np.any(vis_mask) else 0.0
    return im.size, orig_mode, changed_pct, dst_path.stat().st_size


def main():
    manifest = {}
    total_files = 0
    total_bytes = 0

    for char_id, cfg in SKIN_CONFIG.items():
        files = []
        if "rigs" in cfg:
            files.extend(cfg["rigs"])
        if "sheets" in cfg:
            files.extend(cfg["sheets"])
        files.append(cfg["card"])

        manifest[char_id] = {
            "name": cfg["name"],
            "theme": cfg["theme"],
            "files": files,
        }

        print(f"\n[{char_id}] {cfg['name']} ({len(files)} files)")
        for rel in files:
            size, mode, changed_pct, nbytes = process_one(char_id, rel)
            total_files += 1
            total_bytes += nbytes
            print(f"  {rel:38s} {size[0]:4d}x{size[1]:<4d} {mode:4s} changed={changed_pct:5.1f}%  {nbytes/1024:6.1f}KB")

    manifest_path = SKINS_DIR / "manifest.js"
    manifest_js = (
        "// Generated by tests/build-skins.py - 3-Star Persona Skins for 《猪猪公寓》\n"
        "window.PIG_SKINS = "
        + json.dumps(manifest, ensure_ascii=False, indent=2)
        + ";\n"
    )
    manifest_path.write_text(manifest_js, encoding="utf-8")

    print(f"\nDone! Generated {total_files} skin textures ({total_bytes / (1024*1024):.2f} MB) and {manifest_path}")


if __name__ == "__main__":
    main()
