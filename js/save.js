/**
 * Nebula Brewery — Save/Load System
 * Persistence only: the save in localStorage, its version and migrations, backups, export and import.
 * Per GDD Section 12.2. What happens while you are away is the engine's business (engine.away()).
 */

import { replaceState, createInitialState, getState } from './state.js';

const SAVE_KEY = 'nebula-brewery-save';
const BACKUP_KEY = 'nebula-brewery-backups';
const UNREADABLE_KEY = 'nebula-brewery-save-unreadable';
export const POSTCARDS_KEY = 'nebula-brewery-postcards';
const SAVE_INTERVAL = 30000; // 30 seconds
const DAILY_BACKUPS = 3;

/**
 * The shape of a save. Saves written before this stamp existed count as version 1.
 * Raise it whenever a release changes what a save means, and add the migration below.
 */
export const SAVE_VERSION = 4;

/**
 * Each entry brings a save up to the version it is filed under, from the version before.
 * A migration that has shipped is never edited: write the next one. tests/fixtures holds a save
 * from every version, and tests/save.test.js loads them all.
 */
const MIGRATIONS = {
    /* 2 (v2.0.0, the WebGL release): saves from before there were secrets; and v1 handed the Void
       to anyone who bought the last ship, where now it has to be found. */
    2(s) {
        if (!s.secretFlags) s.secretFlags = {};
        if (s.zones && s.zones.theVoid && !s.secretFlags.voidFound) delete s.zones.theVoid;
    },
    /* 3 (v2.0.1): Cosmic Memory is one per Big Bang (GDD 9.1). Older releases paid more the longer
       you waited, up to millions. The old figure is kept, as a keepsake, and no longer counts. */
    3(s) {
        const bangs = s.prestigeCount || 0;
        if ((s.cosmicMemory || 0) > bangs) {
            if (!s.keepsakes) s.keepsakes = {};
            s.keepsakes.memoryBeforeAudit = s.cosmicMemory;
            s.cosmicMemory = bangs;
        }
    },
    /* 4 (v2.1.0): the Messenger's gift used to be stored as a standing effect that nothing applied.
       It is now what the Expansion document says it is: a little extra the next time you are away. */
    4(s) {
        if (Array.isArray(s.patronBuffs) && s.patronBuffs.some((b) => b && b.type === 'offlineMultiplier')) {
            s.patronBuffs = s.patronBuffs.filter((b) => !b || b.type !== 'offlineMultiplier');
            s.nextAway = Math.max(s.nextAway || 0, 0.05);
        }
    },
};

let autoSaveTimer = null;
let newer = null;           // set when the save on this device was written by a later release than this code
let frozen = false;         // set when this page must not write any more (another tab has the game, or a backup was just restored)
let importError = null;
let report = {};            // what the last loadGame() had to do

/* ── storage that may be full, blocked, or absent ─────────────────── */

function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
}
function write(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}
function parse(text) {
    try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
}
const looksLikeASave = (s) => !!s && typeof s.stardust === 'number' && !!s.buildings && typeof s.buildings === 'object';

/** Bring a save object up to SAVE_VERSION, in place. Returns the version it came from. */
function migrate(saved) {
    const from = saved.version || 1;
    for (let v = from + 1; v <= SAVE_VERSION; v++) if (MIGRATIONS[v]) MIGRATIONS[v](saved);
    saved.version = SAVE_VERSION;
    return from;
}

/** A system clock that was set back leaves times in the future. Nothing waits on those. */
function tidyTimes(saved, now) {
    if (saved.lastSaved > now) saved.lastSaved = now;
    if (saved.lastPatronVisit > now) saved.lastPatronVisit = now;
    if (saved.activePatron && saved.activePatron.arrivalTime > now) saved.activePatron.arrivalTime = now;
}

/* ── what the outside can ask ─────────────────────────────────────── */

/** The version of a stored save this code is too old to read, or null. While it is set, nothing is written. */
export function newerSave() {
    return newer;
}

/** Why the last importSave() or importFile() failed: 'newer', 'invalid', or null. */
export function importProblem() {
    return importError;
}

/**
 * What the last loadGame() had to do, so the interface can say so:
 * { migratedFrom, audit: { before, after }, recoveredFrom: { kind, at }, unreadable }. Empty when nothing happened.
 */
export function loadReport() {
    return report;
}

/** The save exactly as it is stored, as a string that "Load a save" accepts. */
export function storedSave() {
    const raw = read(SAVE_KEY);
    try { return raw ? btoa(unescape(encodeURIComponent(raw))) : null; } catch (e) { return null; }
}

/** Stop writing: another tab has the game now. */
export function freeze() {
    frozen = true;
    if (autoSaveTimer) clearInterval(autoSaveTimer);
    autoSaveTimer = null;
}

/* ── saving and loading ───────────────────────────────────────────── */

/**
 * Serialize and save current state to localStorage
 */
export function saveGame() {
    if (newer || frozen) return false;      // never write over a save this code does not understand, or another tab's
    try {
        const saveData = { ...getState(), version: SAVE_VERSION, lastSaved: Date.now() };
        localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
        return true;
    } catch (e) {
        console.error('Save failed:', e);
        return false;
    }
}

/**
 * Load game state from localStorage
 * Returns null if no save exists (or if the one that exists must not be touched: see newerSave())
 */
export function loadGame(now = Date.now()) {
    report = {};
    newer = null;
    frozen = false;         // whoever loads the save owns it from here on
    let raw = read(SAVE_KEY);
    if (!raw) return null;

    let saved = parse(raw);
    if (!looksLikeASave(saved)) {
        /* The save cannot be read. Put it aside untouched, and fall back to the newest backup that can be. */
        write(UNREADABLE_KEY, raw);
        saved = null;
        for (const b of listBackups()) {
            const s = parse(b.raw);
            if (looksLikeASave(s)) { saved = s; raw = b.raw; report.recoveredFrom = { kind: b.kind, at: b.at }; break; }
        }
        if (!saved) { report.unreadable = true; return null; }
    }

    // A save from a later release (an old copy of the page was served, or a release was rolled back): leave it alone
    if (saved.version > SAVE_VERSION) {
        newer = saved.version;
        return null;
    }

    const before = saved.cosmicMemory || 0;
    if ((saved.version || 1) < SAVE_VERSION) {
        keepBackup('migration', raw, now, { version: saved.version || 1 });
        report.migratedFrom = migrate(saved);
        if ((saved.cosmicMemory || 0) !== before) report.audit = { before, after: saved.cosmicMemory || 0 };
    }
    keepDaily(raw, now);
    tidyTimes(saved, now);

    // Merge with defaults to handle new fields added in updates
    return deepMerge(createInitialState(now), saved);
}

/**
 * Export save as base64 string
 */
export function exportSave() {
    try {
        const saveData = { ...getState(), version: SAVE_VERSION, lastSaved: Date.now() };
        const json = JSON.stringify(saveData);
        return btoa(unescape(encodeURIComponent(json)));
    } catch (e) {
        console.error('Export failed:', e);
        return null;
    }
}

/** Take a save object from outside (a pasted string, a file) and make it the game. */
function adopt(saved) {
    if (!looksLikeASave(saved)) {
        importError = 'invalid';
        return false;
    }
    if (saved.version > SAVE_VERSION) {
        importError = 'newer';
        return false;
    }
    const current = read(SAVE_KEY);
    if (current) keepBackup('replaced', current, Date.now());       // what was here before the import
    migrate(saved);
    tidyTimes(saved, Date.now());
    replaceState(deepMerge(createInitialState(), saved));
    saveGame();
    return true;
}

/**
 * Import a base64 save string
 */
export function importSave(str) {
    importError = null;
    try {
        const json = decodeURIComponent(escape(atob(str.trim())));
        return adopt(JSON.parse(json));
    } catch (e) {
        console.error('Import failed:', e);
        importError = 'invalid';
        return false;
    }
}

/**
 * The whole game as the text of a file: the save, and the postcards that go with it.
 * Plain JSON, so it can be read, kept for years, and handed to someone else.
 */
export function exportFile() {
    try {
        const save = { ...getState(), version: SAVE_VERSION, lastSaved: Date.now() };
        return JSON.stringify({ game: 'nebula-brewery', format: 1, savedAt: new Date().toISOString(), save, postcards: parse(read(POSTCARDS_KEY)) });
    } catch (e) {
        console.error('Export failed:', e);
        return null;
    }
}

/** Load what exportFile() wrote. A file holding only a save string works too. */
export function importFile(text) {
    importError = null;
    const data = parse(text);
    if (!data) return importSave(String(text || ''));
    if (data.game === 'nebula-brewery' && data.save) {
        if (!adopt(data.save)) return false;
        if (data.postcards && typeof data.postcards === 'object') write(POSTCARDS_KEY, JSON.stringify(data.postcards));
        return true;
    }
    return adopt(data);                     // a bare save object
}

/**
 * Wipe all save data and reset
 */
export function wipeSave() {
    const current = read(SAVE_KEY);
    if (current && !newer) keepBackup('replaced', current, Date.now());     // "start over" can still be taken back from the backups
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* nothing to remove */ }
    newer = null;
    replaceState(createInitialState());
}

/**
 * Start auto-save timer
 */
export function startAutoSave() {
    if (autoSaveTimer) clearInterval(autoSaveTimer);
    autoSaveTimer = setInterval(saveGame, SAVE_INTERVAL);

    // Save on tab close / visibility change
    window.addEventListener('beforeunload', saveGame);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') saveGame();
    });
}

/* ── backups ──────────────────────────────────────────────────────────
   Kept beside the save, in tiers that answer different accidents:
     migration  the save as it was before a new release changed it
     bang       the save as it was just before the last Big Bang
     replaced   the save that an import, a restore or "start over" wrote over
     days       the save as it was at the first visit of each of the last three days played      */

function readBackups() {
    const b = parse(read(BACKUP_KEY)) || {};
    if (!Array.isArray(b.days)) b.days = [];
    return b;
}
function keepBackup(kind, raw, at, extra = {}) {
    const b = readBackups();
    b[kind] = { at, raw, ...extra };
    return write(BACKUP_KEY, JSON.stringify(b));
}
function keepDaily(raw, now) {
    const b = readBackups(), day = new Date(now).toISOString().slice(0, 10);
    if (b.days.some((d) => d.day === day)) return;
    b.days.unshift({ day, at: now, raw });
    b.days.length = Math.min(b.days.length, DAILY_BACKUPS);
    write(BACKUP_KEY, JSON.stringify(b));
}

/** Save now, then keep a copy of that save under `kind` ('bang' before a Big Bang). */
export function backupNow(kind) {
    if (!saveGame()) return false;
    return keepBackup(kind, read(SAVE_KEY), Date.now());
}

/** Every backup held, newest first: { id, kind, at, raw, stardust, cosmicMemory, bigBangs }. */
export function listBackups() {
    const b = readBackups(), out = [];
    const add = (id, kind, entry) => {
        if (!entry || !entry.raw) return;
        const s = parse(entry.raw) || {};
        out.push({ id, kind, at: entry.at || 0, raw: entry.raw, stardust: s.stardust || 0, cosmicMemory: s.cosmicMemory || 0, bigBangs: s.prestigeCount || 0 });
    };
    for (const kind of ['migration', 'bang', 'replaced']) add(kind, kind, b[kind]);
    for (const d of b.days) add('day:' + d.day, 'day', d);
    return out.sort((x, y) => y.at - x.at);
}

/** Put a backup back as the save. The save it replaces becomes the 'replaced' backup. Reload afterwards. */
export function restoreBackup(id) {
    const pick = listBackups().find((b) => b.id === id);
    if (!pick || newer) return false;
    const current = read(SAVE_KEY);
    if (!write(SAVE_KEY, pick.raw)) return false;
    if (current && id !== 'replaced') keepBackup('replaced', current, Date.now());
    frozen = true;                          // this page must not save its own state over what was just restored
    return true;
}

// --- Utilities ---

function deepMerge(target, source) {
    const result = { ...target };
    for (const key of Object.keys(source)) {
        if (
            source[key] &&
            typeof source[key] === 'object' &&
            !Array.isArray(source[key]) &&
            target[key] &&
            typeof target[key] === 'object' &&
            !Array.isArray(target[key])
        ) {
            result[key] = deepMerge(target[key], source[key]);
        } else {
            result[key] = source[key];
        }
    }
    return result;
}
