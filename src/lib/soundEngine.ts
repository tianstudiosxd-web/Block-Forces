import type { PrimaryWeaponId } from '../types/blockForce';

const AK47_SOUND_FILES: Record<string, string> = {
  'ak47.draw': '/assets/aistudio/ak47_draw_35b2b4f7.ogg',
  'ak47.put_away': '/assets/aistudio/ak47_put_away_3c85688f.ogg',
  'ak47.shoot': '/assets/aistudio/ak47_shoot_898aabdd.ogg',
  'ak47.shoot_3p': '/assets/aistudio/ak47_shoot_3p_9ee735a4.ogg',
  'ak47.silence': '/assets/aistudio/ak47_silence_18beec54.ogg',
  'ak47.silence_3p': '/assets/aistudio/ak47_silence_3p_e770e748.ogg',
  // Empty reload
  'ak47.reload_empty_up': '/assets/aistudio/ak47_reload_empty_up_eaf680df.ogg',
  'ak47.reload_empty_maghit': '/assets/aistudio/ak47_reload_empty_maghit_d41db5fb.ogg',
  'ak47.reload_empty_magout': '/assets/aistudio/ak47_reload_empty_magout_0e52148d.ogg',
  'ak47.reload_empty_magbump': '/assets/aistudio/ak47_reload_empty_magbump_30d85203.ogg',
  'ak47.reload_empty_magin': '/assets/aistudio/ak47_reload_empty_magin_3fda50c4.ogg',
  'ak47.reload_empty_mag_drop': '/assets/aistudio/ak47_reload_empty_mag_drop_999e1228.ogg',
  'ak47.reload_empty_chamber': '/assets/aistudio/ak47_reload_empty_chamber_0fa9d1c3.ogg',
  'ak47.reload_empty_mvt': '/assets/aistudio/ak47_reload_empty_mvt_116721fc.ogg',
  'ak47.reload_empty_shoulder': '/assets/aistudio/ak47_reload_empty_shoulder_92b58d1d.ogg',
  // Tactical reload
  'ak47.reload_raise_shoulder': '/assets/aistudio/ak47_reload_raise_shoulder_e5d986f8.ogg',
  'ak47.reload_magout': '/assets/aistudio/ak47_reload_magout_9fe19a23.ogg',
  'ak47.reload_mvt': '/assets/aistudio/ak47_reload_mvt_e6c2b6bd.ogg',
  'ak47.reload_magin': '/assets/aistudio/ak47_reload_magin_054bf166.ogg',
  'ak47.reload_mvt2': '/assets/aistudio/ak47_reload_mvt2_8f9241cd.ogg',
  'ak47.reload_shoulder': '/assets/aistudio/ak47_reload_shoulder_c56b2220.ogg',
  // Inspect & empty inspect
  'ak47.inspect_up': '/assets/aistudio/ak47_inspect_up_67d38753.ogg',
  'ak47.inspect_raise_grab': '/assets/aistudio/ak47_inspect_raise_grab_e01ba0b2.ogg',
  'ak47.inspect_magout': '/assets/aistudio/ak47_inspect_magout_1a8021f3.ogg',
  'ak47.inspect_mvt': '/assets/aistudio/ak47_inspect_mvt_819567b2.ogg',
  'ak47.inspect_magbump': '/assets/aistudio/ak47_inspect_magbump_e7aa4ae0.ogg',
  'ak47.inspect_magin': '/assets/aistudio/ak47_inspect_magin_c97f2130.ogg',
  'ak47.inspect_turn': '/assets/aistudio/ak47_inspect_turn_1b498d10.ogg',
  'ak47.inspect_pull': '/assets/aistudio/ak47_inspect_pull_f95e94b7.ogg',
  'ak47.inspect_release': '/assets/aistudio/ak47_inspect_release_f98dfee8.ogg',
  'ak47.inspect_hit': '/assets/aistudio/ak47_inspect_hit_5ed2fac5.ogg',
  'ak47.inspect_over': '/assets/aistudio/ak47_inspect_over_2aaac3d4.ogg',
  'ak47.inspect_empty_chamber': '/assets/aistudio/ak47_inspect_empty_chamber_f5b3f954.ogg',
  'ak47.inspect_empty_release': '/assets/aistudio/ak47_inspect_empty_release_38d2a38a.ogg',
};

class BlockForceSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.7;
  private rawBuffers = new Map<string, ArrayBuffer>();
  private decodedBuffers = new Map<string, AudioBuffer>();
  private pendingFetches = new Map<string, Promise<ArrayBuffer | null>>();
  private pendingDecodes = new Map<string, Promise<AudioBuffer | null>>();
  private activeFoleySources = new Set<AudioBufferSourceNode>();
  private preloadStarted = false;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.flushDecodeQueue(this.ctx);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private async fetchSoundRaw(key: string): Promise<ArrayBuffer | null> {
    const existing = this.rawBuffers.get(key);
    if (existing) return existing;
    const inflight = this.pendingFetches.get(key);
    if (inflight) return inflight;
    const url = AK47_SOUND_FILES[key];
    if (!url || typeof fetch === 'undefined') return null;

    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (buf) this.rawBuffers.set(key, buf);
        return buf;
      })
      .catch(() => null)
      .finally(() => {
        this.pendingFetches.delete(key);
      });

    this.pendingFetches.set(key, promise);
    return promise;
  }

  private async ensureDecodedBuffer(key: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.decodedBuffers.get(key);
    if (cached) return cached;
    const inflight = this.pendingDecodes.get(key);
    if (inflight) return inflight;

    const promise = (async () => {
      const raw = await this.fetchSoundRaw(key);
      if (!raw) return null;
      try {
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.decodedBuffers.set(key, decoded);
        return decoded;
      } catch {
        return null;
      }
    })().finally(() => {
      this.pendingDecodes.delete(key);
    });

    this.pendingDecodes.set(key, promise);
    return promise;
  }

  private flushDecodeQueue(ctx: AudioContext): void {
    for (const key of Object.keys(AK47_SOUND_FILES)) {
      if (this.rawBuffers.has(key) && !this.decodedBuffers.has(key) && !this.pendingDecodes.has(key)) {
        void this.ensureDecodedBuffer(key, ctx);
      }
    }
  }

  preloadAk47Sounds(): void {
    if (this.preloadStarted || typeof fetch === 'undefined') return;
    this.preloadStarted = true;
    const keys = Object.keys(AK47_SOUND_FILES);
    void Promise.all(keys.map((k) => this.fetchSoundRaw(k))).then(() => {
      if (this.ctx) {
        this.flushDecodeQueue(this.ctx);
      }
    });
  }

  configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  unlock(): void {
    this.preloadAk47Sounds();
    this.ensureContext();
  }

  stopAk47Foley(): void {
    this.activeFoleySources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    });
    this.activeFoleySources.clear();
  }

  playAk47Cue(effectName: string, volumeMult = 0.85, trackAsFoley = true): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const buffer = this.decodedBuffers.get(effectName);
    if (!buffer) {
      // Trigger lazy decode for subsequent cues without delaying current frame
      if (AK47_SOUND_FILES[effectName]) {
        void this.ensureDecodedBuffer(effectName, ctx);
      }
      return false;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    // Slight organic pitch variation on gunfire only
    if (!trackAsFoley) {
      src.playbackRate.value = 0.97 + Math.random() * 0.06;
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0, Math.min(1.2, volumeMult)) * this.volume, ctx.currentTime);
    src.connect(gain);
    gain.connect(ctx.destination);

    if (trackAsFoley) {
      this.activeFoleySources.add(src);
      src.onended = () => {
        this.activeFoleySources.delete(src);
      };
    }
    src.start(ctx.currentTime);
    return true;
  }

  playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.08 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playBlockDrop(pitchOffset = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = 140 + pitchOffset * 10;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(0.24 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // Crisp stone snap noise burst
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 950;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11 * this.volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  playShimmer(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08 * this.volume, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playShot(_weaponId: PrimaryWeaponId): void {
    if (this.playAk47Cue('ak47.shoot', 0.88, false)) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Fallback punchy AK-47 rifle report while OGG buffer decodes
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    gain.gain.setValueAtTime(0.18 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    const dur = 0.085;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2100;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16 * this.volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  playEnemyShot(distanceToPlayer: number): void {
    const atten = Math.max(0.08, 1 - distanceToPlayer / 38);
    this.playAk47Cue('ak47.shoot_3p', 0.45 * atten, false);
  }

  playHit(killed = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = killed ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(killed ? 620 : 900, now);
    osc.frequency.exponentialRampToValueAtTime(killed ? 980 : 520, now + (killed ? 0.11 : 0.05));
    gain.gain.setValueAtTime((killed ? 0.12 : 0.09) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (killed ? 0.14 : 0.06));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (killed ? 0.15 : 0.07));
  }

  playExplosion(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const amp = Math.max(0.28, Math.min(1.15, intensity)) * this.volume;

    // 1. Sub-bass chest punch (96 Hz -> 22 Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(98, now);
    subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.58);
    subGain.gain.setValueAtTime(0.55 * amp, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.65);

    // 2. Sharp Minecraft TNT blast crack transient
    const crackDur = 0.14;
    const crackLen = Math.floor(ctx.sampleRate * crackDur);
    const crackBuf = ctx.createBuffer(1, crackLen, ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackLen; i++) {
      crackData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (crackLen * 0.18));
    }
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = crackBuf;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(1400, now);
    crackFilter.Q.value = 0.7;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.42 * amp, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);
    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(ctx.destination);
    crackSrc.start(now);

    // 3. Deep rolling thunder / shockwave rumble tail
    const rumbleDur = 1.25;
    const rumbleLen = Math.floor(ctx.sampleRate * rumbleDur);
    const rumbleBuf = ctx.createBuffer(1, rumbleLen, ctx.sampleRate);
    const rumbleData = rumbleBuf.getChannelData(0);
    for (let i = 0; i < rumbleLen; i++) {
      rumbleData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (rumbleLen * 0.34));
    }
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = rumbleBuf;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(680, now);
    rumbleFilter.frequency.exponentialRampToValueAtTime(55, now + rumbleDur);
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.48 * amp, now);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + rumbleDur);
    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(ctx.destination);
    rumbleSrc.start(now);

    // 4. Scattered voxel debris pops after the blast
    [0.16, 0.27, 0.41, 0.56].forEach((offset, idx) => {
      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'triangle';
      const t = now + offset;
      popOsc.frequency.setValueAtTime(220 - idx * 32, t);
      popOsc.frequency.exponentialRampToValueAtTime(62, t + 0.08);
      popGain.gain.setValueAtTime(0.11 * amp, t);
      popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      popOsc.connect(popGain);
      popGain.connect(ctx.destination);
      popOsc.start(t);
      popOsc.stop(t + 0.1);
    });
  }

  playClaim(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07 * this.volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [220, 320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06 * this.volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    });
  }
}

export const soundEngine = new BlockForceSoundEngine();
