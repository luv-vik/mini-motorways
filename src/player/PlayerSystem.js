const DB_NAME = 'artery-city-players';
const STORE = 'profiles';
const CHALLENGE_STORE = 'challenge-scores';
const SESSION_KEY = 'artery-city-player-session';
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_HASH_LENGTH = 32;
const PBKDF2_ALGORITHM = 'PBKDF2';
const AUTH_ATTEMPTS_KEY = 'artery-city-auth-attempts';
const MAX_AUTH_ATTEMPTS = 5;
const LOCKOUT_BASE_MS = 15000; // 15 seconds base lockout

export class PlayerSystem {
  constructor() {
    this.db = null;
    this.profile = null;
  }

  getAuthAttempts(email) {
    try {
      const data = JSON.parse(localStorage.getItem(AUTH_ATTEMPTS_KEY) ?? '{}');
      return data[email.toLowerCase()] ?? { count: 0, lastAttempt: 0 };
    } catch {
      return { count: 0, lastAttempt: 0 };
    }
  }

  setAuthAttempts(email, attempts) {
    try {
      const data = JSON.parse(localStorage.getItem(AUTH_ATTEMPTS_KEY) ?? '{}');
      data[email.toLowerCase()] = attempts;
      localStorage.setItem(AUTH_ATTEMPTS_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  checkRateLimit(email) {
    const normalizedEmail = email.toLowerCase();
    const attempts = this.getAuthAttempts(normalizedEmail);
    const now = Date.now();
    const lockoutDuration = LOCKOUT_BASE_MS * Math.pow(2, Math.max(0, attempts.count - MAX_AUTH_ATTEMPTS));
    if (attempts.count >= MAX_AUTH_ATTEMPTS && now - attempts.lastAttempt < lockoutDuration) {
      const remaining = Math.ceil((lockoutDuration - (now - attempts.lastAttempt)) / 1000);
      throw new Error(`Too many failed attempts. Please wait ${remaining} seconds before trying again.`);
    }
  }

  recordAuthAttempt(email, success) {
    const normalizedEmail = email.toLowerCase();
    if (success) {
      this.setAuthAttempts(normalizedEmail, { count: 0, lastAttempt: 0 });
    } else {
      const attempts = this.getAuthAttempts(normalizedEmail);
      attempts.count += 1;
      attempts.lastAttempt = Date.now();
      this.setAuthAttempts(normalizedEmail, attempts);
    }
  }

  async open() {
    if (this.db) return this.db;
    this.db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'email' });
        }
        if (!db.objectStoreNames.contains(CHALLENGE_STORE)) {
          const scores = db.createObjectStore(CHALLENGE_STORE, { keyPath: 'id' });
          scores.createIndex('challengeId', 'challengeId');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.db;
  }

  async restoreSession() {
    const email = localStorage.getItem(SESSION_KEY);
    if (!email) return null;
    this.profile = await this.get(email);
    if (!this.profile) localStorage.removeItem(SESSION_KEY);
    return this.publicProfile();
  }

  async register({ displayName, email, password }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const name = String(displayName).trim();
    if (name.length < 2) throw new Error('Display name must contain at least 2 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Enter a valid email address.');
    if (String(password).length < 6) throw new Error('Password must contain at least 6 characters.');
    this.checkRateLimit(normalizedEmail);
    if (await this.get(normalizedEmail)) throw new Error('A player with this email already exists.');

    const salt = this.randomSalt();
    const passwordHash = await this.hashPassword(password, salt);
    const profile = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      displayName: name.slice(0, 28),
      passwordHash,
      salt,
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      stats: {
        gamesStarted: 0,
        citiesSaved: 0,
        bestTrips: 0,
        bestWeek: 1,
        totalTrips: 0,
        playSeconds: 0
      }
    };
    await this.put(profile);
    this.recordAuthAttempt(normalizedEmail, true);
    this.profile = profile;
    localStorage.setItem(SESSION_KEY, normalizedEmail);
    return this.publicProfile();
  }

  async signIn({ email, password }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    this.checkRateLimit(normalizedEmail);
    const profile = await this.get(normalizedEmail);
    if (!profile) {
      this.recordAuthAttempt(normalizedEmail, false);
      throw new Error('No player profile was found for this email.');
    }
    const passwordHash = await this.hashPassword(password, profile.salt);
    if (passwordHash !== profile.passwordHash) {
      this.recordAuthAttempt(normalizedEmail, false);
      throw new Error('Incorrect password.');
    }
    this.recordAuthAttempt(normalizedEmail, true);
    profile.lastSeenAt = Date.now();
    await this.put(profile);
    this.profile = profile;
    localStorage.setItem(SESSION_KEY, normalizedEmail);
    return this.publicProfile();
  }

  signOut() {
    this.profile = null;
    localStorage.removeItem(SESSION_KEY);
  }

  async rename(displayName) {
    if (!this.profile) throw new Error('Sign in before editing your profile.');
    const name = String(displayName).trim();
    if (name.length < 2) throw new Error('Display name must contain at least 2 characters.');
    this.profile.displayName = name.slice(0, 28);
    this.profile.lastSeenAt = Date.now();
    await this.put(this.profile);
    return this.publicProfile();
  }

  async recordProgress({ trips = 0, week = 1, playSeconds = 0, gamesStarted = 0, citiesSaved = 0 }) {
    if (!this.profile) return null;
    const stats = this.profile.stats;
    stats.bestTrips = Math.max(stats.bestTrips, trips);
    stats.bestWeek = Math.max(stats.bestWeek, week);
    stats.playSeconds += Math.max(0, playSeconds);
    stats.gamesStarted += Math.max(0, gamesStarted);
    stats.citiesSaved += Math.max(0, citiesSaved);
    this.profile.lastSeenAt = Date.now();
    await this.put(this.profile);
    return this.publicProfile();
  }

  async recordCompletedTrips(amount) {
    if (!this.profile || amount <= 0) return null;
    this.profile.stats.totalTrips += amount;
    await this.put(this.profile);
    return this.publicProfile();
  }

  async recordChallengeResult({ challengeId, mode, seed, level, trips, week, avgTravel }) {
    if (!this.profile || !challengeId) return null;
    const id = `${challengeId}:${this.profile.id}`;
    const existing = await this.getChallengeScore(id);
    const result = {
      id,
      challengeId,
      playerId: this.profile.id,
      displayName: this.profile.displayName,
      mode,
      seed,
      level,
      trips: Math.max(0, Math.floor(trips)),
      week: Math.max(1, Math.floor(week)),
      avgTravel: Math.max(0, Number(avgTravel) || 0),
      completedAt: Date.now()
    };
    if (existing && compareChallengeScores(existing, result) <= 0) return existing;
    const db = await this.open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHALLENGE_STORE, 'readwrite');
      tx.objectStore(CHALLENGE_STORE).put(result);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return result;
  }

  async challengeLeaderboard(challengeId, limit = 10) {
    if (!challengeId) return [];
    const db = await this.open();
    const scores = await new Promise((resolve, reject) => {
      const request = db.transaction(CHALLENGE_STORE, 'readonly')
        .objectStore(CHALLENGE_STORE)
        .index('challengeId')
        .getAll(challengeId);
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error);
    });
    return scores
      .sort(compareChallengeScores)
      .slice(0, Math.max(1, limit))
      .map((score, index) => ({ ...score, rank: index + 1 }));
  }

  async getChallengeScore(id) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(CHALLENGE_STORE, 'readonly').objectStore(CHALLENGE_STORE).get(id);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  }

  publicProfile() {
    if (!this.profile) return null;
    const { passwordHash, salt, ...safe } = this.profile;
    return structuredClone(safe);
  }

  async get(email) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(email);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  }

  async put(profile) {
    const db = await this.open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(profile);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  randomSalt() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes));
  }

  async hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: PBKDF2_ALGORITHM },
      false,
      ['deriveBits']
    );
    const saltBytes = encoder.encode(salt);
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: PBKDF2_ALGORITHM,
        salt: saltBytes,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256'
      },
      keyMaterial,
      PBKDF2_HASH_LENGTH * 8
    );
    return [...new Uint8Array(derivedBits)].map((value) => value.toString(16).padStart(2, '0')).join('');
  }
}

function compareChallengeScores(a, b) {
  return b.trips - a.trips
    || b.week - a.week
    || a.avgTravel - b.avgTravel
    || a.completedAt - b.completedAt;
}
