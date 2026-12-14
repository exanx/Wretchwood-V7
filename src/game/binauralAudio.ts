import { FloorSurface, ZoneId } from './types';

export type SpatialCueKind =
  | 'whisper'
  | 'knock'
  | 'pipe_creak'
  | 'static_pop'
  | 'drip'
  | 'entity_breath'
  | 'quiet_smile_laugh'
  | 'tomb_scratch'
  | 'distant_howl'
  | 'mutant_crawl_growl'
  | 'floorboard_creak'
  | 'metal_scrape'
  | 'guttural_groan'
  | 'mutant_crawl_scrape'
  | 'mutant_light_hiss'
  | 'mutant_ragged_breath'
  | 'mutant_locker_sniff'
  | 'mutant_death_shriek'
  | 'mutant_attack_shriek'
  | 'newborn_cry'
  | 'marbas_child_voice'
  | 'marbas_snarl'
  | 'brick_scrape'
  | 'fluorescent_buzz'
  | 'surgeon_door_check'
  | 'surgeon_door_open'
  | 'surgeon_hum';

export type UiSoundKind =
  | 'click'
  | 'tape_insert'
  | 'tape_rewind'
  | 'tape_scrub'
  | 'keypad_beep'
  | 'unlock'
  | 'locked'
  | 'nv_toggle'
  | 'flashlight_toggle'
  | 'battery_load'
  | 'valve_turn'
  | 'breaker_flip'
  | 'alarm_klaxon'
  | 'chapter_sting'
  | 'blackout_collapse'
  | 'countdown_tick'
  | 'mutant_roar'
  | 'mutant_scream'
  | 'sound_overload_blast'
  | 'crucifix_ward'
  | 'revolver_shot'
  | 'revolver_empty'
  | 'revolver_reload'
  | 'mutant_stun'
  | 'deodorant_spray'
  | 'projector_jam'
  | 'screen_dub_tick'
  | 'elevator_gate'
  | 'elevator_hum'
  | 'elevator_chime'
  | 'exorcism_banish'
  | 'page_turn'
  | 'surgeon_alert'
  | 'surgeon_hit'
  | 'locker_door'
  | 'haunt_warning'
  | 'haunt_vanish';

export class BinauralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private ambientGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private hissGain: GainNode | null = null;

  private whiteBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private tapeDeckBedGain: GainNode | null = null;
  private tapeDeckHissSource: AudioBufferSourceNode | null = null;
  private tapeDeckMotorOsc: OscillatorNode | null = null;
  private tapeDeckFilter: BiquadFilterNode | null = null;
  private readonly isMobileAudio: boolean =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints ?? 0) > 0);
  private cleanupTimers = new Set<number>();
  private lastListenerState: {
    px: number;
    py: number;
    pz: number;
    fx: number;
    fy: number;
    fz: number;
    ux: number;
    uy: number;
    uz: number;
  } | null = null;
  private lastAtmosphereState: { zone: ZoneId; tension: number; nv: boolean } | null = null;
  private initialized = false;
  private masterVolume = 0.85;
  private listenerPos = { x: 0, y: 1.6, z: 0 };
  private listenerForward = { x: 0, y: 0, z: -1 };
  private listenerRight = { x: 1, y: 0, z: 0 };

  public init(): void {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.2;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.createNoiseBuffers();
    this.startAmbientBeds();
    this.initialized = true;
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  public resume(): void {
    if (!this.initialized) {
      this.init();
      return;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffers(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 4;

    const white = this.ctx.createBuffer(1, length, sampleRate);
    const whiteData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }
    this.whiteBuffer = white;

    const brown = this.ctx.createBuffer(1, length, sampleRate);
    const brownData = brown.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * w) / 1.02;
      brownData[i] = lastOut * 3.5;
    }
    this.brownBuffer = brown;

    const curve = new Float32Array(256);
    const amount = 28;
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    this.distortionCurve = curve;
  }

  private createDistortionNode(): WaveShaperNode | null {
    if (!this.ctx || !this.distortionCurve) return null;
    const ws = this.ctx.createWaveShaper();
    ws.curve = this.distortionCurve;
    ws.oversample = this.isMobileAudio ? 'none' : '2x';
    return ws;
  }

  private scheduleDisconnect(nodes: AudioNode[], delayMs: number): void {
    const timerId = window.setTimeout(() => {
      this.cleanupTimers.delete(timerId);
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      }
    }, delayMs);
    this.cleanupTimers.add(timerId);
  }

  private startAmbientBeds(): void {
    if (!this.ctx || !this.compressor || !this.whiteBuffer || !this.brownBuffer) return;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.48;
    this.ambientGain.connect(this.compressor);

    // 1. 60Hz Mains Electrical Hum + 120Hz harmonic
    const humOsc1 = this.ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc1.frequency.value = 60;
    const humOsc2 = this.ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.value = 120;
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 180;
    const humGain = this.ctx.createGain();
    humGain.gain.value = 0.06;
    humOsc1.connect(humFilter);
    humOsc2.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this.ambientGain);
    humOsc1.start();
    humOsc2.start();

    // 2. VHS Magnetic Tape Hiss (bandpassed white noise)
    const hissSource = this.ctx.createBufferSource();
    hissSource.buffer = this.whiteBuffer;
    hissSource.loop = true;
    const hissFilter = this.ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.frequency.value = 2800;
    hissFilter.Q.value = 0.9;
    this.hissGain = this.ctx.createGain();
    this.hissGain.gain.value = 0.032;
    hissSource.connect(hissFilter);
    hissFilter.connect(this.hissGain);
    this.hissGain.connect(this.ambientGain);
    hissSource.start();

    // 3. Zone Wind / Sub-Tunnel Rumble Bed
    const windSource = this.ctx.createBufferSource();
    windSource.buffer = this.brownBuffer;
    windSource.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 260;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.22;
    windSource.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    windSource.start();

    // 4. Sub-bass Tension Dread Drone (beating 36Hz + 37.3Hz)
    const droneA = this.ctx.createOscillator();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 36;
    const droneB = this.ctx.createOscillator();
    droneB.type = 'sawtooth';
    droneB.frequency.value = 37.3;
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 110;
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.015;
    droneA.connect(droneFilter);
    droneB.connect(droneFilter);
    droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.ambientGain);
    droneA.start();
    droneB.start();
  }

  public updateListener(
    pos: { x: number; y: number; z: number },
    forward: { x: number; y: number; z: number },
    up: { x: number; y: number; z: number }
  ): void {
    this.listenerPos.x = pos.x;
    this.listenerPos.y = pos.y;
    this.listenerPos.z = pos.z;
    this.listenerForward.x = forward.x;
    this.listenerForward.y = forward.y;
    this.listenerForward.z = forward.z;
    // Right = forward x up
    this.listenerRight.x = forward.y * up.z - forward.z * up.y;
    this.listenerRight.y = forward.z * up.x - forward.x * up.z;
    this.listenerRight.z = forward.x * up.y - forward.y * up.x;

    if (!this.ctx) return;

    const prev = this.lastListenerState;
    if (
      prev &&
      Math.abs(prev.px - pos.x) < 0.003 &&
      Math.abs(prev.py - pos.y) < 0.003 &&
      Math.abs(prev.pz - pos.z) < 0.003 &&
      Math.abs(prev.fx - forward.x) < 0.003 &&
      Math.abs(prev.fy - forward.y) < 0.003 &&
      Math.abs(prev.fz - forward.z) < 0.003 &&
      Math.abs(prev.ux - up.x) < 0.003 &&
      Math.abs(prev.uy - up.y) < 0.003 &&
      Math.abs(prev.uz - up.z) < 0.003
    ) {
      return;
    }

    if (!prev) {
      this.lastListenerState = {
        px: pos.x,
        py: pos.y,
        pz: pos.z,
        fx: forward.x,
        fy: forward.y,
        fz: forward.z,
        ux: up.x,
        uy: up.y,
        uz: up.z,
      };
    } else {
      prev.px = pos.x;
      prev.py = pos.y;
      prev.pz = pos.z;
      prev.fx = forward.x;
      prev.fy = forward.y;
      prev.fz = forward.z;
      prev.ux = up.x;
      prev.uy = up.y;
      prev.uz = up.z;
    }

    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(up.x, t);
      l.upY.setValueAtTime(up.y, t);
      l.upZ.setValueAtTime(up.z, t);
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  public updateAtmosphere(zone: ZoneId, tension: number, nightVisionOn: boolean): void {
    if (!this.ctx || !this.droneGain || !this.windGain || !this.hissGain) return;
    const prev = this.lastAtmosphereState;
    if (
      prev &&
      prev.zone === zone &&
      prev.nv === nightVisionOn &&
      Math.abs(prev.tension - tension) < 0.005
    ) {
      return;
    }
    this.lastAtmosphereState = { zone, tension, nv: nightVisionOn };

    const t = this.ctx.currentTime;

    const basementBoost =
      zone === 'basement' || zone === 'basement_service' || zone === 'mortuary'
        ? 0.012
        : zone === 'second_floor' || zone === 'mental_ward'
          ? 0.01
          : zone === 'forensic_wing'
            ? 0.006
            : zone === 'prison'
              ? 0.004
              : zone === 'inpatient_wing'
                ? 0.0025
                : 0;
    const targetDrone = 0.012 + tension * 0.03 + basementBoost;
    this.droneGain.gain.setTargetAtTime(targetDrone, t, 0.25);

    const zoneWind =
      zone === 'basement'
        ? 0.048
        : zone === 'basement_service'
          ? 0.042
          : zone === 'mortuary'
            ? 0.036
            : zone === 'second_floor' || zone === 'mental_ward'
              ? 0.038
              : zone === 'forensic_wing'
                ? 0.029
                : zone === 'prison'
                  ? 0.028
                  : zone === 'inpatient_wing'
                    ? 0.025
                    : 0.022;
    this.windGain.gain.setTargetAtTime(zoneWind, t, 0.4);

    const targetHiss = 0.022 + (nightVisionOn ? 0.018 : 0);
    this.hissGain.gain.setTargetAtTime(targetHiss, t, 0.15);
  }

  private createHrtfPanner(
    worldPos: { x: number; y: number; z: number },
    maxDurationMs = 4000,
    preferEqualPower = false
  ): PannerNode | null {
    if (!this.ctx || !this.compressor) return null;
    const panner = this.ctx.createPanner();
    panner.panningModel = preferEqualPower || this.isMobileAudio ? 'equalpower' : 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.4;
    panner.maxDistance = 36;
    panner.rolloffFactor = 1.45;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    const t = this.ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, t);
      panner.positionY.setValueAtTime(worldPos.y, t);
      panner.positionZ.setValueAtTime(worldPos.z, t);
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }
    panner.connect(this.compressor);
    this.scheduleDisconnect([panner], maxDurationMs);
    return panner;
  }

  public playCalibrationPing(side: 'left' | 'right' | 'center'): void {
    this.init();
    if (!this.ctx) return;

    const offset = side === 'left' ? -2.2 : side === 'right' ? 2.2 : 0;
    const worldPos = {
      x: this.listenerPos.x + this.listenerRight.x * offset + this.listenerForward.x * 1.2,
      y: this.listenerPos.y,
      z: this.listenerPos.z + this.listenerRight.z * offset + this.listenerForward.z * 1.2,
    };

    const panner = this.createHrtfPanner(worldPos, 800);
    if (!panner) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(side === 'left' ? 440 : side === 'right' ? 520 : 360, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.45);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.5);

    osc.connect(g);
    g.connect(panner);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    osc.start(now);
    osc.stop(now + 0.55);
  }

  public playFootstep(
    surface: FloorSurface,
    worldPos: { x: number; y: number; z: number },
    volume = 0.25
  ): void {
    if (!this.ctx || !this.whiteBuffer || !this.brownBuffer) return;
    const panner = this.createHrtfPanner(worldPos, 600, true);
    if (!panner) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = surface === 'water' || surface === 'gravel' ? this.whiteBuffer : this.brownBuffer;
    src.playbackRate.value = 0.88 + Math.random() * 0.24;

    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + Math.random() * 450, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.24);
      filter.Q.value = 1.4;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(volume * 1.25, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      src.connect(filter);
      filter.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.3);
    } else if (surface === 'wood') {
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(volume, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(filter);
      filter.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.16);
    } else if (surface === 'gravel') {
      filter.type = 'highpass';
      filter.frequency.value = 1200;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(volume * 0.7, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(filter);
      filter.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.14);
    } else {
      // tile / concrete
      filter.type = 'bandpass';
      filter.frequency.value = surface === 'tile' ? 680 : 450;
      filter.Q.value = 1.8;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(volume * 0.85, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      src.connect(filter);
      filter.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.12);
    }
  }

  public playSurgeonFootstep(
    surface: FloorSurface,
    worldPos: { x: number; y: number; z: number },
    volume = 0.52
  ): void {
    if (!this.ctx || !this.compressor || !this.whiteBuffer || !this.brownBuffer) return;

    const panner = this.ctx.createPanner();
    panner.panningModel = this.isMobileAudio ? 'equalpower' : 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.6;
    panner.maxDistance = 36;
    panner.rolloffFactor = 0.95;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    const now = this.ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, now);
      panner.positionY.setValueAtTime(worldPos.y, now);
      panner.positionZ.setValueAtTime(worldPos.z, now);
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }
    panner.connect(this.compressor);
    this.scheduleDisconnect([panner], 650);

    const stepVar = 0.93 + Math.random() * 0.14;
    const clampedVol = Math.max(0.12, Math.min(1.15, volume));

    // 1. Hollow EVA-foam Croc clog sole "clop" body
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime((surface === 'wood' ? 162 : 198) * stepVar, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(68 * stepVar, now + 0.062);
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(clampedVol * 0.65, now + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(panner);
    bodyOsc.onended = () => {
      try {
        bodyOsc.disconnect();
        bodyGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.115);

    // 2. Hollow rubber cup slap resonance
    const slapSrc = this.ctx.createBufferSource();
    slapSrc.buffer = surface === 'water' ? this.whiteBuffer : this.brownBuffer;
    slapSrc.playbackRate.value = 0.94 + Math.random() * 0.16;
    const slapFilter = this.ctx.createBiquadFilter();
    const slapGain = this.ctx.createGain();
    slapFilter.type = 'bandpass';
    if (surface === 'water') {
      slapFilter.frequency.setValueAtTime(920 * stepVar, now);
      slapFilter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
      slapFilter.Q.value = 1.6;
      slapGain.gain.setValueAtTime(0.001, now);
      slapGain.gain.linearRampToValueAtTime(clampedVol * 0.95, now + 0.014);
      slapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    } else {
      const centerHz = surface === 'wood' ? 320 : surface === 'tile' ? 465 : 395;
      slapFilter.frequency.setValueAtTime(centerHz * stepVar, now);
      slapFilter.Q.value = 3.5;
      slapGain.gain.setValueAtTime(0.001, now);
      slapGain.gain.linearRampToValueAtTime(clampedVol * 1.05, now + 0.007);
      slapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    }
    slapSrc.connect(slapFilter);
    slapFilter.connect(slapGain);
    slapGain.connect(panner);
    slapSrc.onended = () => {
      try {
        slapSrc.disconnect();
        slapFilter.disconnect();
        slapGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    slapSrc.start(now, Math.random() * 2, surface === 'water' ? 0.26 : 0.14);

    // 3. Subtle Croc rubber-sole micro-chirp on hard hospital floors
    if (surface !== 'water' && surface !== 'gravel') {
      const chirpOsc = this.ctx.createOscillator();
      const chirpGain = this.ctx.createGain();
      chirpOsc.type = 'sine';
      const chirpStart = (surface === 'tile' ? 1480 : 1220) * stepVar;
      chirpOsc.frequency.setValueAtTime(chirpStart, now + 0.012);
      chirpOsc.frequency.exponentialRampToValueAtTime(chirpStart * 1.24, now + 0.036);
      chirpGain.gain.setValueAtTime(0.0005, now + 0.01);
      chirpGain.gain.linearRampToValueAtTime(clampedVol * 0.11, now + 0.018);
      chirpGain.gain.exponentialRampToValueAtTime(0.0004, now + 0.046);
      chirpOsc.connect(chirpGain);
      chirpGain.connect(panner);
      chirpOsc.onended = () => {
        try {
          chirpOsc.disconnect();
          chirpGain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      chirpOsc.start(now + 0.01);
      chirpOsc.stop(now + 0.052);
    }
  }

  public playSpatialCue(
    kind: SpatialCueKind,
    worldPos: { x: number; y: number; z: number },
    intensity = 1
  ): void {
    if (!this.ctx || !this.whiteBuffer || !this.brownBuffer) return;
    const panner = this.createHrtfPanner(worldPos);
    if (!panner) return;
    const now = this.ctx.currentTime;
    const clampedInt = Math.max(0.3, Math.min(1.65, intensity));

    if (kind === 'whisper') {
      // Dry raspy throat clicks & broken static stutter (no airy wind whoosh)
      const ws = this.createDistortionNode();
      for (let i = 0; i < 4; i++) {
        const pt = now + i * (0.16 + Math.random() * 0.07);
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(165 - i * 16, pt);
        osc.frequency.exponentialRampToValueAtTime(92, pt + 0.12);
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 390 + (i % 2) * 140;
        bp.Q.value = 5.5;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0005, pt);
        g.gain.linearRampToValueAtTime(0.085, pt + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0005, pt + 0.13);
        osc.connect(bp);
        if (ws) {
          bp.connect(ws);
          ws.connect(g);
        } else {
          bp.connect(g);
        }
        g.connect(panner);
        osc.start(pt);
        osc.stop(pt + 0.15);
      }
    } else if (kind === 'knock') {
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.24;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150 - i * 10, t);
        osc.frequency.exponentialRampToValueAtTime(52, t + 0.12);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(panner);
        osc.start(t);
        osc.stop(t + 0.18);
      }
    } else if (kind === 'pipe_creak') {
      const carrier = this.ctx.createOscillator();
      const mod = this.ctx.createOscillator();
      const modGain = this.ctx.createGain();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(190, now);
      carrier.frequency.linearRampToValueAtTime(132, now + 1.6);
      mod.frequency.value = 43;
      modGain.gain.value = 85;
      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 5;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.2, now + 0.3);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.7);

      carrier.connect(bp);
      bp.connect(g);
      g.connect(panner);
      carrier.start(now);
      mod.start(now);
      carrier.stop(now + 1.75);
      mod.stop(now + 1.75);
    } else if (kind === 'drip') {
      // Subtle low-frequency damp water plop (no high-pitched sine chirp)
      const src = this.ctx.createBufferSource();
      src.buffer = this.brownBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340 + Math.random() * 90, now);
      bp.frequency.exponentialRampToValueAtTime(175, now + 0.08);
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(bp);
      bp.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.13);
    } else if (kind === 'static_pop') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 2, 0.12);
    } else if (kind === 'entity_breath') {
      // Wet low chest rattle (no airy noise whoosh)
      const ws = this.createDistortionNode();
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(58, now);
      osc.frequency.linearRampToValueAtTime(42, now + 0.72);
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 18;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 14;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 210;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.26, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(lp);
      if (ws) {
        lp.connect(ws);
        ws.connect(g);
      } else {
        lp.connect(g);
      }
      g.connect(panner);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.82);
      lfo.stop(now + 0.82);
    } else if (kind === 'floorboard_creak') {
      // Stick-slip strained wood floorboards + sharp dry timber stress crack
      const ws = this.createDistortionNode();
      const creak = this.ctx.createOscillator();
      creak.type = 'sawtooth';
      creak.frequency.setValueAtTime(92 + Math.random() * 24, now);
      creak.frequency.linearRampToValueAtTime(64, now + 0.42);
      creak.frequency.linearRampToValueAtTime(108, now + 0.68);
      creak.frequency.linearRampToValueAtTime(52, now + 1.05);

      const mod = this.ctx.createOscillator();
      mod.frequency.value = 9.5 + Math.random() * 4;
      const modGain = this.ctx.createGain();
      modGain.gain.value = 28;
      mod.connect(modGain);
      modGain.connect(creak.frequency);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 5.8;

      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(0.24, now + 0.08);
      cg.gain.setValueAtTime(0.18, now + 0.55);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 1.08);

      creak.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(cg);
      } else {
        bp.connect(cg);
      }
      cg.connect(panner);
      creak.start(now);
      mod.start(now);
      creak.stop(now + 1.12);
      mod.stop(now + 1.12);

      // Dry wood fiber snap micro-impulses
      for (const offset of [0.18, 0.72]) {
        const pt = now + offset;
        const pop = this.ctx.createBufferSource();
        pop.buffer = this.whiteBuffer;
        const pbp = this.ctx.createBiquadFilter();
        pbp.type = 'bandpass';
        pbp.frequency.value = 1150;
        pbp.Q.value = 4.2;
        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.18, pt);
        pg.gain.exponentialRampToValueAtTime(0.001, pt + 0.045);
        pop.connect(pbp);
        pbp.connect(pg);
        pg.connect(panner);
        pop.start(pt, Math.random() * 1.5, 0.055);
      }
    } else if (kind === 'metal_scrape') {
      // Unsettling high-Q rusted metal screech & grit drag
      const ws = this.createDistortionNode();
      const f1 = 480 + Math.random() * 180;
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'square';
      oscA.frequency.setValueAtTime(f1, now);
      oscA.frequency.linearRampToValueAtTime(f1 * 0.68, now + 0.95);
      oscB.frequency.setValueAtTime(f1 * 1.63, now);
      oscB.frequency.linearRampToValueAtTime(f1 * 1.12, now + 0.95);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, now);
      bp.frequency.linearRampToValueAtTime(640, now + 0.95);
      bp.Q.value = 9.5;

      const mg = this.ctx.createGain();
      mg.gain.setValueAtTime(0.001, now);
      mg.gain.linearRampToValueAtTime(0.16, now + 0.05);
      mg.gain.exponentialRampToValueAtTime(0.001, now + 1.0);

      oscA.connect(bp);
      oscB.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(mg);
      } else {
        bp.connect(mg);
      }
      mg.connect(panner);
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 1.05);
      oscB.stop(now + 1.05);

      const grit = this.ctx.createBufferSource();
      grit.buffer = this.whiteBuffer;
      const gbp = this.ctx.createBiquadFilter();
      gbp.type = 'bandpass';
      gbp.frequency.value = 1850;
      gbp.Q.value = 7.0;
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.001, now);
      gg.gain.linearRampToValueAtTime(0.11, now + 0.06);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      grit.connect(gbp);
      gbp.connect(gg);
      gg.connect(panner);
      grit.start(now, Math.random() * 1.5, 0.92);
    } else if (kind === 'guttural_groan') {
      // Deep distorted creature vocal groan in the dark
      const ws = this.createDistortionNode();
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'sawtooth';
      oscA.frequency.setValueAtTime(54, now);
      oscA.frequency.linearRampToValueAtTime(38, now + 1.45);
      oscB.frequency.setValueAtTime(58, now);
      oscB.frequency.linearRampToValueAtTime(41, now + 1.45);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(240, now);
      bp.frequency.linearRampToValueAtTime(145, now + 1.45);
      bp.Q.value = 3.2;

      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.001, now);
      gg.gain.linearRampToValueAtTime(0.32, now + 0.16);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 1.5);

      oscA.connect(bp);
      oscB.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(gg);
      } else {
        bp.connect(gg);
      }
      gg.connect(panner);
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 1.55);
      oscB.stop(now + 1.55);
    } else if (kind === 'quiet_smile_laugh') {
      // Barely-audible muffled smiling/chuckle gusts behind curtains & under cots
      const puffs = 4;
      for (let i = 0; i < puffs; i++) {
        const pt = now + i * (0.19 + Math.random() * 0.05);
        const src = this.ctx.createBufferSource();
        src.buffer = this.whiteBuffer;
        const formant = this.ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(780 - i * 65, pt);
        formant.frequency.exponentialRampToValueAtTime(420, pt + 0.14);
        formant.Q.value = 5.4;

        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.0005, pt);
        pg.gain.linearRampToValueAtTime(0.062, pt + 0.025);
        pg.gain.exponentialRampToValueAtTime(0.0005, pt + 0.15);

        src.connect(formant);
        formant.connect(pg);
        pg.connect(panner);
        src.start(pt, Math.random() * 1.5, 0.17);
      }

      // Faint breathy vocal undertone underneath the grin
      const breath = this.ctx.createOscillator();
      breath.type = 'triangle';
      breath.frequency.setValueAtTime(240, now);
      breath.frequency.linearRampToValueAtTime(185, now + 0.85);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 310;
      bp.Q.value = 4.0;
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.0005, now);
      bg.gain.linearRampToValueAtTime(0.032, now + 0.25);
      bg.gain.exponentialRampToValueAtTime(0.0005, now + 0.92);
      breath.connect(bp);
      bp.connect(bg);
      bg.connect(panner);
      breath.start(now);
      breath.stop(now + 0.96);
    } else if (kind === 'tomb_scratch') {
      // Grit/fingernails scraping stone & dry coffin lid inside cemetery plots
      const passes = 3;
      const ws = this.createDistortionNode();
      for (let i = 0; i < passes; i++) {
        const pt = now + i * (0.28 + Math.random() * 0.14);
        const src = this.ctx.createBufferSource();
        src.buffer = this.whiteBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1450 + Math.random() * 550, pt);
        bp.frequency.linearRampToValueAtTime(680, pt + 0.22);
        bp.Q.value = 7.5;

        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.001, pt);
        sg.gain.linearRampToValueAtTime(0.16, pt + 0.03);
        sg.gain.exponentialRampToValueAtTime(0.001, pt + 0.24);

        src.connect(bp);
        if (ws) {
          bp.connect(ws);
          ws.connect(sg);
        } else {
          bp.connect(sg);
        }
        sg.connect(panner);
        src.start(pt, Math.random() * 1.8, 0.26);
      }
    } else if (kind === 'distant_howl') {
      // Haunting distant wind/creature howl echoing across fog graves
      const ws = this.createDistortionNode();
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(165, now);
      oscA.frequency.linearRampToValueAtTime(248, now + 0.95);
      oscA.frequency.exponentialRampToValueAtTime(118, now + 2.8);
      oscB.frequency.setValueAtTime(169, now);
      oscB.frequency.linearRampToValueAtTime(253, now + 0.95);
      oscB.frequency.exponentialRampToValueAtTime(114, now + 2.8);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(380, now);
      bp.frequency.linearRampToValueAtTime(520, now + 1.0);
      bp.frequency.exponentialRampToValueAtTime(220, now + 2.8);
      bp.Q.value = 3.6;

      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.001, now);
      hg.gain.linearRampToValueAtTime(0.14, now + 0.65);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 2.9);

      oscA.connect(bp);
      oscB.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(hg);
      } else {
        bp.connect(hg);
      }
      hg.connect(panner);
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 2.95);
      oscB.stop(now + 2.95);
    } else if (kind === 'mutant_crawl_growl') {
      // Heavy wet crawling/scraping followed by deep guttural chest growl behind the door
      const ws = this.createDistortionNode();
      for (let i = 0; i < 3; i++) {
        const pt = now + i * 0.44;
        const src = this.ctx.createBufferSource();
        src.buffer = this.brownBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'bandpass';
        lp.frequency.setValueAtTime(260 + i * 35, pt);
        lp.frequency.exponentialRampToValueAtTime(110, pt + 0.34);
        lp.Q.value = 1.9;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.001, pt);
        sg.gain.linearRampToValueAtTime(0.32, pt + 0.06);
        sg.gain.exponentialRampToValueAtTime(0.001, pt + 0.38);
        src.connect(lp);
        lp.connect(sg);
        sg.connect(panner);
        src.start(pt, Math.random() * 1.5, 0.42);
      }

      const growlA = this.ctx.createOscillator();
      const growlB = this.ctx.createOscillator();
      growlA.type = 'sawtooth';
      growlB.type = 'sawtooth';
      growlA.frequency.setValueAtTime(58, now + 0.25);
      growlA.frequency.linearRampToValueAtTime(42, now + 2.1);
      growlB.frequency.setValueAtTime(63, now + 0.25);
      growlB.frequency.linearRampToValueAtTime(46, now + 2.1);

      const gbp = this.ctx.createBiquadFilter();
      gbp.type = 'lowpass';
      gbp.frequency.setValueAtTime(260, now + 0.25);
      gbp.frequency.linearRampToValueAtTime(145, now + 2.1);

      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.001, now + 0.2);
      gg.gain.linearRampToValueAtTime(0.42, now + 0.55);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 2.2);

      growlA.connect(gbp);
      growlB.connect(gbp);
      if (ws) {
        gbp.connect(ws);
        ws.connect(gg);
      } else {
        gbp.connect(gg);
      }
      gg.connect(panner);
      growlA.start(now + 0.2);
      growlB.start(now + 0.2);
      growlA.stop(now + 2.25);
      growlB.stop(now + 2.25);
    } else if (kind === 'mutant_crawl_scrape') {
      // Wet palm slap & claw drag across floor tile/concrete + close blind olfactory sniff
      const drag = this.ctx.createBufferSource();
      drag.buffer = this.brownBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220 + clampedInt * 95 + Math.random() * 55, now);
      bp.frequency.exponentialRampToValueAtTime(115, now + 0.34);
      bp.Q.value = 2.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24 * clampedInt, now + 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      drag.connect(bp);
      bp.connect(g);
      g.connect(panner);
      drag.start(now, Math.random() * 1.4, 0.38);

      // Wet flesh-on-concrete squelch accent when mutant is close
      if (clampedInt > 0.72) {
        const wet = this.ctx.createBufferSource();
        wet.buffer = this.whiteBuffer;
        const wbp = this.ctx.createBiquadFilter();
        wbp.type = 'bandpass';
        wbp.frequency.setValueAtTime(1350, now);
        wbp.frequency.exponentialRampToValueAtTime(480, now + 0.14);
        wbp.Q.value = 3.2;
        const wg = this.ctx.createGain();
        wg.gain.setValueAtTime(0.001, now);
        wg.gain.linearRampToValueAtTime(0.11 * (clampedInt - 0.5), now + 0.02);
        wg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        wet.connect(wbp);
        wbp.connect(wg);
        wg.connect(panner);
        wet.start(now, Math.random() * 1.4, 0.18);
      }

      const sniff = this.ctx.createBufferSource();
      sniff.buffer = this.whiteBuffer;
      const sbp = this.ctx.createBiquadFilter();
      sbp.type = 'bandpass';
      sbp.frequency.setValueAtTime(920, now + 0.14);
      sbp.frequency.linearRampToValueAtTime(1320, now + 0.28);
      sbp.Q.value = 3.8;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now + 0.14);
      sg.gain.linearRampToValueAtTime(0.095 * clampedInt, now + 0.2);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      sniff.connect(sbp);
      sbp.connect(sg);
      sg.connect(panner);
      sniff.start(now + 0.14, Math.random() * 1.4, 0.22);
    } else if (kind === 'mutant_light_hiss') {
      // Sharp recoiling hiss when caught in halogen beam or room lights
      const ws = this.createDistortionNode();
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.65);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.65);
      bp.Q.value = 2.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(g);
      } else {
        bp.connect(g);
      }
      g.connect(panner);
      osc.start(now);
      osc.stop(now + 0.75);

      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.whiteBuffer;
      const hbp = this.ctx.createBiquadFilter();
      hbp.type = 'bandpass';
      hbp.frequency.value = 2400;
      hbp.Q.value = 1.6;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.001, now);
      hg.gain.linearRampToValueAtTime(0.24, now + 0.03);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      hiss.connect(hbp);
      hbp.connect(hg);
      hg.connect(panner);
      hiss.start(now, Math.random() * 1.5, 0.62);
    } else if (kind === 'mutant_ragged_breath') {
      // Wet raspy inhale + guttural lung rattle scaled by proximity intensity
      const ws = this.createDistortionNode();
      const breath = this.ctx.createBufferSource();
      breath.buffer = this.brownBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(290 + clampedInt * 80, now);
      bp.frequency.linearRampToValueAtTime(480 + clampedInt * 140, now + 0.24);
      bp.frequency.exponentialRampToValueAtTime(175, now + 0.72);
      bp.Q.value = 3.0;
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.001, now);
      bg.gain.linearRampToValueAtTime(0.2 * clampedInt, now + 0.14);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
      breath.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(bg);
      } else {
        bp.connect(bg);
      }
      bg.connect(panner);
      breath.start(now, Math.random() * 1.4, 0.8);

      // Low phlegmy throat rattle when nearby
      if (clampedInt > 0.65) {
        const rattle = this.ctx.createOscillator();
        rattle.type = 'sawtooth';
        rattle.frequency.setValueAtTime(64, now + 0.08);
        rattle.frequency.linearRampToValueAtTime(48, now + 0.56);
        const rlp = this.ctx.createBiquadFilter();
        rlp.type = 'lowpass';
        rlp.frequency.value = 210 + clampedInt * 90;
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.001, now + 0.06);
        rg.gain.linearRampToValueAtTime(0.14 * clampedInt, now + 0.18);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
        rattle.connect(rlp);
        rlp.connect(rg);
        rg.connect(panner);
        rattle.start(now + 0.06);
        rattle.stop(now + 0.64);
      }
    } else if (kind === 'mutant_locker_sniff') {
      // Close olfactory sniffs + metallic louver claw scrape outside locker
      for (let i = 0; i < 2; i++) {
        const pt = now + i * 0.34;
        const sniff = this.ctx.createBufferSource();
        sniff.buffer = this.whiteBuffer;
        const sbp = this.ctx.createBiquadFilter();
        sbp.type = 'bandpass';
        sbp.frequency.setValueAtTime(840, pt);
        sbp.frequency.linearRampToValueAtTime(1420, pt + 0.16);
        sbp.Q.value = 4.2;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.001, pt);
        sg.gain.linearRampToValueAtTime(0.22, pt + 0.05);
        sg.gain.exponentialRampToValueAtTime(0.001, pt + 0.22);
        sniff.connect(sbp);
        sbp.connect(sg);
        sg.connect(panner);
        sniff.start(pt, Math.random() * 1.5, 0.24);
      }
      const rattle = this.ctx.createOscillator();
      rattle.type = 'sawtooth';
      rattle.frequency.setValueAtTime(220, now + 0.18);
      rattle.frequency.linearRampToValueAtTime(145, now + 0.62);
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.value = 680;
      rbp.Q.value = 7.0;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, now + 0.18);
      rg.gain.linearRampToValueAtTime(0.14, now + 0.24);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      rattle.connect(rbp);
      rbp.connect(rg);
      rg.connect(panner);
      rattle.start(now + 0.18);
      rattle.stop(now + 0.66);
    } else if (kind === 'mutant_death_shriek') {
      // Long agonizing shriek collapsing into wet splash thud
      const ws = this.createDistortionNode();
      const s1 = this.ctx.createOscillator();
      const s2 = this.ctx.createOscillator();
      s1.type = 'sawtooth';
      s2.type = 'sawtooth';
      s1.frequency.setValueAtTime(520, now);
      s1.frequency.linearRampToValueAtTime(860, now + 0.25);
      s1.frequency.exponentialRampToValueAtTime(92, now + 1.65);
      s2.frequency.setValueAtTime(542, now);
      s2.frequency.linearRampToValueAtTime(895, now + 0.25);
      s2.frequency.exponentialRampToValueAtTime(74, now + 1.65);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 1.65);
      bp.Q.value = 2.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.45, now + 0.08);
      g.gain.setValueAtTime(0.36, now + 0.7);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.75);

      s1.connect(bp);
      s2.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(g);
      } else {
        bp.connect(g);
      }
      g.connect(panner);
      s1.start(now);
      s2.start(now);
      s1.stop(now + 1.8);
      s2.stop(now + 1.8);

      const splash = this.ctx.createBufferSource();
      splash.buffer = this.whiteBuffer;
      const sbp = this.ctx.createBiquadFilter();
      sbp.type = 'bandpass';
      sbp.frequency.setValueAtTime(780, now + 1.25);
      sbp.frequency.exponentialRampToValueAtTime(240, now + 1.85);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now + 1.25);
      sg.gain.linearRampToValueAtTime(0.32, now + 1.32);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      splash.connect(sbp);
      sbp.connect(sg);
      sg.connect(panner);
      splash.start(now + 1.25, Math.random() * 1.2, 0.7);
    } else if (kind === 'mutant_attack_shriek') {
      // Sharp coiled inhalation snapping into a ferocious pre-lunge shriek
      const ws = this.createDistortionNode();
      const s1 = this.ctx.createOscillator();
      const s2 = this.ctx.createOscillator();
      s1.type = 'sawtooth';
      s2.type = 'sawtooth';
      s1.frequency.setValueAtTime(240, now);
      s1.frequency.exponentialRampToValueAtTime(960, now + 0.18);
      s1.frequency.exponentialRampToValueAtTime(390, now + 0.72);
      s2.frequency.setValueAtTime(258, now);
      s2.frequency.exponentialRampToValueAtTime(1025, now + 0.18);
      s2.frequency.exponentialRampToValueAtTime(360, now + 0.72);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, now);
      bp.frequency.exponentialRampToValueAtTime(720, now + 0.72);
      bp.Q.value = 1.9;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.52 * clampedInt, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);

      s1.connect(bp);
      s2.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(g);
      } else {
        bp.connect(g);
      }
      g.connect(panner);
      s1.start(now);
      s2.start(now);
      s1.stop(now + 0.78);
      s2.stop(now + 0.78);

      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.whiteBuffer;
      const hbp = this.ctx.createBiquadFilter();
      hbp.type = 'bandpass';
      hbp.frequency.setValueAtTime(2100, now);
      hbp.frequency.exponentialRampToValueAtTime(880, now + 0.6);
      hbp.Q.value = 1.4;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.001, now);
      hg.gain.linearRampToValueAtTime(0.32 * clampedInt, now + 0.03);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      hiss.connect(hbp);
      hbp.connect(hg);
      hg.connect(panner);
      hiss.start(now, Math.random() * 1.4, 0.64);
    } else if (kind === 'newborn_cry') {
      // Faint distant infant cry echoing through maternity/psych corridors (1976-Delta cue)
      for (let i = 0; i < 2; i++) {
        const pt = now + i * 0.78;
        const f1 = this.ctx.createOscillator();
        const f2 = this.ctx.createOscillator();
        f1.type = 'triangle';
        f2.type = 'sine';
        f1.frequency.setValueAtTime(510 + i * 28, pt);
        f1.frequency.linearRampToValueAtTime(645, pt + 0.16);
        f1.frequency.exponentialRampToValueAtTime(415, pt + 0.54);
        f2.frequency.setValueAtTime(1020 + i * 45, pt);
        f2.frequency.linearRampToValueAtTime(1260, pt + 0.16);
        f2.frequency.exponentialRampToValueAtTime(790, pt + 0.54);

        const vibrato = this.ctx.createOscillator();
        vibrato.frequency.value = 6.2;
        const vibGain = this.ctx.createGain();
        vibGain.gain.value = 18;
        vibrato.connect(vibGain);
        vibGain.connect(f1.frequency);

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 880;
        bp.Q.value = 2.6;

        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.0005, pt);
        cg.gain.linearRampToValueAtTime(0.058 * clampedInt, pt + 0.08);
        cg.gain.exponentialRampToValueAtTime(0.0005, pt + 0.56);

        f1.connect(bp);
        f2.connect(bp);
        bp.connect(cg);
        cg.connect(panner);
        f1.start(pt);
        f2.start(pt);
        vibrato.start(pt);
        f1.stop(pt + 0.58);
        f2.stop(pt + 0.58);
        vibrato.stop(pt + 0.58);
      }
    } else if (kind === 'marbas_child_voice') {
      // Uncanny two-syllable childlike mimicry ("Uncle...") shifting down into a dry demon rasp
      const syllables = [
        { offset: 0, startF: 365, endF: 295, dur: 0.24 },
        { offset: 0.34, startF: 335, endF: 175, dur: 0.48 },
      ];
      const ws = this.createDistortionNode();
      for (const s of syllables) {
        const pt = now + s.offset;
        const v1 = this.ctx.createOscillator();
        const v2 = this.ctx.createOscillator();
        v1.type = 'triangle';
        v2.type = 'sawtooth';
        v1.frequency.setValueAtTime(s.startF, pt);
        v1.frequency.exponentialRampToValueAtTime(s.endF, pt + s.dur);
        v2.frequency.setValueAtTime(s.startF * 0.5, pt);
        v2.frequency.exponentialRampToValueAtTime(Math.max(48, s.endF * 0.42), pt + s.dur);

        const formant = this.ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(840, pt);
        formant.frequency.exponentialRampToValueAtTime(420, pt + s.dur);
        formant.Q.value = 3.8;

        const vg = this.ctx.createGain();
        vg.gain.setValueAtTime(0.0008, pt);
        vg.gain.linearRampToValueAtTime(0.16 * clampedInt, pt + 0.04);
        vg.gain.exponentialRampToValueAtTime(0.0008, pt + s.dur);

        v1.connect(formant);
        v2.connect(formant);
        if (ws) {
          formant.connect(ws);
          ws.connect(vg);
        } else {
          formant.connect(vg);
        }
        vg.connect(panner);
        v1.start(pt);
        v2.start(pt);
        v1.stop(pt + s.dur + 0.03);
        v2.stop(pt + s.dur + 0.03);
      }
    } else if (kind === 'marbas_snarl') {
      // Sub-bass demonic snarl and tearing static when Marbas manifests in the Boiler Room
      const ws = this.createDistortionNode();
      const s1 = this.ctx.createOscillator();
      const s2 = this.ctx.createOscillator();
      s1.type = 'sawtooth';
      s2.type = 'sawtooth';
      s1.frequency.setValueAtTime(72, now);
      s1.frequency.linearRampToValueAtTime(48, now + 0.95);
      s2.frequency.setValueAtTime(114, now);
      s2.frequency.linearRampToValueAtTime(64, now + 0.95);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.linearRampToValueAtTime(190, now + 0.95);
      lp.Q.value = 2.8;

      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.38 * clampedInt, now + 0.06);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.0);

      s1.connect(lp);
      s2.connect(lp);
      if (ws) {
        lp.connect(ws);
        ws.connect(sg);
      } else {
        lp.connect(sg);
      }
      sg.connect(panner);
      s1.start(now);
      s2.start(now);
      s1.stop(now + 1.05);
      s2.stop(now + 1.05);

      const rasp = this.ctx.createBufferSource();
      rasp.buffer = this.whiteBuffer;
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.setValueAtTime(1600, now);
      rbp.frequency.exponentialRampToValueAtTime(620, now + 0.72);
      rbp.Q.value = 2.1;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, now);
      rg.gain.linearRampToValueAtTime(0.24 * clampedInt, now + 0.04);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
      rasp.connect(rbp);
      rbp.connect(rg);
      rg.connect(panner);
      rasp.start(now, Math.random() * 1.4, 0.8);
    } else if (kind === 'brick_scrape') {
      // Dry crumbling mortar and brick shift inside the sealed boiler wall
      for (let i = 0; i < 3; i++) {
        const pt = now + i * 0.21;
        const grit = this.ctx.createBufferSource();
        grit.buffer = this.brownBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(360 + i * 95, pt);
        bp.frequency.exponentialRampToValueAtTime(140, pt + 0.24);
        bp.Q.value = 3.1;
        const gg = this.ctx.createGain();
        gg.gain.setValueAtTime(0.001, pt);
        gg.gain.linearRampToValueAtTime(0.22 * clampedInt, pt + 0.03);
        gg.gain.exponentialRampToValueAtTime(0.001, pt + 0.26);
        grit.connect(bp);
        bp.connect(gg);
        gg.connect(panner);
        grit.start(pt, Math.random() * 1.5, 0.28);
      }
    } else if (kind === 'fluorescent_buzz') {
      // Aged 120Hz fluorescent transformer hum + irregular starter arc crackle
      const ws = this.createDistortionNode();
      const dur = 0.42 + Math.random() * 0.34;
      const hum60 = this.ctx.createOscillator();
      const hum120 = this.ctx.createOscillator();
      hum60.type = 'sine';
      hum120.type = 'sawtooth';
      hum60.frequency.setValueAtTime(60, now);
      hum120.frequency.setValueAtTime(120 + (Math.random() - 0.5) * 3, now);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(240 + Math.random() * 80, now);
      bp.Q.value = 2.4;

      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.0008, now);
      bg.gain.linearRampToValueAtTime(0.068 * clampedInt, now + 0.035);
      bg.gain.setValueAtTime(0.052 * clampedInt, now + dur * 0.65);
      bg.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      hum60.connect(bp);
      hum120.connect(bp);
      if (ws) {
        bp.connect(ws);
        ws.connect(bg);
      } else {
        bp.connect(bg);
      }
      bg.connect(panner);
      hum60.start(now);
      hum120.start(now);
      hum60.stop(now + dur + 0.03);
      hum120.stop(now + dur + 0.03);

      // Crisp starter filament arc ticks inside housing
      const ticks = 2 + (Math.random() > 0.5 ? 1 : 0);
      for (let i = 0; i < ticks; i++) {
        const pt = now + i * (0.07 + Math.random() * 0.08);
        const arc = this.ctx.createBufferSource();
        arc.buffer = this.whiteBuffer;
        const abp = this.ctx.createBiquadFilter();
        abp.type = 'bandpass';
        abp.frequency.setValueAtTime(2600 + Math.random() * 900, pt);
        abp.Q.value = 3.2;
        const ag = this.ctx.createGain();
        ag.gain.setValueAtTime(0.001, pt);
        ag.gain.linearRampToValueAtTime(0.095 * clampedInt, pt + 0.004);
        ag.gain.exponentialRampToValueAtTime(0.0008, pt + 0.042);
        arc.connect(abp);
        abp.connect(ag);
        ag.connect(panner);
        arc.start(pt, Math.random() * 1.4, 0.05);
      }
    } else if (kind === 'surgeon_door_check') {
      // Muffled brass handle rattle & heavy breathing outside a shut door
      const rattle = this.ctx.createBufferSource();
      rattle.buffer = this.whiteBuffer;
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.setValueAtTime(1180, now);
      rbp.Q.value = 3.2;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, now);
      rg.gain.linearRampToValueAtTime(0.24 * clampedInt, now + 0.015);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      rattle.connect(rbp);
      rbp.connect(rg);
      rg.connect(panner);
      rattle.start(now, Math.random() * 1.4, 0.16);

      const rattle2 = this.ctx.createBufferSource();
      rattle2.buffer = this.whiteBuffer;
      const rbp2 = this.ctx.createBiquadFilter();
      rbp2.type = 'bandpass';
      rbp2.frequency.setValueAtTime(940, now + 0.22);
      rbp2.Q.value = 2.8;
      const rg2 = this.ctx.createGain();
      rg2.gain.setValueAtTime(0.001, now + 0.22);
      rg2.gain.linearRampToValueAtTime(0.2 * clampedInt, now + 0.24);
      rg2.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      rattle2.connect(rbp2);
      rbp2.connect(rg2);
      rg2.connect(panner);
      rattle2.start(now + 0.22, Math.random() * 1.4, 0.16);

      const thud = this.ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(108, now + 0.18);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.42);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.001, now + 0.18);
      tg.gain.linearRampToValueAtTime(0.26 * clampedInt, now + 0.2);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      thud.connect(tg);
      tg.connect(panner);
      thud.start(now + 0.18);
      thud.stop(now + 0.46);
    } else if (kind === 'surgeon_door_open') {
      // Brass latch turn + creeping door swing + low exhale as Surgeon pushes a closed door open
      const latch = this.ctx.createBufferSource();
      latch.buffer = this.whiteBuffer;
      const lbp = this.ctx.createBiquadFilter();
      lbp.type = 'bandpass';
      lbp.frequency.setValueAtTime(1420, now);
      lbp.Q.value = 3.8;
      const lg = this.ctx.createGain();
      lg.gain.setValueAtTime(0.001, now);
      lg.gain.linearRampToValueAtTime(0.24 * clampedInt, now + 0.015);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      latch.connect(lbp);
      lbp.connect(lg);
      lg.connect(panner);
      latch.start(now, Math.random() * 1.4, 0.16);

      const creak = this.ctx.createOscillator();
      creak.type = 'sawtooth';
      creak.frequency.setValueAtTime(128, now + 0.1);
      creak.frequency.linearRampToValueAtTime(192, now + 0.62);
      const cbp = this.ctx.createBiquadFilter();
      cbp.type = 'bandpass';
      cbp.frequency.value = 460;
      cbp.Q.value = 6.2;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, now + 0.1);
      cg.gain.linearRampToValueAtTime(0.18 * clampedInt, now + 0.22);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      creak.connect(cbp);
      cbp.connect(cg);
      cg.connect(panner);
      creak.start(now + 0.1);
      creak.stop(now + 0.72);
    } else if (kind === 'surgeon_hum') {
      // Uncanny low electrical/vocal dread hum radiating from an active Surgeon nearby
      const ws = this.createDistortionNode();
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(52, now);
      oscA.frequency.linearRampToValueAtTime(48, now + 0.95);
      oscB.frequency.setValueAtTime(79, now);
      oscB.frequency.linearRampToValueAtTime(73, now + 0.95);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 185 + clampedInt * 120;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 * clampedInt, now + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      oscA.connect(lp);
      oscB.connect(lp);
      if (ws) {
        lp.connect(ws);
        ws.connect(g);
      } else {
        lp.connect(g);
      }
      g.connect(panner);
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 1.05);
      oscB.stop(now + 1.05);
    }
  }

  public playJumpscare(worldPos: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.compressor || !this.whiteBuffer) return;
    const now = this.ctx.currentTime;
    const ws = this.createDistortionNode();

    // 1. Sub-bass impact slam
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(84, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.68);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.72, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(lp);
    lp.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 0.75);

    // 2. Spatialized distorted analog tear & dissonant screech
    const panner = this.createHrtfPanner(worldPos, 1100);
    if (panner) {
      const freqs = [187, 253, 371, 619];
      const shriekGain = this.ctx.createGain();
      shriekGain.gain.setValueAtTime(0.001, now);
      shriekGain.gain.linearRampToValueAtTime(0.36, now + 0.015);
      shriekGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.75);
      bp.Q.value = 1.6;

      if (ws) {
        bp.connect(ws);
        ws.connect(shriekGain);
        this.scheduleDisconnect([ws], 1100);
      } else {
        bp.connect(shriekGain);
      }
      shriekGain.connect(panner);

      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.12), now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.54, now + 0.7);
        osc.connect(bp);
        osc.start(now);
        osc.stop(now + 0.75);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.whiteBuffer;
      const nlp = this.ctx.createBiquadFilter();
      nlp.type = 'bandpass';
      nlp.frequency.value = 1350;
      nlp.Q.value = 0.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.48, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      noise.connect(nlp);
      nlp.connect(ng);
      ng.connect(panner);
      noise.start(now, 0, 0.58);
    }
  }

  public playDoorCreak(worldPos: { x: number; y: number; z: number }, opening: boolean): void {
    if (!this.ctx) return;
    const panner = this.createHrtfPanner(worldPos, 800);
    if (!panner) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(opening ? 135 : 175, now);
    osc.frequency.linearRampToValueAtTime(opening ? 185 : 105, now + 0.42);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 6.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(bp);
    bp.connect(g);
    g.connect(panner);
    osc.onended = () => {
      try {
        osc.disconnect();
        bp.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playLockerLatch(worldPos: { x: number; y: number; z: number }, entering: boolean): void {
    if (!this.ctx || !this.whiteBuffer) return;
    const panner = this.createHrtfPanner(worldPos, 450);
    if (!panner) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.whiteBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = entering ? 720 : 540;
    bp.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(bp);
    bp.connect(g);
    g.connect(panner);
    noise.onended = () => {
      try {
        noise.disconnect();
        bp.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    noise.start(now, Math.random() * 2, 0.16);
  }

  public playBoatOutboard(): void {
    if (!this.ctx || !this.compressor || !this.brownBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(95, now);
    lp.frequency.linearRampToValueAtTime(165, now + 2.2);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(34, now);
    osc.frequency.linearRampToValueAtTime(48, now + 2.4);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.45);
    g.gain.setValueAtTime(0.24, now + 4.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 5.5);

    src.connect(lp);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.compressor);
    src.start(now);
    osc.start(now);
    src.stop(now + 5.6);
    osc.stop(now + 5.6);
  }

  public playHeartbeat(intensity: number): void {
    if (!this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const peak = Math.min(0.45, 0.12 + intensity * 0.3);

    const beat = (delay: number, freq: number) => {
      if (!this.ctx || !this.compressor) return;
      const t = now + delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.compressor);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      osc.start(t);
      osc.stop(t + 0.2);
    };
    beat(0, 62);
    beat(0.18, 52);
  }

  public playUiSound(kind: UiSoundKind): void {
    if (!this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const ws = this.createDistortionNode();
    if (ws) {
      this.scheduleDisconnect([ws], 2500);
    }

    const tone = (
      freqStart: number,
      freqEnd: number,
      dur: number,
      type: OscillatorType,
      gainPeak: number,
      delay = 0,
      distort = false
    ) => {
      if (!this.ctx || !this.compressor) return;
      const t = now + delay;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      if (distort && ws) {
        osc.connect(ws);
        ws.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(this.compressor);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    const noiseBurst = (dur: number, bpFreq: number, q: number, gainPeak: number, delay = 0) => {
      if (!this.ctx || !this.compressor || !this.whiteBuffer) return;
      const t = now + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = bpFreq;
      bp.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.compressor);
      src.onended = () => {
        try {
          src.disconnect();
          bp.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      src.start(t, Math.random() * 2, dur + 0.02);
    };

    switch (kind) {
      case 'click':
        noiseBurst(0.045, 920, 2.2, 0.14);
        break;
      case 'page_turn':
        noiseBurst(0.09, 1280, 1.35, 0.15, 0);
        noiseBurst(0.14, 1960, 1.65, 0.12, 0.045);
        tone(340, 220, 0.06, 'sine', 0.025, 0.02, false);
        break;
      case 'keypad_beep':
        tone(640, 620, 0.055, 'sawtooth', 0.08, 0, true);
        noiseBurst(0.03, 1800, 3.0, 0.06);
        break;
      case 'unlock':
        // Heavy iron deadbolt clunk
        noiseBurst(0.09, 420, 2.5, 0.24);
        tone(115, 58, 0.16, 'sawtooth', 0.2, 0, true);
        noiseBurst(0.08, 860, 3.4, 0.15, 0.09);
        break;
      case 'locked':
        tone(96, 68, 0.12, 'sawtooth', 0.18, 0, true);
        noiseBurst(0.07, 520, 2.0, 0.16, 0.08);
        break;
      case 'nv_toggle':
        // Raw camcorder IR relay click + brief capacitor buzz
        noiseBurst(0.05, 1650, 3.5, 0.18);
        tone(120, 72, 0.09, 'sawtooth', 0.07, 0.02, true);
        break;
      case 'flashlight_toggle':
        // Tactile mechanical halogen switch snap
        noiseBurst(0.035, 1250, 2.8, 0.22);
        tone(160, 80, 0.04, 'triangle', 0.08);
        break;
      case 'battery_load':
        // Plastic battery cassette slide + metal contact snap
        noiseBurst(0.08, 620, 2.4, 0.16);
        noiseBurst(0.05, 1480, 3.8, 0.18, 0.1);
        tone(140, 88, 0.09, 'sawtooth', 0.1, 0.1, true);
        break;
      case 'tape_insert':
        // Mechanical VHS carriage clunk & capstan spin-up
        noiseBurst(0.11, 480, 2.2, 0.22);
        tone(110, 62, 0.14, 'sawtooth', 0.16, 0.02, true);
        noiseBurst(0.16, 980, 3.0, 0.1, 0.14);
        break;
      case 'tape_rewind':
        // Gritty VHS motor whine & magnetic flutter (no cartoonish sweep)
        noiseBurst(0.24, 1350, 1.8, 0.12);
        tone(145, 118, 0.22, 'sawtooth', 0.08, 0, true);
        break;
      case 'tape_scrub':
        noiseBurst(0.055, 1100 + Math.random() * 500, 1.5, 0.11);
        break;
      case 'valve_turn':
        tone(125, 82, 0.36, 'sawtooth', 0.16, 0, true);
        noiseBurst(0.28, 360, 4.2, 0.14);
        break;
      case 'breaker_flip':
        noiseBurst(0.07, 740, 2.5, 0.24);
        tone(95, 52, 0.08, 'sawtooth', 0.18, 0, true);
        break;
      case 'alarm_klaxon':
        tone(285, 250, 0.42, 'sawtooth', 0.2, 0, true);
        tone(294, 258, 0.42, 'sawtooth', 0.18, 0.01, true);
        tone(285, 250, 0.42, 'sawtooth', 0.18, 0.56, true);
        break;
      case 'chapter_sting':
        // Deep metallic dread resonance
        tone(54, 34, 1.1, 'sawtooth', 0.24, 0, true);
        tone(79, 49, 1.0, 'sawtooth', 0.16, 0.02, true);
        noiseBurst(0.35, 320, 2.0, 0.12, 0.04);
        break;
      case 'blackout_collapse':
        // Distorted tape tear + deep sub drop
        tone(92, 28, 1.25, 'sawtooth', 0.34, 0, true);
        tone(138, 37, 1.1, 'sawtooth', 0.2, 0.02, true);
        noiseBurst(0.65, 620, 1.2, 0.25);
        break;
      case 'countdown_tick':
        noiseBurst(0.04, 1450, 4.5, 0.16);
        tone(410, 390, 0.05, 'sawtooth', 0.1, 0, true);
        break;
      case 'mutant_roar':
        // Heavy distorted guttural roar + sub rumble
        tone(76, 36, 0.85, 'sawtooth', 0.36, 0, true);
        tone(114, 48, 0.78, 'sawtooth', 0.28, 0.02, true);
        tone(182, 74, 0.65, 'sawtooth', 0.2, 0.05, true);
        noiseBurst(0.62, 460, 1.4, 0.32, 0.02);
        break;
      case 'mutant_scream':
        // Piercing agonizing screech when disoriented by acoustic overload
        tone(220, 880, 0.26, 'sawtooth', 0.34, 0.04, true);
        tone(895, 290, 1.05, 'sawtooth', 0.32, 0.28, true);
        tone(640, 185, 1.12, 'sawtooth', 0.24, 0.14, true);
        noiseBurst(0.95, 1750, 1.8, 0.32, 0.06);
        break;
      case 'sound_overload_blast':
        // Harsh PA speaker feedback crunch + sub overload
        tone(68, 29, 0.95, 'sawtooth', 0.34, 0, true);
        tone(1420, 980, 0.52, 'sawtooth', 0.22, 0.02, true);
        tone(1485, 1020, 0.55, 'sawtooth', 0.18, 0.03, true);
        noiseBurst(0.7, 1650, 1.5, 0.28);
        break;
      case 'crucifix_ward':
        // Silver bell ward resonance + cold chime repelling stalker
        tone(528, 524, 0.85, 'sine', 0.22, 0, false);
        tone(792, 786, 0.72, 'triangle', 0.14, 0.03, false);
        tone(1056, 1044, 0.6, 'sine', 0.1, 0.06, false);
        tone(110, 42, 0.45, 'sawtooth', 0.16, 0, true);
        break;
      case 'revolver_shot':
        // Snub-nose .38 Special crack + chest thump + corridor echo tail
        noiseBurst(0.065, 1650, 0.9, 0.42);
        noiseBurst(0.28, 720, 1.1, 0.26, 0.02);
        noiseBurst(0.45, 420, 1.4, 0.14, 0.12);
        tone(168, 44, 0.18, 'sawtooth', 0.38, 0, true);
        tone(92, 34, 0.26, 'sine', 0.34, 0, false);
        break;
      case 'revolver_empty':
        // Metallic dry-fire hammer snap on empty chamber
        noiseBurst(0.024, 2400, 4.2, 0.18);
        tone(380, 210, 0.032, 'triangle', 0.12, 0, false);
        break;
      case 'revolver_reload':
        // Cylinder release click, brass cartridge drops, cylinder spin snap
        noiseBurst(0.04, 1550, 3.6, 0.16);
        noiseBurst(0.05, 1950, 4.2, 0.14, 0.18);
        noiseBurst(0.05, 2050, 4.2, 0.14, 0.34);
        tone(240, 160, 0.06, 'triangle', 0.11, 0.52, false);
        noiseBurst(0.06, 1280, 3.2, 0.2, 0.56);
        break;
      case 'mutant_stun':
        // Heavy staggered mutant flinch roar
        tone(96, 52, 0.55, 'sawtooth', 0.28, 0, true);
        tone(148, 74, 0.42, 'sawtooth', 0.2, 0.03, true);
        noiseBurst(0.32, 620, 1.5, 0.22, 0.04);
        break;
      case 'deodorant_spray':
        // Crisp aerosol nozzle depress click + sustained pressurized mist hiss
        noiseBurst(0.028, 2200, 3.8, 0.14);
        noiseBurst(0.56, 3600, 0.85, 0.24, 0.02);
        noiseBurst(0.48, 1950, 1.1, 0.16, 0.04);
        break;
      case 'projector_jam':
        // Stripped sprocket gear grind + jammed tape transport snap
        tone(142, 48, 0.36, 'sawtooth', 0.28, 0, true);
        noiseBurst(0.14, 720, 2.8, 0.26, 0.02);
        noiseBurst(0.24, 1620, 2.0, 0.18, 0.16);
        break;
      case 'screen_dub_tick':
        tone(880, 860, 0.035, 'triangle', 0.06, 0, false);
        break;
      case 'elevator_gate':
        // Collapsing iron scissor gate slide + heavy latch clank
        noiseBurst(0.24, 720, 2.2, 0.24, 0);
        noiseBurst(0.14, 1480, 3.0, 0.16, 0.08);
        noiseBurst(0.1, 920, 2.4, 0.22, 0.24);
        tone(118, 56, 0.16, 'sawtooth', 0.22, 0.26, true);
        break;
      case 'elevator_hum':
        // 1950s winch motor drone + cable pulley creak across ride
        tone(56, 66, 1.85, 'sawtooth', 0.18, 0, true);
        tone(86, 74, 1.8, 'triangle', 0.12, 0.04, false);
        noiseBurst(0.28, 320, 2.4, 0.12, 0.06);
        noiseBurst(0.22, 420, 2.8, 0.09, 0.65);
        noiseBurst(0.24, 360, 2.4, 0.11, 1.25);
        break;
      case 'elevator_chime':
        // Hydraulic brake hiss + vintage brass two-tone arrival chime
        noiseBurst(0.24, 1380, 1.3, 0.16, 0);
        tone(784, 778, 0.56, 'sine', 0.22, 0.06, false);
        tone(587.3, 583, 0.72, 'sine', 0.2, 0.28, false);
        break;
      case 'exorcism_banish':
        // Deep brass sanctuary bell chord + collapsing demonic shriek + sub release
        tone(528, 524, 1.45, 'sine', 0.26, 0, false);
        tone(792, 786, 1.25, 'triangle', 0.18, 0.02, false);
        tone(1056, 1044, 1.05, 'sine', 0.14, 0.04, false);
        tone(180, 34, 1.35, 'sawtooth', 0.28, 0.06, true);
        noiseBurst(0.95, 1350, 1.4, 0.24, 0.05);
        break;
      case 'surgeon_alert':
        // Sharp dissonant metallic bow sting when Surgeon spots the player
        tone(185, 196, 0.52, 'sawtooth', 0.22, 0, true);
        tone(261, 248, 0.56, 'sawtooth', 0.18, 0.02, true);
        tone(68, 42, 0.65, 'sine', 0.24, 0, false);
        noiseBurst(0.28, 1850, 2.2, 0.14, 0.03);
        break;
      case 'surgeon_hit':
        // Visceral slash + heavy chest thump + panic heartbeat pulse
        noiseBurst(0.11, 2400, 1.4, 0.38, 0);
        noiseBurst(0.22, 920, 1.1, 0.28, 0.02);
        tone(138, 36, 0.34, 'sawtooth', 0.36, 0, true);
        tone(76, 32, 0.42, 'sine', 0.38, 0, false);
        tone(62, 46, 0.16, 'sine', 0.26, 0.32, false);
        tone(58, 42, 0.18, 'sine', 0.22, 0.54, false);
        break;
      case 'locker_door':
        // Hollow steel locker panel swing thud + metallic latch snap
        tone(98, 52, 0.16, 'triangle', 0.22, 0, true);
        noiseBurst(0.08, 620, 2.6, 0.2, 0.01);
        noiseBurst(0.045, 1680, 3.8, 0.14, 0.12);
        break;
      case 'haunt_warning':
        // Pre-arrival eerie 10s dread hum & magnetic tape static tremble
        tone(44, 62, 1.35, 'sawtooth', 0.2, 0, true);
        tone(66, 91, 1.25, 'sine', 0.14, 0.04, false);
        noiseBurst(0.75, 1380, 1.3, 0.14, 0.08);
        break;
      case 'haunt_vanish':
        // Spectral fade-out sigh and tape drop when the Surgeon dissipates
        tone(116, 32, 1.15, 'sawtooth', 0.18, 0, true);
        tone(82, 28, 1.1, 'sine', 0.14, 0.02, false);
        noiseBurst(0.62, 920, 1.2, 0.12, 0.04);
        break;
    }
  }

  public playStoneGrind(worldPos: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.brownBuffer || !this.whiteBuffer) return;
    const panner = this.createHrtfPanner(worldPos);
    if (!panner) return;
    const now = this.ctx.currentTime;

    const grit = this.ctx.createBufferSource();
    grit.buffer = this.brownBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(160, now);
    bp.frequency.linearRampToValueAtTime(95, now + 1.05);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

    grit.connect(bp);
    bp.connect(g);
    g.connect(panner);
    grit.start(now, Math.random() * 1.5, 1.2);

    const scrape = this.ctx.createBufferSource();
    scrape.buffer = this.whiteBuffer;
    const sbp = this.ctx.createBiquadFilter();
    sbp.type = 'bandpass';
    sbp.frequency.setValueAtTime(620, now);
    sbp.frequency.linearRampToValueAtTime(340, now + 1.0);
    sbp.Q.value = 3.4;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.14, now + 0.18);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    scrape.connect(sbp);
    sbp.connect(sg);
    sg.connect(panner);
    scrape.start(now, Math.random() * 1.5, 1.1);
  }

  public playGateSlide(worldPos: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.whiteBuffer) return;
    const panner = this.createHrtfPanner(worldPos);
    if (!panner) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.55);
    osc.frequency.linearRampToValueAtTime(74, now + 1.05);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 5.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);

    osc.connect(bp);
    bp.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 1.15);
  }

  public setTapeDeckAudioState(active: boolean, playing: boolean, irMode = false): void {
    if (!active || !playing) {
      if (this.tapeDeckBedGain && this.ctx) {
        this.tapeDeckBedGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      }
      return;
    }
    this.init();
    if (!this.ctx || !this.compressor || !this.whiteBuffer) return;

    if (!this.tapeDeckBedGain) {
      this.tapeDeckBedGain = this.ctx.createGain();
      this.tapeDeckBedGain.gain.value = 0.0001;
      this.tapeDeckBedGain.connect(this.compressor);

      this.tapeDeckFilter = this.ctx.createBiquadFilter();
      this.tapeDeckFilter.type = 'bandpass';
      this.tapeDeckFilter.frequency.value = 1850;
      this.tapeDeckFilter.Q.value = 0.85;
      this.tapeDeckFilter.connect(this.tapeDeckBedGain);

      this.tapeDeckHissSource = this.ctx.createBufferSource();
      this.tapeDeckHissSource.buffer = this.whiteBuffer;
      this.tapeDeckHissSource.loop = true;
      const hissLevel = this.ctx.createGain();
      hissLevel.gain.value = 0.085;
      this.tapeDeckHissSource.connect(hissLevel);
      hissLevel.connect(this.tapeDeckFilter);
      this.tapeDeckHissSource.start();

      this.tapeDeckMotorOsc = this.ctx.createOscillator();
      this.tapeDeckMotorOsc.type = 'triangle';
      this.tapeDeckMotorOsc.frequency.value = 112;
      const motorLevel = this.ctx.createGain();
      motorLevel.gain.value = 0.045;
      this.tapeDeckMotorOsc.connect(motorLevel);
      motorLevel.connect(this.tapeDeckBedGain);
      this.tapeDeckMotorOsc.start();
    }

    const now = this.ctx.currentTime;
    if (this.tapeDeckFilter) {
      this.tapeDeckFilter.frequency.setTargetAtTime(irMode ? 2450 : 1750, now, 0.08);
    }
    this.tapeDeckBedGain.gain.setTargetAtTime(0.55, now, 0.06);
  }

  public playTapeTimelineCue(tapeId: string, cueIndex: number): void {
    this.init();
    if (!this.ctx || !this.compressor || !this.whiteBuffer || !this.brownBuffer) return;
    const now = this.ctx.currentTime;
    const ws = this.createDistortionNode();

    const synthNoise = (
      dur: number,
      bpFreq: number,
      q: number,
      peak: number,
      delay = 0,
      useBrown = false,
      panVal = 0
    ) => {
      if (!this.ctx || !this.compressor || !this.whiteBuffer || !this.brownBuffer) return;
      const t = now + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = useBrown ? this.brownBuffer : this.whiteBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = bpFreq;
      bp.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(peak, t + Math.min(0.06, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = panVal;
      src.connect(bp);
      bp.connect(g);
      g.connect(panner);
      panner.connect(this.compressor);
      src.start(t, Math.random() * 1.8, dur + 0.04);
    };

    const synthTone = (
      f1: number,
      f2: number,
      dur: number,
      type: OscillatorType,
      peak: number,
      delay = 0,
      distort = false,
      panVal = 0
    ) => {
      if (!this.ctx || !this.compressor) return;
      const t = now + delay;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f1, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(22, f2), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = panVal;
      if (distort && ws) {
        osc.connect(ws);
        ws.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(panner);
      panner.connect(this.compressor);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    };

    if (tapeId === 'tape_01') {
      if (cueIndex === 0) {
        // Pier wind + hollow plank steps
        synthNoise(1.6, 260, 0.9, 0.16, 0, true, -0.2);
        synthNoise(0.14, 240, 1.4, 0.14, 0.35, true, 0);
        synthNoise(0.14, 210, 1.4, 0.14, 0.95, true, 0.1);
      } else if (cueIndex === 1) {
        // More footsteps approaching gate
        synthNoise(0.12, 650, 1.2, 0.12, 0, false, -0.1);
        synthNoise(0.12, 720, 1.2, 0.12, 0.45, false, 0.1);
      } else if (cueIndex === 2) {
        // Keypad 1-0-2-4 dial beeps
        [620, 520, 680, 760].forEach((f, idx) => {
          synthTone(f, f * 0.97, 0.075, 'sawtooth', 0.11, idx * 0.34, true, -0.25);
        });
      } else if (cueIndex === 3) {
        // Distant metallic splash & wood piling drag from lake
        synthNoise(0.45, 920, 1.3, 0.22, 0, false, 0.55);
        synthTone(145, 76, 0.65, 'sawtooth', 0.14, 0.35, true, 0.45);
      } else if (cueIndex === 4) {
        // Rising tape static surge
        synthNoise(0.75, 1900, 1.0, 0.18, 0, false, 0);
      }
    } else if (tapeId === 'tape_02') {
      if (cueIndex === 0) {
        synthNoise(0.11, 680, 2.0, 0.14, 0, true, 0);
        synthNoise(0.11, 640, 2.0, 0.14, 0.55, true, 0.1);
      } else if (cueIndex === 1) {
        // Rolling wheelchair squeak across corridor
        synthTone(860, 740, 0.28, 'triangle', 0.08, 0, false, 0.35);
        synthTone(890, 760, 0.24, 'triangle', 0.07, 0.52, false, -0.15);
        synthNoise(0.9, 420, 1.5, 0.09, 0.1, true, 0.1);
      } else if (cueIndex === 2) {
        // Low 60Hz intercom hum + speaker breathing
        synthTone(60, 60, 1.4, 'sawtooth', 0.09, 0, false, -0.3);
        synthNoise(0.95, 580, 3.2, 0.12, 0.25, false, -0.3);
      } else if (cueIndex === 3) {
        // Sharp triple knock behind camera
        [0, 0.22, 0.44].forEach((d) => {
          synthTone(148, 52, 0.14, 'sine', 0.34, d, false, -0.55);
        });
      } else if (cueIndex === 4) {
        // Lens whip static burst
        synthNoise(0.35, 1650, 1.1, 0.24, 0, false, 0);
      }
    } else if (tapeId === 'tape_03') {
      if (cueIndex === 0) {
        // Heavy wet breathing + IR capacitor whine
        synthNoise(1.2, 340, 2.6, 0.2, 0, true, 0.2);
        synthTone(2150, 2080, 1.1, 'sine', 0.025, 0, false, 0);
      } else if (cueIndex === 1) {
        // Metal isolation door creak + heavy tread
        synthTone(165, 118, 0.65, 'sawtooth', 0.14, 0, true, 0.35);
        synthTone(78, 42, 0.32, 'sine', 0.26, 0.75, false, 0.25);
      } else if (cueIndex === 2) {
        // Towering creature pacing beside Cell 104
        synthTone(72, 38, 0.3, 'sine', 0.28, 0, false, 0.2);
        synthTone(68, 36, 0.3, 'sine', 0.26, 0.65, false, 0.1);
        synthNoise(0.85, 290, 2.0, 0.18, 0.2, true, 0.15);
      } else if (cueIndex === 3) {
        // IR static crackle
        synthNoise(0.18, 1700, 1.5, 0.16, 0, false, -0.2);
      } else if (cueIndex === 4) {
        // Static surge + timestamp jump
        synthNoise(0.65, 1450, 0.9, 0.26, 0, false, 0);
        synthTone(110, 48, 0.45, 'sawtooth', 0.2, 0.05, true, 0);
      }
    } else if (tapeId === 'tape_04') {
      if (cueIndex === 0) {
        // Water lapping inside immersion tank
        synthNoise(1.4, 520, 1.8, 0.14, 0, true, 0);
        synthNoise(0.32, 820, 2.2, 0.1, 0.55, false, 0.2);
      } else if (cueIndex === 1) {
        // Relay switch flips I UP · II DN · III UP
        [0, 0.35, 0.7].forEach((d) => {
          synthNoise(0.07, 880, 2.6, 0.2, d, false, 0.3);
          synthTone(105, 58, 0.09, 'sawtooth', 0.15, d, true, 0.3);
        });
      } else if (cueIndex === 2) {
        // Audible glass crack + wet slap on observation window
        synthNoise(0.12, 2400, 1.2, 0.32, 0, false, 0);
        synthTone(340, 120, 0.18, 'sawtooth', 0.22, 0.02, true, 0);
        synthNoise(0.24, 650, 1.6, 0.2, 0.45, true, -0.15);
      } else if (cueIndex === 3) {
        // IR switch click + UV hum shift
        synthNoise(0.06, 1650, 3.0, 0.2, 0, false, 0);
        synthTone(190, 95, 0.35, 'sawtooth', 0.08, 0.05, true, 0);
      } else if (cueIndex === 4) {
        synthNoise(0.45, 1400, 1.2, 0.14, 0, false, 0);
      }
    } else if (tapeId === 'tape_05') {
      if (cueIndex === 0) {
        // Ankle-deep water splashes + panting breath
        synthNoise(0.26, 860, 1.3, 0.19, 0, false, -0.2);
        synthNoise(0.26, 780, 1.3, 0.18, 0.58, false, 0.2);
        synthNoise(0.4, 520, 3.2, 0.11, 0.2, true, 0);
      } else if (cueIndex === 1) {
        // Boiler Valve B bleed hiss
        synthTone(130, 86, 0.36, 'sawtooth', 0.15, 0, true, 0);
        synthNoise(0.95, 2100, 1.4, 0.14, 0.12, false, 0.1);
      } else if (cueIndex === 2) {
        // Valve C + distant deep creature splash
        synthTone(125, 82, 0.34, 'sawtooth', 0.15, 0, true, 0.35);
        synthNoise(0.4, 720, 1.2, 0.22, 0.55, false, 0.4);
      } else if (cueIndex === 3) {
        // Massive splashing charge + growl down flooded corridor
        synthTone(74, 38, 0.85, 'sawtooth', 0.28, 0, true, 0.2);
        [0.1, 0.48, 0.86].forEach((d) => {
          synthNoise(0.28, 680, 1.1, 0.28, d, false, 0.15);
          synthTone(65, 34, 0.24, 'sine', 0.26, d, false, 0.15);
        });
      } else if (cueIndex === 4) {
        // Camera drops onto concrete + magnetic static tear
        synthTone(115, 36, 0.22, 'sine', 0.38, 0, false, 0);
        synthNoise(0.55, 1300, 0.9, 0.28, 0.04, false, 0);
      }
    } else if (tapeId === 'tape_06') {
      if (cueIndex === 0) {
        synthNoise(0.3, 520, 1.4, 0.14, 0, false, -0.45);
      } else if (cueIndex === 1) {
        // Very close binaural slow breathing directly over microphone capsule
        synthNoise(1.25, 310, 2.8, 0.26, 0, true, -0.15);
        synthNoise(1.25, 290, 2.8, 0.24, 1.65, true, 0.15);
      } else if (cueIndex === 2) {
        // Slow massive wet steps walking beside the lens
        [0, 0.75, 1.5].forEach((d, idx) => {
          synthNoise(0.32, 640, 1.2, 0.26, d, false, -0.3 + idx * 0.3);
          synthTone(62, 32, 0.26, 'sine', 0.28, d, false, -0.3 + idx * 0.3);
        });
      } else if (cueIndex === 3) {
        // Audio clips to static overload
        synthNoise(0.95, 1650, 0.85, 0.32, 0, false, 0);
      }
    } else if (tapeId === 'tape_07') {
      if (cueIndex === 0) {
        // Calm EKG monitor beeps
        [0, 0.85, 1.7].forEach((d) => {
          synthTone(980, 980, 0.09, 'sine', 0.08, d, false, -0.35);
        });
      } else if (cueIndex === 1) {
        // Accelerated EKG + surgical instrument clink
        [0, 0.45, 0.88, 1.28].forEach((d) => {
          synthTone(1040, 1040, 0.07, 'sine', 0.1, d, false, -0.3);
        });
        synthTone(2600, 1850, 0.14, 'triangle', 0.07, 0.25, false, 0.4);
      } else if (cueIndex === 2) {
        // Restraint snap & bone crack
        synthNoise(0.16, 1250, 1.4, 0.32, 0, false, 0);
        synthTone(165, 58, 0.25, 'sawtooth', 0.24, 0.02, true, 0);
      } else if (cueIndex === 3) {
        // Operating room alarm klaxon + specimen roar
        synthTone(285, 250, 0.42, 'sawtooth', 0.2, 0, true, 0.35);
        synthTone(285, 250, 0.42, 'sawtooth', 0.18, 0.56, true, 0.35);
        synthTone(78, 38, 0.85, 'sawtooth', 0.32, 0.15, true, 0);
      } else if (cueIndex === 4) {
        // Acoustic feedback screech
        synthTone(1420, 960, 0.65, 'sawtooth', 0.18, 0, true, 0);
        synthNoise(0.65, 1700, 1.4, 0.24, 0, false, 0);
      }
    } else if (tapeId === 'tape_08') {
      if (cueIndex === 0) {
        // Gravel steps & foggy graveyard wind
        synthNoise(1.4, 300, 0.9, 0.16, 0, true, 0);
        synthNoise(0.14, 1350, 1.3, 0.14, 0.25, false, -0.15);
        synthNoise(0.14, 1280, 1.3, 0.14, 0.8, false, 0.15);
      } else if (cueIndex === 1) {
        // Shovel scraping limestone
        synthNoise(0.32, 1150, 2.2, 0.18, 0, false, 0.25);
        synthNoise(0.28, 920, 2.2, 0.15, 0.62, false, -0.2);
      } else if (cueIndex === 2) {
        // Heavy crypt iron door creaks open
        synthTone(135, 185, 0.65, 'sawtooth', 0.16, 0, true, 0);
      } else if (cueIndex === 3) {
        // Deep creature breath & stone niche steps
        synthNoise(0.95, 280, 2.6, 0.22, 0, true, 0.25);
        synthTone(72, 38, 0.28, 'sine', 0.24, 0.45, false, 0.25);
        synthTone(68, 36, 0.28, 'sine', 0.22, 1.05, false, 0.2);
      } else if (cueIndex === 4) {
        // Heavy iron door slam + deep sub hum
        synthTone(110, 38, 0.3, 'sine', 0.34, 0, false, 0);
        synthTone(54, 34, 0.95, 'sawtooth', 0.2, 0.08, true, 0);
      }
    } else if (tapeId === 'tape_09') {
      if (cueIndex === 0) {
        // Guard aisle footsteps & intake buzzer
        synthNoise(0.12, 580, 1.5, 0.14, 0, true, -0.15);
        synthNoise(0.12, 540, 1.5, 0.14, 0.42, true, 0.15);
        synthTone(220, 215, 0.22, 'sawtooth', 0.08, 0.75, false, 0);
      } else if (cueIndex === 1) {
        // Iron cell gate bars rattle sharply
        [0, 0.11, 0.24].forEach((d, idx) => {
          synthTone(680 - idx * 45, 320, 0.24, 'triangle', 0.18, d, true, -0.35);
          synthNoise(0.14, 1550, 2.2, 0.2, d, false, -0.35);
        });
      } else if (cueIndex === 2) {
        // Lamp toggle click + tense shackle clink
        synthTone(1450, 720, 0.04, 'square', 0.08, 0, false, 0);
        synthNoise(0.16, 2200, 3.0, 0.12, 0.35, false, 0.3);
      } else if (cueIndex === 3) {
        // Heavy metal chain drag & guttural breath behind bars
        synthNoise(0.85, 1250, 1.8, 0.18, 0, false, 0.25);
        synthNoise(0.75, 290, 2.8, 0.2, 0.45, true, 0.25);
        synthTone(72, 44, 0.55, 'sawtooth', 0.16, 0.5, true, 0.25);
      } else if (cueIndex === 4) {
        // Steel gate clang shut + tape static surge
        synthTone(125, 42, 0.28, 'sine', 0.32, 0, false, -0.2);
        synthNoise(0.55, 1750, 1.0, 0.22, 0.15, false, 0);
      }
    } else if (tapeId === 'tape_10') {
      if (cueIndex === 0) {
        // IR whine + distant detention buzzer
        synthTone(2180, 2120, 1.2, 'sine', 0.03, 0, false, 0);
        synthTone(175, 170, 0.45, 'sawtooth', 0.09, 0.3, false, -0.3);
      } else if (cueIndex === 1) {
        // Restraint snap & iron link clatter
        synthNoise(0.18, 1700, 1.8, 0.22, 0, false, 0.2);
        synthTone(920, 480, 0.16, 'triangle', 0.14, 0.25, false, 0.25);
      } else if (cueIndex === 2) {
        // Slow concrete boots + wall scrape
        synthTone(76, 42, 0.24, 'sine', 0.22, 0, false, -0.2);
        synthNoise(0.45, 980, 2.2, 0.12, 0.42, false, 0.15);
      } else if (cueIndex === 3) {
        // Crate lid scrape & low sub hum
        synthNoise(0.35, 620, 1.6, 0.16, 0, false, -0.25);
        synthTone(58, 36, 0.8, 'sawtooth', 0.14, 0.25, true, 0);
      } else if (cueIndex === 4) {
        // Heavy steel bar strike + mutant roar distortion
        synthTone(520, 180, 0.32, 'triangle', 0.26, 0, true, 0);
        synthTone(82, 38, 0.72, 'sawtooth', 0.28, 0.08, true, 0);
        synthNoise(0.65, 1650, 1.1, 0.24, 0.18, false, 0);
      }
    }
  }

  public dispose(): void {
    for (const id of this.cleanupTimers) {
      clearTimeout(id);
    }
    this.cleanupTimers.clear();
    this.lastListenerState = null;
    this.lastAtmosphereState = null;
    try {
      this.tapeDeckHissSource?.stop();
      this.tapeDeckMotorOsc?.stop();
    } catch {
      // Ignore already-stopped source errors
    }
    this.tapeDeckHissSource = null;
    this.tapeDeckMotorOsc = null;
    this.tapeDeckBedGain = null;
    this.tapeDeckFilter = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
