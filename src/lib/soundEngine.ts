import type { PrimaryWeaponId } from '../types/blockForce';

const AK47_SOUND_FILES: Record<string, string> = {
  'minecraft.explode1': '/sounds/explode1.ogg',
  'minecraft.random_pop': '/sounds/pop.ogg',
  'minecraft.stone1': '/sounds/stone1.ogg',
  'minecraft.stone2': '/sounds/stone2.ogg',
  'minecraft.stone3': '/sounds/stone3.ogg',
  'minecraft.stone4': '/sounds/stone4.ogg',
  'ak47.draw': '/assets/aistudio/ak47_draw_35b2b4f7.ogg',
  'ak47.put_away': '/assets/aistudio/ak47_put_away_3c85688f.ogg',
  'ak47.shoot': '/assets/aistudio/ak47_shoot_898aabdd.ogg',
  'ak47.shoot_3p': '/assets/aistudio/ak47_shoot_3p_9ee735a4.ogg',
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
  // AI AWP Sniper Rifle
  'ai_awp.draw': '/assets/aistudio/ai_awp_draw_8406f87a.ogg',
  'ai_awp.shoot': '/assets/aistudio/ai_awp_shoot_812070a1.ogg',
  'ai_awp.shoot_3p': '/assets/aistudio/ai_awp_shoot_3p_38960db1.ogg',
  'ai_awp.raise_first_rattle': '/assets/aistudio/ai_awp_raise_first_rattle_4f7207d8.ogg',
  'ai_awp.rechamber_out': '/assets/aistudio/ai_awp_rechamber_out_12738ca0.ogg',
  'ai_awp.rechember_ejectclick': '/assets/aistudio/ai_awp_reload_ejectclick_e9b65d00.ogg',
  'ai_awp.rechamber_in': '/assets/aistudio/ai_awp_rechamber_in_38bcefd8.ogg',
  'ai_awp.rechamber_end': '/assets/aistudio/ai_awp_rechamber_end_782f16d4.ogg',
  'ai_awp.reload_raise': '/assets/aistudio/ai_awp_reload_raise_9aad1a2a.ogg',
  'ai_awp.reload_raise1': '/assets/aistudio/ai_awp_reload_raise1_6ef08628.ogg',
  'ai_awp.reload_rattle': '/assets/aistudio/ai_awp_reload_rattle_e30204b8.ogg',
  'ai_awp.reload_ejectclick': '/assets/aistudio/ai_awp_reload_ejectclick_e9b65d00.ogg',
  'ai_awp.reload_magout': '/assets/aistudio/ai_awp_reload_magout_0ca8a97a.ogg',
  'ai_awp.reload_maghit': '/assets/aistudio/ai_awp_reload_maghit_0f1300a0.ogg',
  'ai_awp.reload_magin': '/assets/aistudio/ai_awp_reload_magin_8c1f272f.ogg',
  'ai_awp.reload_fast_mvmnt': '/assets/aistudio/ai_awp_reload_fast_mvmnt_93431557.ogg',
  'ai_awp.reload_end': '/assets/aistudio/ai_awp_reload_end_c0a2dbd7.ogg',
  'ai_awp.reload_empty_rattle': '/assets/aistudio/ai_awp_reload_empty_rattle_fc037423.ogg',
  'ai_awp.reload_empty_fast_01_rattle': '/assets/aistudio/ai_awp_reload_empty_fast_01_rattle_df17ca69.ogg',
  'ai_awp.reload_empty_magout': '/assets/aistudio/ai_awp_reload_empty_magout_3c486f75.ogg',
  'ai_awp.reload_empty_mag_drop': '/assets/aistudio/ai_awp_reload_empty_mag_drop_72784abe.ogg',
  'ai_awp.reload_empty_fast_maghit': '/assets/aistudio/ai_awp_reload_empty_fast_maghit_f1f45318.ogg',
  'ai_awp.reload_empty_maghit_01': '/assets/aistudio/ai_awp_reload_empty_maghit_01_49d7381b.ogg',
  'ai_awp.reload_empty_magin': '/assets/aistudio/ai_awp_reload_empty_magin_8ad85a78.ogg',
  'ai_awp.reload_empty_boltclose': '/assets/aistudio/ai_awp_reload_empty_boltclose_32656099.ogg',
  'ai_awp.reload_empty_end': '/assets/aistudio/ai_awp_reload_empty_end_7de93c65.ogg',
  'ai_awp.inspect_raise': '/assets/aistudio/ai_awp_inspect_raise_7655da6c.ogg',
  'ai_awp.inspect_boltback': '/assets/aistudio/ai_awp_inspect_boltback_35716e9f.ogg',
  'ai_awp.inspect_empty_magpalmhit': '/assets/aistudio/ai_awp_inspect_empty_magpalmhit_c0936502.ogg',
  'ai_awp.inspect_end': '/assets/aistudio/ai_awp_inspect_end_8f925a11.ogg',
  'ai_awp.inspect_fast_mvmnt': '/assets/aistudio/ai_awp_reload_fast_mvmnt_93431557.ogg',
  'ai_awp.inspect_fast_tilt': '/assets/aistudio/ai_awp_inspect_fast_tilt_e2efcfc0.ogg',
  'ai_awp.inspect_load_mvmnt': '/assets/aistudio/ai_awp_inspect_load_mvmnt_7d7e7167.ogg',
  'ai_awp.inspect_loadround': '/assets/aistudio/ai_awp_inspect_loadround_0326313f.ogg',
  'ai_awp.inspect_mag_tilt': '/assets/aistudio/ai_awp_inspect_mag_tilt_c515b3c8.ogg',
  'ai_awp.inspect_maghit': '/assets/aistudio/ai_awp_inspect_maghit_85aaf944.ogg',
  'ai_awp.inspect_magin_01': '/assets/aistudio/ai_awp_inspect_magin_01_119f6458.ogg',
  'ai_awp.inspect_magin_02': '/assets/aistudio/ai_awp_inspect_magin_02_7c190555.ogg',
  'ai_awp.inspect_rattle': '/assets/aistudio/ai_awp_inspect_rattle_6b8d46eb.ogg',
  'ai_awp.inspect_rattle_catchbullet': '/assets/aistudio/ai_awp_inspect_rattle_catchbullet_7836b15c.ogg',
  // Remington M870 Pump-Action Shotgun
  'm870.shoot': '/assets/aistudio/shoot_f343b365.ogg',
  'm870.draw': '/assets/aistudio/draw_5fe6f342.ogg',
  'm870.inspect': '/assets/aistudio/inspect_250b289b.ogg',
  'm870.reload_intro': '/assets/aistudio/reload_intro_185d2361.ogg',
  'm870.reload_start': '/assets/aistudio/reload_intro_185d2361.ogg',
  'm870.reload_shell': '/assets/aistudio/reload_48269776.ogg',
  'm870.reload': '/assets/aistudio/reload_48269776.ogg',
  'm870.reload_finish': '/assets/aistudio/reload_finish_eb89ccc3.ogg',
  'm870.reload_empty_finish': '/assets/aistudio/reload_empty_finish_2c1d4d5f.ogg',
  // Combat, Feedback & Ambience SFX
  'sfx.death': '/assets/aistudio/death_cee245f4.ogg',
  'sfx.death_distant': '/assets/aistudio/death_distant_97b8f2d4.ogg',
  'sfx.headshot': '/assets/aistudio/headshot_224884c4.ogg',
  'sfx.heartbeat': '/assets/aistudio/heartbeat_f60a24b8.ogg',
  'sfx.hit1': '/assets/aistudio/hit1_94e96d29.ogg',
  'sfx.hit2': '/assets/aistudio/hit2_38e9cf3b.ogg',
  'sfx.hit3': '/assets/aistudio/hit3_646aa508.ogg',
  'sfx.hurt0': '/assets/aistudio/hurt_0_fa46a47f.ogg',
  'sfx.hurt1': '/assets/aistudio/hurt_1_50f8d4be.ogg',
  'sfx.hurt2': '/assets/aistudio/hurt_2_1dc8941a.ogg',
  'sfx.hurt3': '/assets/aistudio/hurt_3_6a726c30.ogg',
  'sfx.hurt4': '/assets/aistudio/hurt_4_d70a4c61.ogg',
  'sfx.kill': '/assets/aistudio/kill_fca997a4.ogg',
  // Footsteps - Grass
  'step.grass1': '/assets/aistudio/grass1_dba21997.ogg',
  'step.grass2': '/assets/aistudio/grass2_95243b76.ogg',
  'step.grass3': '/assets/aistudio/grass3_cd2de645.ogg',
  'step.grass4': '/assets/aistudio/grass4_4056272a.ogg',
  'step.grass5': '/assets/aistudio/grass5_fc50ba6d.ogg',
  'step.grass6': '/assets/aistudio/grass6_4d6ae0fc.ogg',
  // Footsteps - Stone / Concrete / Metal
  'step.stone1': '/assets/aistudio/stone1_c352c573.ogg',
  'step.stone2': '/assets/aistudio/stone2_262c9eb6.ogg',
  'step.stone3': '/assets/aistudio/stone3_ec78280c.ogg',
  'step.stone4': '/assets/aistudio/stone4_ef2bc956.ogg',
  'step.stone5': '/assets/aistudio/stone5_c85341d4.ogg',
  'step.stone6': '/assets/aistudio/stone6_27f92fa4.ogg',
};

const HIT_KEYS = ['sfx.hit1', 'sfx.hit2', 'sfx.hit3'] as const;
const HURT_KEYS = ['sfx.hurt0', 'sfx.hurt1', 'sfx.hurt2', 'sfx.hurt3', 'sfx.hurt4'] as const;
const GRASS_STEP_KEYS = [
  'step.grass1',
  'step.grass2',
  'step.grass3',
  'step.grass4',
  'step.grass5',
  'step.grass6',
] as const;
const STONE_STEP_KEYS = [
  'step.stone1',
  'step.stone2',
  'step.stone3',
  'step.stone4',
  'step.stone5',
  'step.stone6',
] as const;
const COMBAT_SOUND_PREFIXES = ['sfx.', 'step.'] as const;

class BlockForceSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.7;
  private rawBuffers = new Map<string, ArrayBuffer>();
  private decodedBuffers = new Map<string, AudioBuffer>();
  private pendingFetches = new Map<string, Promise<ArrayBuffer | null>>();
  private pendingDecodes = new Map<string, Promise<AudioBuffer | null>>();
  private activeFoleySources = new Set<AudioBufferSourceNode>();
  private preloadedPrefixes = new Set<string>();
  private lastHitIdx = -1;
  private lastHurtIdx = -1;
  private lastGrassIdx = -1;
  private lastStoneIdx = -1;
  private heartbeatSource: AudioBufferSourceNode | null = null;
  private heartbeatGain: GainNode | null = null;
  private heartbeatActive = false;
  private heartbeatPending = false;
  private heartbeatTargetGain = 0;
  private heartbeatTargetRate = 1;

  private decodeQueueScheduled = false;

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
    if (this.decodeQueueScheduled) return;
    this.decodeQueueScheduled = true;

    const drainNext = () => {
      const pendingKeys: string[] = [];
      for (const key of Object.keys(AK47_SOUND_FILES)) {
        if (
          this.rawBuffers.has(key) &&
          !this.decodedBuffers.has(key) &&
          !this.pendingDecodes.has(key)
        ) {
          pendingKeys.push(key);
          if (pendingKeys.length >= 2) break;
        }
      }

      if (pendingKeys.length === 0) {
        this.decodeQueueScheduled = false;
        return;
      }

      void Promise.all(pendingKeys.map((key) => this.ensureDecodedBuffer(key, ctx))).then(() => {
        if (typeof window !== 'undefined') {
          window.setTimeout(drainNext, 45);
        } else {
          this.decodeQueueScheduled = false;
        }
      });
    };

    if (typeof window !== 'undefined') {
      window.setTimeout(drainNext, 80);
    } else {
      this.decodeQueueScheduled = false;
    }
  }

  preloadWeaponSounds(weaponId: PrimaryWeaponId): void {
    if (typeof fetch === 'undefined') return;
    const prefix =
      weaponId === 'awp'
        ? 'ai_awp.'
        : weaponId === 'm870'
          ? 'm870.'
          : 'ak47.';
    if (this.preloadedPrefixes.has(prefix)) return;
    this.preloadedPrefixes.add(prefix);
    const keys = Object.keys(AK47_SOUND_FILES).filter((k) => k.startsWith(prefix));
    void Promise.all(keys.map((k) => this.fetchSoundRaw(k))).then(() => {
      if (this.ctx) {
        this.flushDecodeQueue(this.ctx);
      }
    });
  }

  preloadAk47Sounds(): void {
    this.preloadWeaponSounds('ak47');
  }

  preloadCombatSounds(): void {
    if (typeof fetch === 'undefined') return;
    if (this.preloadedPrefixes.has('combat_all')) return;
    this.preloadedPrefixes.add('combat_all');
    const keys = Object.keys(AK47_SOUND_FILES).filter((k) =>
      COMBAT_SOUND_PREFIXES.some((prefix) => k.startsWith(prefix)),
    );
    void Promise.all(keys.map((k) => this.fetchSoundRaw(k))).then(() => {
      if (this.ctx) {
        this.flushDecodeQueue(this.ctx);
      }
    });
  }

  configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.enabled || this.volume <= 0.001) {
      this.stopHeartbeat();
    } else if (this.heartbeatGain && this.ctx && this.heartbeatActive) {
      this.heartbeatGain.gain.setTargetAtTime(
        this.heartbeatTargetGain * this.volume,
        this.ctx.currentTime,
        0.06,
      );
    }
  }

  unlock(): void {
    this.preloadWeaponSounds('ak47');
    this.preloadCombatSounds();
    const ctx = this.ensureContext();
    const mcKeys = [
      'minecraft.explode1',
      'minecraft.random_pop',
      'minecraft.stone1',
      'minecraft.stone2',
      'minecraft.stone3',
      'minecraft.stone4',
    ];
    for (const key of mcKeys) {
      if (ctx) {
        void this.ensureDecodedBuffer(key, ctx);
      } else {
        void this.fetchSoundRaw(key);
      }
    }
  }

  stopWeaponFoley(): void {
    this.activeFoleySources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    });
    this.activeFoleySources.clear();
  }

  stopAk47Foley(): void {
    this.stopWeaponFoley();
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

  private playMcBuffer(key: string, volumeMult = 0.9, playbackRate = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const playNow = (buffer: AudioBuffer) => {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = playbackRate;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0, Math.min(1.2, volumeMult * this.volume)), ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(ctx.currentTime);
      } catch {
        // Ignore playback errors on closed/interrupted contexts
      }
    };

    const cached = this.decodedBuffers.get(key);
    if (cached) {
      playNow(cached);
      return;
    }

    void this.ensureDecodedBuffer(key, ctx).then((buffer) => {
      if (buffer && this.enabled && this.volume > 0.001) {
        playNow(buffer);
      }
    });
  }

  playClick(): void {
    const rate = 0.94 + Math.random() * 0.14;
    this.playMcBuffer('minecraft.random_pop', 0.58, rate);
  }

  playBlockDrop(pitchOffset = 0): void {
    const idx = 1 + Math.floor(Math.random() * 4);
    const rate = Math.max(0.75, Math.min(1.22, 0.8 + pitchOffset * 0.032 + (Math.random() - 0.5) * 0.06));
    this.playMcBuffer(`minecraft.stone${idx}`, 0.88, rate);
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

  playShot(weaponId: PrimaryWeaponId): void {
    const isAwp = weaponId === 'awp';
    const isM870 = weaponId === 'm870';
    const cue = isAwp
      ? 'ai_awp.shoot'
      : isM870
        ? 'm870.shoot'
        : 'ak47.shoot';
    if (this.playAk47Cue(cue, isAwp ? 0.96 : isM870 ? 0.94 : 0.88, false)) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Fallback punchy rifle/sniper/shotgun report while OGG buffer decodes
    osc.type = isAwp ? 'triangle' : isM870 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(isAwp ? 135 : isM870 ? 112 : 195, now);
    osc.frequency.exponentialRampToValueAtTime(
      isAwp ? 28 : isM870 ? 24 : 48,
      now + (isAwp ? 0.24 : isM870 ? 0.22 : 0.11),
    );
    gain.gain.setValueAtTime((isAwp ? 0.28 : isM870 ? 0.3 : 0.18) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isAwp ? 0.28 : isM870 ? 0.25 : 0.12));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isAwp ? 0.3 : isM870 ? 0.27 : 0.13));

    const dur = isAwp ? 0.22 : isM870 ? 0.2 : 0.085;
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
    filter.frequency.value = isAwp ? 1650 : isM870 ? 1350 : 2100;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime((isAwp ? 0.26 : isM870 ? 0.28 : 0.16) * this.volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  playEnemyShot(distanceToPlayer: number, weaponId: PrimaryWeaponId = 'ak47'): void {
    const atten = Math.max(0.08, 1 - distanceToPlayer / 38);
    const cue =
      weaponId === 'awp'
        ? 'ai_awp.shoot_3p'
        : weaponId === 'm870'
          ? 'm870.shoot'
          : 'ak47.shoot_3p';
    this.playAk47Cue(cue, (weaponId === 'm870' ? 0.48 : 0.45) * atten, false);
  }

  private pickNonRepeatingIndex(length: number, prevIdx: number): number {
    if (length <= 1) return 0;
    let idx = Math.floor(Math.random() * length);
    if (idx === prevIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (length - 1))) % length;
    }
    return idx;
  }

  playHit(killed = false, headshot = false): void {
    const queueDecode = (key: string) => {
      const ctx = this.ensureContext();
      if (ctx) {
        void this.ensureDecodedBuffer(key, ctx);
      }
    };

    if (killed) {
      if (this.decodedBuffers.has('sfx.kill')) {
        this.playMcBuffer('sfx.kill', 0.9, 0.98 + Math.random() * 0.04);
        if (headshot) {
          this.playMcBuffer('sfx.headshot', 0.68, 0.98 + Math.random() * 0.05);
        }
        return;
      }
      queueDecode('sfx.kill');
      if (headshot) queueDecode('sfx.headshot');
    } else if (headshot) {
      if (this.decodedBuffers.has('sfx.headshot')) {
        this.playMcBuffer('sfx.headshot', 0.92, 0.97 + Math.random() * 0.06);
        return;
      }
      queueDecode('sfx.headshot');
    } else {
      const idx = this.pickNonRepeatingIndex(HIT_KEYS.length, this.lastHitIdx);
      this.lastHitIdx = idx;
      const key = HIT_KEYS[idx];
      if (this.decodedBuffers.has(key)) {
        this.playMcBuffer(key, 0.78, 0.94 + Math.random() * 0.12);
        return;
      }
      queueDecode(key);
    }

    // Subtle synthesized fallback only before the OGG buffer finishes decoding
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = killed ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(killed ? 620 : headshot ? 1120 : 900, now);
    osc.frequency.exponentialRampToValueAtTime(killed ? 980 : 520, now + (killed ? 0.11 : 0.05));
    gain.gain.setValueAtTime((killed ? 0.1 : 0.075) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (killed ? 0.14 : 0.06));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (killed ? 0.15 : 0.07));
  }

  playHurt(): void {
    const idx = this.pickNonRepeatingIndex(HURT_KEYS.length, this.lastHurtIdx);
    this.lastHurtIdx = idx;
    const rate = 0.95 + Math.random() * 0.1;
    this.playMcBuffer(HURT_KEYS[idx], 0.88, rate);
  }

  playDeath(distant = false, distanceToPlayer = 0): void {
    if (distant) {
      const atten = Math.max(0.18, Math.min(0.9, 1 - distanceToPlayer / 42));
      const rate = 0.95 + Math.random() * 0.1;
      this.playMcBuffer('sfx.death_distant', 0.82 * atten, rate);
    } else {
      this.playMcBuffer('sfx.death', 0.96, 1.0);
    }
  }

  playFootstep(surface: 'grass' | 'stone', volumeMult = 0.44): void {
    const keys = surface === 'grass' ? GRASS_STEP_KEYS : STONE_STEP_KEYS;
    const prevIdx = surface === 'grass' ? this.lastGrassIdx : this.lastStoneIdx;
    const idx = this.pickNonRepeatingIndex(keys.length, prevIdx);
    if (surface === 'grass') {
      this.lastGrassIdx = idx;
    } else {
      this.lastStoneIdx = idx;
    }
    const rate = 0.92 + Math.random() * 0.16;
    this.playMcBuffer(keys[idx], volumeMult, rate);
  }

  setHeartbeatState(active: boolean, intensity = 0.5, playbackRate = 1.0): void {
    if (!active || !this.enabled || this.volume <= 0.001) {
      this.stopHeartbeat();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.heartbeatActive = true;
    this.heartbeatTargetGain = Math.max(0.12, Math.min(0.92, intensity));
    this.heartbeatTargetRate = Math.max(0.85, Math.min(1.45, playbackRate));

    if (this.heartbeatSource && this.heartbeatGain) {
      try {
        this.heartbeatGain.gain.setTargetAtTime(
          this.heartbeatTargetGain * this.volume,
          ctx.currentTime,
          0.08,
        );
        this.heartbeatSource.playbackRate.setTargetAtTime(
          this.heartbeatTargetRate,
          ctx.currentTime,
          0.12,
        );
      } catch {
        // Ignore parameter scheduling errors
      }
      return;
    }

    if (this.heartbeatPending) return;
    const startLoop = (buffer: AudioBuffer) => {
      if (!this.heartbeatActive || !this.enabled || this.volume <= 0.001 || this.heartbeatSource) {
        return;
      }
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.playbackRate.value = this.heartbeatTargetRate;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(
          this.heartbeatTargetGain * this.volume,
          ctx.currentTime + 0.16,
        );
        src.connect(gain);
        gain.connect(ctx.destination);
        src.onended = () => {
          if (this.heartbeatSource === src) {
            this.heartbeatSource = null;
            this.heartbeatGain = null;
          }
        };
        src.start(ctx.currentTime);
        this.heartbeatSource = src;
        this.heartbeatGain = gain;
      } catch {
        // Ignore interrupted audio context
      }
    };

    const cached = this.decodedBuffers.get('sfx.heartbeat');
    if (cached) {
      startLoop(cached);
      return;
    }
    this.heartbeatPending = true;
    void this.ensureDecodedBuffer('sfx.heartbeat', ctx)
      .then((buffer) => {
        if (buffer) startLoop(buffer);
      })
      .finally(() => {
        this.heartbeatPending = false;
      });
  }

  stopHeartbeat(): void {
    this.heartbeatActive = false;
    this.heartbeatTargetGain = 0;
    const src = this.heartbeatSource;
    const gain = this.heartbeatGain;
    this.heartbeatSource = null;
    this.heartbeatGain = null;
    if (src) {
      try {
        if (gain && this.ctx) {
          gain.gain.cancelScheduledValues(this.ctx.currentTime);
          gain.gain.setValueAtTime(gain.gain.value, this.ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.05);
          src.stop(this.ctx.currentTime + 0.06);
        } else {
          src.stop();
        }
      } catch {
        // Ignore already stopped source
      }
    }
  }

  playBodyThud(intensity = 0.85): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const amp = Math.max(0.15, Math.min(1, intensity)) * this.volume;

    // Low chest/body floor thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.16);
    gain.gain.setValueAtTime(0.32 * amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    // Subtle cloth/gear rustle burst
    const dur = 0.11;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.34));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22 * amp, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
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

  playShellClink(isHeavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const baseFreq = (isHeavy ? 2350 : 3450) + Math.random() * 680;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc2.frequency.setValueAtTime(baseFreq * 1.47, now);
    gain.gain.setValueAtTime((isHeavy ? 0.042 : 0.026) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + (isHeavy ? 0.11 : 0.075));
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + (isHeavy ? 0.12 : 0.085));
    osc2.stop(now + (isHeavy ? 0.12 : 0.085));
  }

  playMagDrop(isHeavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isHeavy ? 290 : 370, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    gain.gain.setValueAtTime((isHeavy ? 0.09 : 0.065) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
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

  playGrenadeThrow(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Pin click
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1650, now);
    clickOsc.frequency.exponentialRampToValueAtTime(620, now + 0.035);
    clickGain.gain.setValueAtTime(0.08 * this.volume, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.05);

    // Swoosh throw
    const dur = 0.14;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now + 0.02);
  }

  playGrenadeBounce(dist = 4): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const atten = Math.max(0.06, Math.min(1, 1 - dist / 28));
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = 920 + Math.random() * 240;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.56, now + 0.055);
    gain.gain.setValueAtTime(0.075 * atten * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playFlashbangBang(dist = 4, ringIntensity = 0.7): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const atten = Math.max(0.14, Math.min(1, 1 - dist / 34));

    // Concussive crack burst
    const dur = 0.34;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.1);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 520;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.36 * atten * this.volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Subtle tactical tinnitus whistle when player is close/facing flash
    if (ringIntensity > 0.15) {
      const ringDur = 0.75 + ringIntensity * 0.85;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3650, now);
      gain.gain.setValueAtTime(0.048 * ringIntensity * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + ringDur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + ringDur + 0.05);
    }
  }

  playMatchFoundExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const playBuffer = (buffer: AudioBuffer) => {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0, Math.min(1, 0.95 * this.volume)), ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(ctx.currentTime);
      } catch {
        // Ignore playback errors on closed/interrupted contexts
      }
    };

    const cached = this.decodedBuffers.get('minecraft.explode1');
    if (cached) {
      playBuffer(cached);
      return;
    }

    void this.ensureDecodedBuffer('minecraft.explode1', ctx).then((buffer) => {
      if (buffer && this.enabled && this.volume > 0.001) {
        playBuffer(buffer);
      }
    });
  }
}

export const soundEngine = new BlockForceSoundEngine();
