const STORAGE_KEY = 'artery-city-audio';

const DEFAULT_SETTINGS = {
  muted: false,
  master: 0.72,
  ambient: 0.42,
  traffic: 0.5,
  ui: 0.7
};

export class AudioSystem {
  constructor() {
    this.context = null;
    this.enabled = false;
    this.nodes = null;
    this.settings = this.loadSettings();
    this.lastTrafficLevel = 0;
  }

  loadSettings() {
    try {
      return {
        ...DEFAULT_SETTINGS,
        ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
  }

  async unlock() {
    if (!this.context) this.createMixer();
    if (!this.context) return;
    if (this.context.state === 'suspended') await this.context.resume();
    this.enabled = true;
    this.applySettings();
  }

  createMixer() {
    const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContextClass) return;
    this.context = new AudioContextClass();
    const master = this.context.createGain();
    const ambient = this.context.createGain();
    const traffic = this.context.createGain();
    const ui = this.context.createGain();
    ambient.connect(master);
    traffic.connect(master);
    ui.connect(master);
    master.connect(this.context.destination);

    const ambientFilter = this.context.createBiquadFilter();
    ambientFilter.type = 'lowpass';
    ambientFilter.frequency.value = 520;
    ambientFilter.Q.value = 0.45;
    ambientFilter.connect(ambient);

    const ambientLow = this.context.createOscillator();
    const ambientHigh = this.context.createOscillator();
    ambientLow.type = 'sine';
    ambientHigh.type = 'triangle';
    ambientLow.frequency.value = 46;
    ambientHigh.frequency.value = 73;
    ambientLow.connect(ambientFilter);
    ambientHigh.connect(ambientFilter);
    ambientLow.start();
    ambientHigh.start();

    const trafficFilter = this.context.createBiquadFilter();
    trafficFilter.type = 'lowpass';
    trafficFilter.frequency.value = 180;
    trafficFilter.Q.value = 1.2;
    const engineLow = this.context.createOscillator();
    const engineHigh = this.context.createOscillator();
    engineLow.type = 'sawtooth';
    engineHigh.type = 'triangle';
    engineLow.frequency.value = 58;
    engineHigh.frequency.value = 92;
    engineLow.connect(trafficFilter);
    engineHigh.connect(trafficFilter);
    trafficFilter.connect(traffic);
    engineLow.start();
    engineHigh.start();

    this.nodes = {
      master,
      ambient,
      traffic,
      ui,
      ambientFilter,
      trafficFilter,
      ambientLow,
      ambientHigh,
      engineLow,
      engineHigh
    };
    this.applySettings(true);
  }

  applySettings(immediate = false) {
    if (!this.context || !this.nodes) return;
    const now = this.context.currentTime;
    const time = immediate ? now : now + 0.08;
    this.nodes.master.gain.linearRampToValueAtTime(
      this.settings.muted ? 0 : this.settings.master,
      time
    );
    this.nodes.ambient.gain.linearRampToValueAtTime(this.settings.ambient * 0.035, time);
    this.nodes.ui.gain.linearRampToValueAtTime(this.settings.ui, time);
    this.updateTrafficGain(this.lastTrafficLevel, time);
  }

  setSetting(key, value) {
    if (!(key in DEFAULT_SETTINGS)) return;
    this.settings[key] = key === 'muted'
      ? Boolean(value)
      : Math.max(0, Math.min(1, Number(value)));
    this.saveSettings();
    this.applySettings();
  }

  update(stats, paused = false, replay = false) {
    if (!this.context || !this.nodes) return;
    const vehicleLoad = Math.min(1, (stats.vehicles ?? 0) / 120);
    const congestionLoad = Math.min(1, (stats.congestion ?? 0) / 100);
    const activity = paused || replay ? 0.08 : Math.min(1, vehicleLoad * 0.78 + congestionLoad * 0.36);
    this.lastTrafficLevel = activity;
    const now = this.context.currentTime;
    this.updateTrafficGain(activity, now + 0.18);
    this.nodes.trafficFilter.frequency.linearRampToValueAtTime(140 + activity * 520, now + 0.18);
    this.nodes.engineLow.frequency.linearRampToValueAtTime(52 + activity * 32, now + 0.18);
    this.nodes.engineHigh.frequency.linearRampToValueAtTime(84 + activity * 55, now + 0.18);
    this.nodes.ambientFilter.frequency.linearRampToValueAtTime(
      430 + Math.min(1, vehicleLoad + 0.15) * 280,
      now + 0.25
    );
  }

  updateTrafficGain(activity, time) {
    if (!this.nodes) return;
    this.nodes.traffic.gain.linearRampToValueAtTime(
      this.settings.traffic * activity * 0.055,
      time
    );
  }

  blip(frequency = 420, duration = 0.06) {
    if (!this.enabled || !this.context || !this.nodes || this.settings.muted) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.frequency.value = frequency;
    oscillator.type = 'triangle';
    gain.gain.setValueAtTime(0.045, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);
    oscillator.connect(gain).connect(this.nodes.ui);
    oscillator.start();
    oscillator.stop(this.context.currentTime + duration);
  }

  state() {
    return {
      enabled: this.enabled,
      contextState: this.context?.state ?? 'locked',
      settings: { ...this.settings },
      trafficLevel: this.lastTrafficLevel,
      mixerReady: Boolean(this.nodes)
    };
  }
}
