// 《猪猪公寓》Web 移植版 - 原版 BGM + Web Audio 合成音效系统
class PigAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmMuted = false;
    this.currentTrack = null;
    this.audioEls = {};
    this.unlocked = false;

    const audioMap = (window.PIG_ASSETS && window.PIG_ASSETS.audio) || {};
    for (const [key, info] of Object.entries(audioMap)) {
      const el = new Audio(info.src);
      el.loop = true;
      el.volume = 0.36;
      el.preload = "none";
      this.audioEls[key] = el;
    }
  }

  unlock() {
    if (!this.ctx && !this.contextUnavailable) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      // Embedded browsers can disable Web Audio independently of media playback.
      try {
        if (AudioCtx) this.ctx = new AudioCtx();
      } catch {
        this.contextUnavailable = true;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    if (this.currentTrack && !this.muted && !this.bgmMuted) {
      const el = this.audioEls[this.currentTrack];
      if (el && el.paused) el.play().catch(() => {});
    }
  }

  playBgm(trackKey) {
    if (this.currentTrack === trackKey) {
      if (this.unlocked && !this.muted && !this.bgmMuted) {
        const el = this.audioEls[trackKey];
        if (el && el.paused) el.play().catch(() => {});
      }
      return;
    }
    for (const [k, el] of Object.entries(this.audioEls)) {
      if (k !== trackKey) {
        el.pause();
        el.currentTime = 0;
      }
    }
    this.currentTrack = trackKey;
    if (!trackKey || this.muted || this.bgmMuted || !this.unlocked) return;
    const el = this.audioEls[trackKey];
    if (el) el.play().catch(() => {});
  }

  pauseBgm() {
    for (const el of Object.values(this.audioEls)) el.pause();
  }

  resumeBgm() {
    if (this.currentTrack && !this.muted && !this.bgmMuted && this.unlocked) {
      const el = this.audioEls[this.currentTrack];
      if (el) el.play().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.pauseBgm();
    else this.resumeBgm();
    return this.muted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    if (this.bgmMuted) this.pauseBgm();
    else this.resumeBgm();
    return this.bgmMuted;
  }

  _tone(freq, endFreq, dur, type = "sine", gainVal = 0.14, delay = 0) {
    if (this.muted || !this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {}
  }

  _noise(dur, freq = 900, q = 1.2, gainVal = 0.14, delay = 0, endFreq = null) {
    if (this.muted || !this.ctx) return;
    try {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.max(1, Math.floor(sampleRate * dur));
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

      const t0 = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(freq, t0);
      if (endFreq !== null && endFreq !== freq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), t0 + dur);
      }
      filter.Q.value = q;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch {}
  }

  sfx(name) {
    if (this.muted) return;
    this.unlock();
    switch (name) {
      case "jump":
        this._tone(260, 560, 0.13, "triangle", 0.12);
        break;
      case "slash":
        this._tone(520, 170, 0.11, "sawtooth", 0.09);
        this._noise(0.08, 2200, 0.9, 0.05);
        break;
      case "whirlwind":
        this._noise(0.45, 420, 1.8, 0.13, 0, 1800);
        this._tone(220, 520, 0.22, "sawtooth", 0.06, 0);
        this._tone(520, 220, 0.24, "sawtooth", 0.06, 0.20);
        break;
      case "laser":
        this._tone(1320, 280, 0.26, "sawtooth", 0.10);
        this._tone(880, 180, 0.24, "square", 0.06, 0.03);
        this._noise(0.22, 3000, 2.0, 0.07);
        break;
      case "water":
        this._noise(0.42, 1600, 1.1, 0.14, 0, 720);
        this._tone(360, 620, 0.16, "sine", 0.05, 0.02);
        break;
      case "explosion":
        this._tone(150, 38, 0.34, "sawtooth", 0.16);
        this._noise(0.32, 360, 0.7, 0.18, 0, 110);
        break;
      case "thunder":
        this._noise(0.38, 1200, 0.6, 0.19, 0, 160);
        this._tone(190, 42, 0.42, "sawtooth", 0.14, 0.03);
        break;
      case "slap":
        this._noise(0.09, 2400, 1.2, 0.18, 0, 800);
        this._tone(420, 140, 0.07, "square", 0.09);
        break;
      case "bounce":
        this._tone(240, 560, 0.12, "sine", 0.13);
        this._tone(560, 200, 0.10, "triangle", 0.09, 0.08);
        break;
      case "gavel":
        this._tone(190, 55, 0.26, "triangle", 0.20);
        this._tone(420, 180, 0.14, "square", 0.11);
        this._noise(0.14, 700, 1.4, 0.15);
        break;
      case "steam":
        this._noise(0.30, 2600, 0.9, 0.10, 0, 1400);
        this._tone(180, 150, 0.18, "sawtooth", 0.06);
        break;
      case "note":
        this._tone(523, 523, 0.09, "triangle", 0.11, 0);
        this._tone(659, 659, 0.09, "triangle", 0.11, 0.08);
        this._tone(784, 988, 0.13, "sine", 0.12, 0.16);
        break;
      case "teleport":
        this._tone(320, 1280, 0.09, "sine", 0.11);
        this._tone(1280, 420, 0.09, "triangle", 0.08, 0.06);
        break;
      case "heal":
        this._tone(523, 659, 0.14, "sine", 0.12, 0);
        this._tone(659, 784, 0.16, "sine", 0.12, 0.08);
        this._tone(784, 1046, 0.22, "sine", 0.12, 0.16);
        break;
      case "rock":
        this._tone(110, 45, 0.20, "sawtooth", 0.14);
        this._noise(0.18, 280, 0.8, 0.14);
        break;
      case "hit":
        this._tone(180, 65, 0.09, "square", 0.11);
        break;
      case "hurt":
        this._tone(220, 90, 0.18, "sawtooth", 0.14);
        break;
      case "coin":
        this._tone(880, 1320, 0.09, "sine", 0.12);
        this._tone(1320, 1760, 0.12, "sine", 0.10, 0.06);
        break;
      case "power":
        this._tone(440, 660, 0.12, "triangle", 0.13);
        this._tone(660, 990, 0.16, "triangle", 0.13, 0.08);
        break;
      case "dash":
        this._tone(420, 140, 0.14, "triangle", 0.11);
        break;
      case "skill":
        this._tone(340, 720, 0.18, "sawtooth", 0.10);
        this._tone(640, 320, 0.18, "triangle", 0.10, 0.08);
        break;
      case "ultimate":
        this._tone(220, 880, 0.32, "sawtooth", 0.14);
        this._tone(440, 1180, 0.40, "triangle", 0.14, 0.12);
        this._tone(110, 55, 0.45, "square", 0.10, 0.20);
        break;
      case "boss":
        this._tone(140, 90, 0.35, "sawtooth", 0.16);
        this._tone(110, 70, 0.45, "sawtooth", 0.16, 0.25);
        break;
      case "levelup":
        this._tone(523, 523, 0.12, "triangle", 0.14, 0);
        this._tone(659, 659, 0.12, "triangle", 0.14, 0.10);
        this._tone(784, 784, 0.14, "triangle", 0.14, 0.20);
        this._tone(1046, 1046, 0.26, "triangle", 0.16, 0.30);
        break;
      case "clear":
        [523, 659, 784, 1046, 1318].forEach((f, i) =>
          this._tone(f, f, 0.18, "triangle", 0.14, i * 0.09)
        );
        break;
      case "click":
        this._tone(620, 780, 0.05, "sine", 0.08);
        break;
    }
  }
}

window.PigAudio = PigAudio;
