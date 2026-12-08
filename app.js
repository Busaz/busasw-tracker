import { CORE_PRESETS, DEFAULT_EXERCISES } from './data/exercises.js';

const STORAGE_KEYS = {
  SCRIPT_URL: 'busasw_script_url_v1',
  WORKOUTS: 'busasw_workouts_v1',
  PLANS: 'busasw_plans_v1',
  SOCIAL: 'busasw_social_v1',
  CHECKINS: 'busasw_checkins_v1',
  EXERCISES: 'busasw_exercises_v1',
  QUEUE: 'busasw_sync_queue_v1',
  PREFS: 'busasw_prefs_v1',
};

const DEFAULT_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbz2QbkafmPBbWkNccVam9zi5PbilV9o2U7uQdM-AUmFkhv9lNAydzxZFsElFnl5-_qQ/exec';

const DEFAULT_CHECKINS = [
  {
    _row: 2,
    week: 'Baseline',
    date: '2026-11-28',
    weight: 85,
    latPainMax: '2-3 (FL Touch)',
    bicepPainMax: '0',
    plancheStatus: 'Straddle 5s / Full neg 2-3s',
    hspuStatus: '1 HSPU libera / 5-6 muro',
    frontLeverStatus: '8s max / 1 FL pullup / OAP bil.',
    followersIG: 1985,
    followersTT: 2385,
    subsYT: '',
    notes: 'Baseline iniziale BusaSW (196cm x 85kg)',
  },
];

const DEFAULT_SOCIAL = [
  {
    _row: 2,
    week: 'Sett. 1',
    format: 'Short #1 (IG+TT+YTS)',
    pillar: 'Progresso / Clip Vecchie',
    title: '3.5 years of calisthenics at 6\'5" (196cm)',
    structure: 'Clip vecchia (0 skill/65kg) -> +60kg pullup, OAP, FL 8s, Straddle Planche',
    status: 'Da montare',
    viewsIG: '',
    viewsTT: '',
    viewsYT: '',
    notes: 'Musica incalzante; zero camera parlata',
    publishDate: '',
    watchTime: '',
    likesSaves: '',
  },
  {
    _row: 3,
    week: 'Sett. 1',
    format: 'Short #2 (IG+TT+YTS)',
    pillar: 'Road to 90° HSPU',
    title: 'Can a 196cm guy unlock 90° HSPU? (Ep. 1)',
    structure: 'HSPU libero + Bent-Arm Planche + Wall 90° eccentriche + 3 righe VO',
    status: 'Da girare',
    viewsIG: '',
    viewsTT: '',
    viewsYT: '',
    notes: 'Lancia la nuova serie lunga su cui convertire follower',
    publishDate: '',
    watchTime: '',
    likesSaves: '',
  },
  {
    _row: 4,
    week: 'Sett. 1',
    format: 'Short #3 (IG+TT+YTS)',
    pillar: 'Shock / Contrasto Altezza',
    title: '+60kg Pullup at 196cm vs normal ROM',
    structure: 'Clip trazione/skill dove si vede bene lunghezza leve rispetto alla sbarra',
    status: 'Da girare',
    viewsIG: '',
    viewsTT: '',
    viewsYT: '',
    notes: 'Usa clip archivio +60kg per proteggere il dorsale',
    publishDate: '',
    watchTime: '',
    likesSaves: '',
  },
  {
    _row: 5,
    week: 'Sett. 1-2',
    format: 'YouTube Long #1',
    pillar: 'Manifesto / Trasformazione',
    title: 'Calisthenics at 6\'5" (196cm): 65kg to 85kg in 3.5 Years',
    structure: 'Mini-doc 8-10 min clip vecchie + allenamenti attuali + voiceover',
    status: 'In pianificazione',
    viewsIG: '',
    viewsTT: '',
    viewsYT: '',
    notes: 'Video pilastro del canale da fissare in home',
    publishDate: '',
    watchTime: '',
    likesSaves: '',
  },
];

// ==================== STATE ====================
const state = {
  scriptUrl: localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) || DEFAULT_SCRIPT_URL,
  workouts: loadJSON(STORAGE_KEYS.WORKOUTS, []),
  plans: loadJSON(STORAGE_KEYS.PLANS, []),
  social: loadJSON(STORAGE_KEYS.SOCIAL, DEFAULT_SOCIAL),
  checkins: loadJSON(STORAGE_KEYS.CHECKINS, DEFAULT_CHECKINS),
  exercises: loadJSON(STORAGE_KEYS.EXERCISES, DEFAULT_EXERCISES),
  queue: loadJSON(STORAGE_KEYS.QUEUE, []),
  prefs: loadJSON(STORAGE_KEYS.PREFS, { sleep: 4, prep3s: false, restSec: 180 }),

  // Active workout UI state
  activeDate: todayISO(),
  planDate: offsetDateISO(1),
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(), // 0-11
  copySourceDate: null,
  sessionType: 'SA',
  activeExercise: CORE_PRESETS[1].name,
  activeExerciseType: 'SA',
  metricType: 'sec',
  rpe: 8,
  latPain: 0,
  bicepPain: 0,
  sleep: 4,
  socialFilter: 'ALL',
  socialChartMode: 'followers',
  exerciseTypeFilter: 'ALL',
  exerciseModalTarget: 'workout', // 'workout' | 'plan'
  newExerciseTarget: 'plan', // 'workout' | 'plan'

  // Isometric Stopwatch state
  isoRunning: false,
  isoPrepActive: false,
  isoElapsedMs: 0,
  isoStartTs: 0,
  isoRafId: null,
  isoPrepTimer: null,

  // Rest Timer state
  restTotalSec: 180,
  restRemainingSec: 0,
  restRunning: false,
  restInterval: null,
  restEndTs: 0,

  // Fullscreen Timer & WakeLock state
  fsMode: null, // null | 'iso' | 'rest'
  wakeLock: null,

  // Chart.js instances
  charts: { iso: null, weighted: null, social: null },
};

// ==================== SESSION LOCK & STRICT PR HELPERS ====================
function isSummaryRow(w) {
  return Boolean(w && (w.exercise === '__SESSION_DONE__' || w.metricType === 'summary'));
}

function getRealWorkouts() {
  return state.workouts.filter((w) => !isSummaryRow(w));
}

function getSessionSummary(dateStr) {
  return state.workouts.find((w) => w.date === dateStr && isSummaryRow(w)) || null;
}

function isWorkoutLocked(dateStr) {
  return Boolean(getSessionSummary(dateStr));
}

function isAssistedLoad(loadStr) {
  if (!loadStr) return false;
  return /elast|band|assist|loop|gomma/i.test(String(loadStr));
}

function isStrictFullPlanche(w) {
  return (
    !isSummaryRow(w) &&
    w.metricType === 'sec' &&
    !isAssistedLoad(w.load) &&
    String(w.exercise || '').trim().toLowerCase() === 'full planche'
  );
}

function isStrictFullFrontLever(w) {
  return (
    !isSummaryRow(w) &&
    w.metricType === 'sec' &&
    !isAssistedLoad(w.load) &&
    String(w.exercise || '').trim().toLowerCase() === 'full front lever'
  );
}

// ==================== HELPERS ====================
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('localStorage error:', e);
  }
}

function offsetDateISO(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayISO() {
  return offsetDateISO(0);
}

function formatSecClock(totalSec) {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatNum(n) {
  if (n === '' || n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('it-IT', { useGrouping: 'always' });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseLoadKg(loadStr) {
  if (!loadStr) return null;
  const m = String(loadStr).match(/\+?(\d+(?:[.,]\d+)?)\s*kg/i);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

let audioCtx = null;
function playBeep(freq = 880, duration = 0.12, count = 1) {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    for (let i = 0; i < count; i++) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = 0.14;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      const t = audioCtx.currentTime + i * (duration + 0.08);
      osc.start(t);
      osc.stop(t + duration);
    }
    if (navigator.vibrate) navigator.vibrate(count > 1 ? [120, 80, 120] : 50);
  } catch {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function switchTab(target) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  document.getElementById(`tab-${target}`).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (target === 'dashboard') renderDashboard();
  if (target === 'social') renderSocialTab();
  if (target === 'plan') renderPlannerTab();
  if (target === 'workouts') renderTodayPlanRunner();
}

// ==================== SYNC ENGINE (OFFLINE-FIRST) ====================
function updateSyncUI(statusText, mode = 'local') {
  const pill = document.getElementById('btnSync');
  const label = document.getElementById('syncLabel');
  pill.classList.remove('synced', 'pending', 'syncing');
  if (mode === 'synced') pill.classList.add('synced');
  else if (mode === 'pending') pill.classList.add('pending');
  else if (mode === 'syncing') pill.classList.add('syncing');
  label.textContent = statusText;
}

function refreshSyncBadge() {
  if (!state.scriptUrl) {
    updateSyncUI('Locale', 'local');
  } else if (state.queue.length > 0) {
    updateSyncUI(`${state.queue.length} in coda`, 'pending');
  } else {
    updateSyncUI('Synced', 'synced');
  }
}

async function enqueueAndSync(action, payload) {
  if (!state.scriptUrl) {
    refreshSyncBadge();
    return;
  }
  state.queue.push({ action, payload, ts: Date.now() });
  saveJSON(STORAGE_KEYS.QUEUE, state.queue);
  refreshSyncBadge();
  await flushQueue();
}

async function flushQueue() {
  if (!state.scriptUrl || state.queue.length === 0 || !navigator.onLine) {
    refreshSyncBadge();
    return;
  }
  updateSyncUI('Sync...', 'syncing');
  const remaining = [];
  for (let i = 0; i < state.queue.length; i++) {
    const item = state.queue[i];
    try {
      const res = await fetch(state.scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: item.action, payload: item.payload }),
      });
      const data = await res.json();
      if (!data.ok) {
        console.warn('Sync item error:', data.error);
        remaining.push(item);
      }
    } catch {
      remaining.push(...state.queue.slice(i));
      break;
    }
  }
  state.queue = remaining;
  saveJSON(STORAGE_KEYS.QUEUE, state.queue);
  refreshSyncBadge();
}

async function pullFromSheet(silent = false) {
  if (!state.scriptUrl) {
    if (!silent) openModal('settingsModal');
    return;
  }
  if (!navigator.onLine) {
    if (!silent) showToast('Offline: dati salvati in locale');
    return;
  }
  updateSyncUI('Sync...', 'syncing');
  try {
    await flushQueue();
    const res = await fetch(`${state.scriptUrl}?action=syncAll`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Errore sconosciuto');

    if (Array.isArray(data.workouts)) {
      const queuedIds = new Set(state.queue.filter((q) => q.action === 'addSet').map((q) => q.payload.id));
      const localOnly = state.workouts.filter((w) => queuedIds.has(w.id));
      const merged = [...data.workouts];
      for (const lw of localOnly) {
        if (!merged.some((m) => m.id === lw.id)) merged.push(lw);
      }
      state.workouts = merged;
      saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
    }
    if (Array.isArray(data.plans)) {
      const queuedPlanIds = new Set(state.queue.filter((q) => q.action === 'upsertPlanItem').map((q) => q.payload.id));
      const localPlans = state.plans.filter((p) => queuedPlanIds.has(p.id));
      const mergedPlans = [...data.plans];
      for (const lp of localPlans) {
        const idx = mergedPlans.findIndex((m) => m.id === lp.id);
        if (idx === -1) mergedPlans.push(lp);
        else mergedPlans[idx] = lp;
      }
      state.plans = mergedPlans;
      saveJSON(STORAGE_KEYS.PLANS, state.plans);
    }
    if (Array.isArray(data.social) && data.social.length > 0) {
      state.social = data.social;
      saveJSON(STORAGE_KEYS.SOCIAL, state.social);
    }
    if (Array.isArray(data.checkins) && data.checkins.length > 0) {
      state.checkins = data.checkins;
      saveJSON(STORAGE_KEYS.CHECKINS, state.checkins);
    }
    if (Array.isArray(data.exercises) && data.exercises.length > 0) {
      state.exercises = data.exercises;
      saveJSON(STORAGE_KEYS.EXERCISES, state.exercises);
    }

    renderAll();
    refreshSyncBadge();
    if (!silent) showToast('Sincronizzato con Google Sheet ✓');
  } catch (err) {
    console.error('Pull failed:', err);
    refreshSyncBadge();
    if (!silent) showToast('Errore sync: verifica URL Apps Script');
  }
}

// ==================== WELLNESS SLIDERS ====================
const SLEEP_LABELS = {
  1: '1/5 · Pessimo',
  2: '2/5 · Scarso',
  3: '3/5 · Ok',
  4: '4/5 · Bene',
  5: '5/5 · Top',
};

function rpeLabel(v) {
  if (v <= 3) return `${v}/10 · Molto facile`;
  if (v <= 5) return `${v}/10 · Leggero`;
  if (v <= 6) return `${v}/10 · Medio`;
  if (v <= 8) return `${v}/10 · Duro`;
  if (v === 9) return `9/10 · Quasi max`;
  return `10/10 · Massimale`;
}

function painMeta(v) {
  if (v === 0) return { text: '0/10 · Nessun dolore', cls: 'green' };
  if (v === 1) return { text: '1/10 · Lieve fastidio', cls: 'green' };
  if (v <= 3) return { text: `${v}/10 · Attenzione`, cls: 'amber' };
  return { text: `${v}/10 · Fitta / Stop`, cls: 'red' };
}

function updateWellnessBadges() {
  const rpeEl = document.getElementById('rpeBadge');
  rpeEl.textContent = rpeLabel(state.rpe);
  rpeEl.className = `val-badge mono ${state.rpe >= 9 ? 'red' : state.rpe >= 7 ? 'amber' : ''}`;

  const latM = painMeta(state.latPain);
  const latEl = document.getElementById('latBadge');
  latEl.textContent = latM.text;
  latEl.className = `val-badge mono ${latM.cls}`;
  document.getElementById('latWarning').classList.toggle('hidden', state.latPain < 2);

  const bicM = painMeta(state.bicepPain);
  const bicEl = document.getElementById('bicepBadge');
  bicEl.textContent = state.bicepPain === 0 ? '0/10 · OK' : bicM.text;
  bicEl.className = `val-badge mono ${bicM.cls}`;

  const slEl = document.getElementById('sleepBadge');
  slEl.textContent = SLEEP_LABELS[state.sleep] || `${state.sleep}/5`;
  slEl.className = `val-badge mono ${state.sleep >= 4 ? 'green' : state.sleep === 3 ? '' : state.sleep === 2 ? 'amber' : 'red'}`;
}

// ==================== WORKOUT LOGIC ====================
function inferExerciseMeta(name) {
  const preset = CORE_PRESETS.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (preset) return { type: preset.type, metric: preset.metric, rest: preset.defaultRest };

  const dbEx = state.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  const lower = name.toLowerCase();
  const isIso =
    (dbEx && dbEx.type === 'SA' && !lower.includes('press') && !lower.includes('raise') && !lower.includes('pull')) ||
    lower.includes('planche') ||
    lower.includes('front lever') ||
    lower.includes('back lever') ||
    lower.includes('handstand') ||
    lower.includes('maltese') ||
    lower.includes('victorian') ||
    lower.includes('flag') ||
    lower.includes('iron cross') ||
    lower.includes('l-sit') ||
    lower.includes('v-sit') ||
    lower.includes('hold');

  return {
    type: dbEx ? dbEx.type || 'SA' : 'SA',
    metric: isIso ? 'sec' : 'reps',
    rest: 180,
  };
}

function selectExercise(name, overrides = null) {
  state.activeExercise = name;
  const meta = inferExerciseMeta(name);
  state.activeExerciseType = meta.type;
  setMetricType((overrides && overrides.metricType) || meta.metric);

  const restVal = (overrides && overrides.restSec) || meta.rest;
  const restSel = document.getElementById('restPresetSelect');
  if ([90, 120, 180, 210, 240, 300].includes(Number(restVal))) {
    restSel.value = String(restVal);
  }

  if (overrides && overrides.load !== undefined) {
    document.getElementById('loadInput').value = overrides.load;
  } else {
    const prev = [...state.workouts].reverse().find((w) => w.exercise === name && w.load);
    if (prev) document.getElementById('loadInput').value = prev.load;
  }

  if (overrides && overrides.notes) {
    document.getElementById('setNotesInput').placeholder = `Focus: ${overrides.notes}`;
  } else {
    document.getElementById('setNotesInput').placeholder = 'Note rapide / sensazioni / clip ok...';
  }

  renderPresetStrip();
  renderActiveExerciseHeader();
  renderTodayPlanRunner();
}

function getNextSetNumber(exercise, date) {
  return getRealWorkouts().filter((w) => w.date === date && w.exercise === exercise).length + 1;
}

function setMetricType(metric) {
  state.metricType = metric;
  document.querySelectorAll('#metricTypeGroup .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.metric === metric);
  });
  document.getElementById('isoPanel').classList.toggle('hidden', metric !== 'sec');
  document.getElementById('repsPanel').classList.toggle('hidden', metric !== 'reps');
}

function renderActiveExerciseHeader() {
  document.getElementById('activeExerciseName').textContent = state.activeExercise;
  const typeEl = document.getElementById('activeExerciseType');
  typeEl.textContent = state.activeExerciseType || 'SA';
  typeEl.className = state.activeExerciseType === 'BA' ? 'badge-ba' : 'badge-sa';
  const nextSet = getNextSetNumber(state.activeExercise, state.activeDate);
  document.getElementById('activeSetBadge').textContent = `SERIE #${nextSet}`;
}

function renderPresetStrip() {
  const wrap = document.getElementById('presetStrip');
  wrap.innerHTML = CORE_PRESETS.map((p) => {
    const active = p.name === state.activeExercise ? 'active' : '';
    return `<button type="button" class="preset-chip ${active}" data-preset="${escapeHtml(p.name)}">
      <span>${escapeHtml(p.short)}</span>
      <span class="tag-mini">${p.type}</span>
    </button>`;
  }).join('');
  document.getElementById('dbCount').textContent = String(state.exercises.length);
}

// ==================== ISOMETRIC STOPWATCH + MANUAL INPUT + FULLSCREEN ====================
async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !state.wakeLock) {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
      });
    }
  } catch {}
}

function releaseWakeLock() {
  try {
    if (state.wakeLock) {
      state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch {}
}

function openFullscreenTimer(mode) {
  state.fsMode = mode;
  const el = document.getElementById('fullscreenTimer');
  el.classList.remove('hidden');
  document.getElementById('fsIsoControls').classList.toggle('hidden', mode !== 'iso');
  document.getElementById('fsRestControls').classList.toggle('hidden', mode !== 'rest');
  document.getElementById('fsProgressWrap').classList.toggle('hidden', mode !== 'rest');

  if (mode === 'iso') {
    document.getElementById('fsModeTag').textContent = 'TENUTA ISOMETRICA';
    document.getElementById('fsTitle').textContent = state.activeExercise;
    syncFullscreenIsoUI();
  } else {
    document.getElementById('fsModeTag').textContent = 'RECUPERO';
    document.getElementById('fsTitle').textContent = state.activeExercise;
    updateRestUI();
  }
  acquireWakeLock();
}

function closeFullscreenTimer() {
  state.fsMode = null;
  document.getElementById('fullscreenTimer').classList.add('hidden');
  releaseWakeLock();
}

function syncFullscreenIsoUI() {
  if (state.fsMode !== 'iso') return;
  const sec = (state.isoElapsedMs / 1000).toFixed(1);
  document.getElementById('fsTimeDisplay').textContent = `${sec}s`;
  document.getElementById('fullscreenTimer').classList.toggle('running', state.isoRunning);
  document.getElementById('btnFsIsoStartStop').textContent = state.isoRunning
    ? '■ STOP'
    : state.isoPrepActive
      ? '✕ ANNULLA'
      : state.isoElapsedMs > 0
        ? '▶ RIPRENDI'
        : '▶ START';
}

function renderStopwatch() {
  const sec = (state.isoElapsedMs / 1000).toFixed(1);
  const input = document.getElementById('isoManualInput');
  if (document.activeElement !== input || state.isoRunning) {
    input.value = sec;
  }
  syncFullscreenIsoUI();
}

function tickStopwatch() {
  if (!state.isoRunning) return;
  state.isoElapsedMs = performance.now() - state.isoStartTs;
  renderStopwatch();
  state.isoRafId = requestAnimationFrame(tickStopwatch);
}

function startStopwatchNow() {
  state.isoRunning = true;
  state.isoStartTs = performance.now() - state.isoElapsedMs;
  document.getElementById('stopwatchBox').classList.add('running');
  document.getElementById('btnIsoStartStop').textContent = '■ STOP';
  syncFullscreenIsoUI();
  playBeep(1040, 0.1, 1);
  state.isoRafId = requestAnimationFrame(tickStopwatch);
}

function stopStopwatch() {
  clearInterval(state.isoPrepTimer);
  state.isoPrepActive = false;
  document.getElementById('prepOverlay').classList.add('hidden');
  document.getElementById('fsPrepHint').classList.add('hidden');
  state.isoRunning = false;
  cancelAnimationFrame(state.isoRafId);
  document.getElementById('stopwatchBox').classList.remove('running');
  document.getElementById('btnIsoStartStop').textContent =
    state.isoElapsedMs > 0 ? '▶ RIPRENDI' : '▶ START TENUTA';
  syncFullscreenIsoUI();
}

function resetStopwatch() {
  stopStopwatch();
  state.isoElapsedMs = 0;
  document.getElementById('btnIsoStartStop').textContent = '▶ START TENUTA';
  document.getElementById('isoManualInput').value = '0.0';
  syncFullscreenIsoUI();
}

function toggleStopwatch() {
  if (state.isoRunning || state.isoPrepActive) {
    stopStopwatch();
    return;
  }
  const usePrep = document.getElementById('chkPrep3s').checked;
  if (usePrep && state.isoElapsedMs === 0) {
    state.isoPrepActive = true;
    let count = 3;
    const overlay = document.getElementById('prepOverlay');
    const countEl = document.getElementById('prepCount');
    const fsPrep = document.getElementById('fsPrepHint');
    const fsPrepCount = document.getElementById('fsPrepCount');
    overlay.classList.remove('hidden');
    countEl.textContent = String(count);
    if (state.fsMode === 'iso') {
      fsPrep.classList.remove('hidden');
      fsPrepCount.textContent = String(count);
    }
    document.getElementById('btnIsoStartStop').textContent = '✕ ANNULLA';
    syncFullscreenIsoUI();
    playBeep(660, 0.08, 1);
    state.isoPrepTimer = setInterval(() => {
      count--;
      if (count > 0) {
        countEl.textContent = String(count);
        fsPrepCount.textContent = String(count);
        playBeep(660, 0.08, 1);
      } else {
        clearInterval(state.isoPrepTimer);
        state.isoPrepActive = false;
        overlay.classList.add('hidden');
        fsPrep.classList.add('hidden');
        startStopwatchNow();
      }
    }, 1000);
  } else {
    startStopwatchNow();
  }
}

// ==================== REST TIMER ====================
function startRestTimer(seconds) {
  stopRestTimer(false);
  state.restTotalSec = seconds;
  state.restRemainingSec = seconds;
  state.restRunning = true;
  state.restEndTs = Date.now() + seconds * 1000;
  document.getElementById('restBanner').classList.remove('hidden');
  document.getElementById('btnRestToggle').textContent = 'Pausa';
  updateRestUI();

  state.restInterval = setInterval(() => {
    if (!state.restRunning) return;
    const rem = Math.max(0, (state.restEndTs - Date.now()) / 1000);
    state.restRemainingSec = rem;
    updateRestUI();
    if (rem <= 0) {
      stopRestTimer(true);
      playBeep(980, 0.14, 3);
      showToast('Recupero terminato — pronto per la prossima serie!');
    }
  }, 200);
}

function updateRestUI() {
  const clock = formatSecClock(state.restRemainingSec);
  const pct = state.restTotalSec > 0 ? Math.min(100, (state.restRemainingSec / state.restTotalSec) * 100) : 0;
  document.getElementById('restDisplay').textContent = clock;
  document.getElementById('restProgressBar').style.width = `${pct}%`;
  if (state.fsMode === 'rest') {
    document.getElementById('fsTimeDisplay').textContent = clock;
    document.getElementById('fsProgressFill').style.width = `${pct}%`;
    document.getElementById('btnFsRestToggle').textContent = state.restRunning ? 'Pausa' : 'Riprendi';
    document.getElementById('fullscreenTimer').classList.toggle('running', state.restRunning);
  }
}

function toggleRestPause() {
  if (!state.restInterval) return;
  if (state.restRunning) {
    state.restRunning = false;
    document.getElementById('btnRestToggle').textContent = 'Riprendi';
  } else {
    state.restRunning = true;
    state.restEndTs = Date.now() + state.restRemainingSec * 1000;
    document.getElementById('btnRestToggle').textContent = 'Pausa';
  }
  updateRestUI();
}

function stopRestTimer(hide = true) {
  clearInterval(state.restInterval);
  state.restInterval = null;
  state.restRunning = false;
  if (hide) document.getElementById('restBanner').classList.add('hidden');
  if (state.fsMode === 'rest' && hide) closeFullscreenTimer();
}

// ==================== SAVE, DELETE & LOCK SESSION ====================
function saveCurrentSet() {
  if (isWorkoutLocked(state.activeDate)) {
    showToast('Allenamento già confermato e bloccato');
    return;
  }
  let val = 0;
  if (state.metricType === 'sec') {
    if (state.isoRunning) stopStopwatch();
    const rawStr = String(document.getElementById('isoManualInput').value || '').replace(',', '.');
    const parsed = parseFloat(rawStr);
    val = !Number.isNaN(parsed) && parsed > 0 ? Math.round(parsed * 10) / 10 : Math.round((state.isoElapsedMs / 1000) * 10) / 10;
    if (val <= 0) {
      showToast('Inserisci i secondi o avvia il cronometro prima di salvare');
      return;
    }
  } else {
    val = Number(document.getElementById('repsInput').value) || 0;
    if (val <= 0) {
      showToast('Inserisci almeno 1 ripetizione');
      return;
    }
  }

  const restSec = Number(document.getElementById('restPresetSelect').value) || 180;
  const setEntry = {
    id: `set_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    date: state.activeDate,
    sessionType: state.sessionType,
    exercise: state.activeExercise,
    setNumber: getNextSetNumber(state.activeExercise, state.activeDate),
    metricType: state.metricType,
    value: val,
    load: document.getElementById('loadInput').value.trim(),
    restSec,
    rpe: state.rpe,
    latPain: state.latPain,
    bicepPain: state.bicepPain,
    sleep: state.sleep,
    notes: document.getElementById('setNotesInput').value.trim(),
  };

  state.workouts.push(setEntry);
  saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
  enqueueAndSync('addSet', setEntry);

  if (state.metricType === 'sec') resetStopwatch();
  document.getElementById('setNotesInput').value = '';

  renderActiveExerciseHeader();
  renderTodayPlanRunner();
  renderTodayLog();
  renderRecentHistory();
  startRestTimer(restSec);
  showToast(`Serie #${setEntry.setNumber} salvata (${val}${state.metricType === 'sec' ? 's' : ' reps'}) · Rec ${formatSecClock(restSec)}`);
}

function deleteSet(id) {
  if (isWorkoutLocked(state.activeDate)) {
    showToast('Allenamento confermato: non più modificabile');
    return;
  }
  state.workouts = state.workouts.filter((w) => w.id !== id);
  saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
  enqueueAndSync('deleteSet', { id });
  renderActiveExerciseHeader();
  renderTodayPlanRunner();
  renderTodayLog();
  renderRecentHistory();
  showToast('Serie eliminata');
}

function renderLockState() {
  const summary = getSessionSummary(state.activeDate);
  const locked = Boolean(summary);
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);

  document.getElementById('lockedSessionCard').classList.toggle('hidden', !locked);
  document.getElementById('workoutInputArea').classList.toggle('hidden', locked);
  document.getElementById('finishWorkoutCard').classList.toggle('hidden', locked || todaySets.length === 0);

  if (locked) {
    document.getElementById('lockedDateBadge').textContent = state.activeDate;
    const notesBox = document.getElementById('lockedNotesBox');
    if (summary.notes) {
      notesBox.textContent = `📝 Note generali: ${summary.notes}`;
      notesBox.classList.remove('hidden');
    } else {
      notesBox.classList.add('hidden');
    }
    document.getElementById('todayPlanCard').classList.add('hidden');
  }
}

function openConfirmFinishModal() {
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);
  if (todaySets.length === 0) {
    showToast('Registra almeno 1 serie prima di confermare');
    return;
  }
  const exCount = new Set(todaySets.map((s) => s.exercise)).size;
  const generalNotes = document.getElementById('sessionGeneralNotes').value.trim();
  document.getElementById('confirmFinishSummary').innerHTML = `
    <div><strong>Data:</strong> <span class="mono">${escapeHtml(state.activeDate)}</span> (${escapeHtml(state.sessionType)})</div>
    <div><strong>Volume:</strong> ${todaySets.length} serie su ${exCount} esercizi</div>
    <div><strong>Note generali:</strong> ${generalNotes ? escapeHtml(generalNotes) : '<span class="muted-text">Nessuna nota inserita</span>'}</div>
  `;
  openModal('confirmFinishModal');
}

function confirmAndLockWorkout() {
  if (isWorkoutLocked(state.activeDate)) {
    closeModal('confirmFinishModal');
    return;
  }
  const generalNotes = document.getElementById('sessionGeneralNotes').value.trim();
  const summaryEntry = {
    id: `summary_${state.activeDate}`,
    timestamp: new Date().toISOString(),
    date: state.activeDate,
    sessionType: state.sessionType,
    exercise: '__SESSION_DONE__',
    setNumber: 0,
    metricType: 'summary',
    value: 0,
    load: 'LOCKED',
    restSec: 0,
    rpe: '',
    latPain: '',
    bicepPain: '',
    sleep: state.sleep,
    notes: generalNotes,
  };
  state.workouts.push(summaryEntry);
  saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
  enqueueAndSync('addSet', summaryEntry);

  document.getElementById('sessionGeneralNotes').value = '';
  closeModal('confirmFinishModal');
  renderTodayLog();
  renderRecentHistory();
  renderCalendar();
  showToast(`Allenamento del ${state.activeDate} confermato e bloccato ✓`);
}

function renderTodayLog() {
  const listEl = document.getElementById('todayLogList');
  const locked = isWorkoutLocked(state.activeDate);
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);
  document.getElementById('todaySetsCount').textContent = String(todaySets.length);
  renderLockState();

  if (todaySets.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessuna serie registrata per il ${state.activeDate}.<br/>Scegli una skill sopra e premi Start o +1 Serie.</div>`;
    return;
  }

  const groups = new Map();
  for (const s of todaySets) {
    if (!groups.has(s.exercise)) groups.set(s.exercise, []);
    groups.get(s.exercise).push(s);
  }

  let html = '';
  for (const [exName, sets] of groups.entries()) {
    html += `<div class="log-group">
      <div class="log-group-head">
        <span class="log-group-title">${escapeHtml(exName)}</span>
        <span class="badge-set mono">${sets.length} serie</span>
      </div>`;
    for (const s of sets) {
      const valStr = s.metricType === 'sec' ? `${s.value}s` : `${s.value} reps`;
      const parts = [];
      if (s.load) parts.push(s.load);
      if (s.rpe !== '') parts.push(`RPE ${s.rpe}`);
      if (s.latPain > 0) parts.push(`Dorsale ${s.latPain}/10`);
      if (s.bicepPain > 0) parts.push(`Bicipite ${s.bicepPain}/10`);
      if (s.notes) parts.push(`"${s.notes}"`);
      html += `<div class="log-row">
        <div class="log-main">
          <span class="log-primary mono">Set ${s.setNumber}: ${escapeHtml(valStr)}</span>
          <span class="log-sub">${escapeHtml(parts.join(' · ') || 'Pulita')}</span>
        </div>
        ${locked ? '' : `<button type="button" class="log-del" data-del-set="${escapeHtml(s.id)}" title="Elimina serie">✕</button>`}
      </div>`;
    }
    html += `</div>`;
  }
  listEl.innerHTML = html;
}

function renderRecentHistory() {
  const el = document.getElementById('recentHistoryList');
  const byDate = new Map();
  for (const w of getRealWorkouts()) {
    if (w.date === state.activeDate) continue;
    if (!byDate.has(w.date)) byDate.set(w.date, []);
    byDate.get(w.date).push(w);
  }
  const dates = [...byDate.keys()].sort().reverse().slice(0, 5);
  if (dates.length === 0) {
    el.innerHTML = `<div class="muted-text">Nessuna sessione precedente salvata.</div>`;
    return;
  }
  el.innerHTML = dates
    .map((d) => {
      const rows = byDate.get(d);
      const summary = getSessionSummary(d);
      const exList = [...new Set(rows.map((r) => r.exercise))].join(', ');
      return `<div class="history-card">
        <strong class="mono">${escapeHtml(d)}</strong> · <span class="accent">${escapeHtml(rows[0].sessionType || 'SA')}</span> · ${rows.length} serie ${summary ? '· <span style="color:var(--green);">✓ Confermato</span>' : ''}<br/>
        <span class="muted-text">${escapeHtml(exList)}</span>
        ${summary && summary.notes ? `<div class="muted-text" style="margin-top:3px;">📝 ${escapeHtml(summary.notes)}</div>` : ''}
      </div>`;
    })
    .join('');
}

function repeatLastWorkout() {
  const real = getRealWorkouts();
  const prevDates = [...new Set(real.filter((w) => w.date !== state.activeDate).map((w) => w.date))].sort().reverse();
  if (prevDates.length === 0) {
    showToast('Nessun allenamento precedente da ripetere');
    return;
  }
  const lastDate = prevDates[0];
  const lastSets = real.filter((w) => w.date === lastDate);
  const uniqueEx = [...new Set(lastSets.map((s) => s.exercise))];

  const banner = document.getElementById('repeatBanner');
  banner.classList.remove('hidden');
  banner.innerHTML =
    `<span class="field-label" style="align-self:center;margin-right:4px;">ULTIMA (${lastDate.slice(5)}):</span>` +
    uniqueEx
      .map(
        (ex) =>
          `<button type="button" class="pill" data-repeat-ex="${escapeHtml(ex)}">${escapeHtml(ex)}</button>`
      )
      .join('');

  if (lastSets[0].sessionType) {
    state.sessionType = lastSets[0].sessionType;
    document.querySelectorAll('#sessionTypeGroup .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.session === state.sessionType);
    });
  }
  selectExercise(uniqueEx[0]);
  showToast(`Caricati ${uniqueEx.length} esercizi del ${lastDate}`);
}

// ==================== PLANNER, CALENDAR, STREAK & TODAY RUNNER ====================
const IT_MONTHS = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
];
const IT_DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];

function formatDateIt(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${IT_DAYS[dt.getDay()]} ${d} ${IT_MONTHS[m - 1]}`;
}

function isRestDay(dateStr) {
  return state.plans.some((p) => p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__'));
}

function getPlanForDate(dateStr) {
  return state.plans
    .filter((p) => p.date === dateStr && p.sessionType !== 'REST' && p.exercise !== '__REST__')
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

function getDayState(dateStr) {
  const hasLogged = state.workouts.some((w) => w.date === dateStr);
  if (hasLogged) return 'done';
  if (isRestDay(dateStr)) return 'rest';
  if (getPlanForDate(dateStr).length > 0) return 'plan';
  return 'empty';
}

function computeStreakStats() {
  const today = todayISO();
  const validSet = new Set();
  for (const w of state.workouts) {
    if (w.date && w.date <= today) validSet.add(w.date);
  }
  for (const p of state.plans) {
    if (p.date && p.date <= today && (p.sessionType === 'REST' || p.exercise === '__REST__')) {
      validSet.add(p.date);
    }
  }

  // Current streak: start from today if valid, else yesterday
  let current = 0;
  let cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  const toISO = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (!validSet.has(toISO(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (validSet.has(toISO(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Best streak
  const sorted = [...validSet].sort();
  let best = 0;
  let run = 0;
  let prevTime = null;
  for (const iso of sorted) {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(y, m - 1, d, 12, 0, 0).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevTime = t;
  }

  // Month stats for currently visible calendar month
  const prefix = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-`;
  const monthWorkoutDays = new Set(state.workouts.filter((w) => w.date && w.date.startsWith(prefix)).map((w) => w.date));
  const monthRestDays = new Set(
    state.plans
      .filter((p) => p.date && p.date.startsWith(prefix) && (p.sessionType === 'REST' || p.exercise === '__REST__'))
      .map((p) => p.date)
  );

  return { current, best, monthWorkouts: monthWorkoutDays.size, monthRest: monthRestDays.size };
}

function renderTodayPlanRunner() {
  const card = document.getElementById('todayPlanCard');
  const listEl = document.getElementById('todayPlanList');
  if (isWorkoutLocked(state.activeDate)) {
    card.classList.add('hidden');
    return;
  }
  const items = getPlanForDate(state.activeDate);

  if (isRestDay(state.activeDate) && items.length === 0) {
    card.classList.remove('hidden');
    document.getElementById('todayPlanTitle').textContent = '🌙 Rest Day programmato — Recupero & SNC';
    listEl.innerHTML = '';
    return;
  }

  if (items.length === 0) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden');
  const sessionTitle = items[0].sessionName || `Sessione ${items[0].sessionType || 'SA'}`;
  document.getElementById('todayPlanTitle').textContent = `${sessionTitle} (${items[0].sessionType || 'SA'})`;

  listEl.innerHTML = items
    .map((it) => {
      const doneCount = state.workouts.filter(
        (w) => w.date === state.activeDate && w.exercise.toLowerCase() === it.exercise.toLowerCase()
      ).length;
      const target = Number(it.targetSets) || 4;
      const isDone = doneCount >= target;
      const isActive = it.exercise.toLowerCase() === state.activeExercise.toLowerCase();
      const targetStr = [
        it.targetValue ? `${it.targetValue}${it.metricType === 'sec' ? 's' : ' reps'}` : '',
        it.load,
        it.restSec ? `Rec ${formatSecClock(it.restSec)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return `<button type="button" class="plan-runner-item ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}" data-run-plan-id="${escapeHtml(it.id)}">
        <div class="plan-item-main">
          <span class="plan-item-title">${escapeHtml(it.exercise)}</span>
          <span class="plan-item-sub">${escapeHtml(targetStr || it.notes || 'Tocca per caricare')}</span>
        </div>
        <span class="plan-progress-pill mono ${isDone ? 'done' : ''}">${doneCount}/${target}${isDone ? ' ✓' : ''}</span>
      </button>`;
    })
    .join('');
}

function renderCalendar() {
  const stats = computeStreakStats();
  document.getElementById('streakCount').textContent = String(stats.current);
  document.getElementById('monthWorkoutsCount').textContent = String(stats.monthWorkouts);
  document.getElementById('monthRestCount').textContent = String(stats.monthRest);
  document.getElementById('bestStreakCount').textContent = `${stats.best}g`;

  document.getElementById('calMonthTitle').textContent = `${IT_MONTHS[state.calMonth]} ${state.calYear}`;

  const copyBanner = document.getElementById('copyModeBanner');
  if (state.copySourceDate) {
    copyBanner.classList.remove('hidden');
    document.getElementById('copySourceLabel').textContent = state.copySourceDate.slice(5);
  } else {
    copyBanner.classList.add('hidden');
  }

  const firstDay = new Date(state.calYear, state.calMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();
  const today = todayISO();

  let html = '';
  for (let i = 0; i < startOffset; i++) {
    html += `<div class="cal-cell empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const st = getDayState(iso);
    const isToday = iso === today ? 'today' : '';
    let tag = '';
    if (st === 'done') tag = '✓';
    else if (st === 'rest') tag = '🌙';
    else if (st === 'plan') {
      const p = getPlanForDate(iso)[0];
      tag = (p && p.sessionType) || '•';
    }
    html += `<button type="button" class="cal-cell state-${st} ${isToday}" data-cal-date="${iso}">
      <span class="cal-day-num mono">${day}</span>
      <span class="cal-day-tag">${escapeHtml(tag)}</span>
    </button>`;
  }

  document.getElementById('calGrid').innerHTML = html;
}

function renderDayDetailModal() {
  const dateStr = state.planDate;
  const st = getDayState(dateStr);
  const rest = isRestDay(dateStr);
  const items = getPlanForDate(dateStr);
  const logged = getRealWorkouts().filter((w) => w.date === dateStr);

  document.getElementById('dayModalTitle').textContent = formatDateIt(dateStr);
  const badge = document.getElementById('dayModalStatusBadge');
  if (st === 'done') {
    badge.textContent = 'COMPLETATO';
    badge.className = 'status-badge status-pub';
  } else if (st === 'rest') {
    badge.textContent = 'REST DAY';
    badge.className = 'status-badge status-plan';
  } else if (st === 'plan') {
    badge.textContent = 'PIANIFICATO';
    badge.className = 'status-badge status-wip';
  } else {
    badge.textContent = 'LIBERO';
    badge.className = 'status-badge status-plan';
  }

  document.getElementById('dayRestNotice').classList.toggle('hidden', !rest);
  document.getElementById('dayPlanControls').classList.toggle('hidden', rest);

  if (!rest) {
    document.getElementById('planDayCount').textContent = String(items.length);
    if (items.length > 0) {
      document.getElementById('planSessionType').value = items[0].sessionType || 'SA';
      document.getElementById('planSessionName').value = items[0].sessionName || '';
    } else {
      document.getElementById('planSessionName').value = '';
    }

    const listEl = document.getElementById('planDayList');
    if (items.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Nessun esercizio in programma.<br/>Premi <strong>+ Esercizio</strong> o segna <strong>🌙 Rest Day</strong>.</div>`;
    } else {
      listEl.innerHTML = items
        .map((it, idx) => {
          const meta = [
            `${it.targetSets} × ${it.targetValue || '—'}${it.metricType === 'sec' ? 's' : ' reps'}`,
            it.load,
            `Rec ${formatSecClock(it.restSec || 180)}`,
          ]
            .filter(Boolean)
            .join(' · ');
          return `<div class="plan-item-card">
            <div class="plan-item-main">
              <span class="plan-item-title"><span class="accent mono">${idx + 1}.</span> ${escapeHtml(it.exercise)}</span>
              <span class="plan-item-sub mono">${escapeHtml(meta)}</span>
              ${it.notes ? `<span class="plan-item-sub">"${escapeHtml(it.notes)}"</span>` : ''}
            </div>
            <div class="plan-item-actions">
              <button type="button" class="plan-act-btn" data-plan-move="-1" data-plan-id="${escapeHtml(it.id)}" title="Su">↑</button>
              <button type="button" class="plan-act-btn" data-plan-move="1" data-plan-id="${escapeHtml(it.id)}" title="Giù">↓</button>
              <button type="button" class="plan-act-btn" data-plan-edit="${escapeHtml(it.id)}" title="Modifica">✎</button>
              <button type="button" class="plan-act-btn" data-plan-del="${escapeHtml(it.id)}" title="Elimina">✕</button>
            </div>
          </div>`;
        })
        .join('');
    }
  }

  // Logged sets summary if present
  const summary = getSessionSummary(dateStr);
  const logBlock = document.getElementById('dayLoggedBlock');
  if (logged.length > 0 || summary) {
    logBlock.classList.remove('hidden');
    const byEx = new Map();
    for (const s of logged) {
      if (!byEx.has(s.exercise)) byEx.set(s.exercise, []);
      byEx.get(s.exercise).push(s);
    }
    let html = summary && summary.notes ? `<div class="history-card"><strong>📝 Note sessione:</strong> ${escapeHtml(summary.notes)}</div>` : '';
    for (const [ex, sets] of byEx.entries()) {
      const vals = sets.map((s) => `${s.value}${s.metricType === 'sec' ? 's' : 'r'}`).join(', ');
      html += `<div class="history-card"><strong>${escapeHtml(ex)}</strong> (${sets.length} serie) · <span class="mono">${escapeHtml(vals)}</span></div>`;
    }
    document.getElementById('dayLoggedList').innerHTML = html;
  } else {
    logBlock.classList.add('hidden');
  }
}

function openDayDetailModal(dateStr) {
  state.planDate = dateStr;
  renderDayDetailModal();
  openModal('dayDetailModal');
}

function setRestDay(dateStr, enable) {
  const restId = `rest_${dateStr}`;
  if (enable) {
    // Rimuovi eventuali esercizi pianificati quel giorno e imposta REST
    const existingItems = getPlanForDate(dateStr);
    existingItems.forEach((it) => enqueueAndSync('deletePlanItem', { id: it.id }));
    state.plans = state.plans.filter((p) => p.date !== dateStr);

    const restEntry = {
      id: restId,
      date: dateStr,
      sessionName: 'Rest Day',
      sessionType: 'REST',
      order: 1,
      exercise: '__REST__',
      targetSets: 0,
      metricType: 'sec',
      targetValue: '',
      load: '',
      restSec: 0,
      notes: 'Giorno di riposo',
      completed: true,
    };
    state.plans.push(restEntry);
    saveJSON(STORAGE_KEYS.PLANS, state.plans);
    enqueueAndSync('upsertPlanItem', restEntry);
    showToast(`🌙 ${dateStr} segnato come Rest Day`);
  } else {
    const restItems = state.plans.filter((p) => p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__'));
    restItems.forEach((it) => enqueueAndSync('deletePlanItem', { id: it.id }));
    state.plans = state.plans.filter((p) => !(p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__')));
    saveJSON(STORAGE_KEYS.PLANS, state.plans);
    showToast('Rest Day rimosso');
  }
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
}

function pasteCopiedSessionTo(destDate) {
  const srcDate = state.copySourceDate;
  if (!srcDate || srcDate === destDate) {
    showToast('Scegli una data diversa da quella di partenza');
    return;
  }
  if (isRestDay(srcDate)) {
    setRestDay(destDate, true);
    return;
  }
  const srcItems = getPlanForDate(srcDate);
  if (srcItems.length === 0) {
    showToast('Nessun esercizio da copiare');
    return;
  }
  // Rimuovi eventuale Rest Day sulla destinazione
  if (isRestDay(destDate)) {
    const restItems = state.plans.filter((p) => p.date === destDate && (p.sessionType === 'REST' || p.exercise === '__REST__'));
    restItems.forEach((it) => enqueueAndSync('deletePlanItem', { id: it.id }));
    state.plans = state.plans.filter((p) => !(p.date === destDate && (p.sessionType === 'REST' || p.exercise === '__REST__')));
  }
  const existingCount = getPlanForDate(destDate).length;
  srcItems.forEach((it, idx) => {
    const copy = {
      ...it,
      id: `plan_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      date: destDate,
      order: existingCount + idx + 1,
      completed: false,
    };
    state.plans.push(copy);
    enqueueAndSync('upsertPlanItem', copy);
  });
  saveJSON(STORAGE_KEYS.PLANS, state.plans);
  renderPlannerTab();
  renderTodayPlanRunner();
  showToast(`Sessione copiata sul ${destDate} ✓`);
}

function renderPlannerTab() {
  renderCalendar();

  // Upcoming planned sessions (excluding REST)
  const upEl = document.getElementById('upcomingPlansList');
  const byDate = new Map();
  for (const p of state.plans) {
    if (p.sessionType === 'REST' || p.exercise === '__REST__') continue;
    if (!byDate.has(p.date)) byDate.set(p.date, []);
    byDate.get(p.date).push(p);
  }
  const dates = [...byDate.keys()].sort().reverse().slice(0, 12);
  if (dates.length === 0) {
    upEl.innerHTML = `<div class="empty-state">Tocca qualsiasi giorno sul calendario sopra per programmare un allenamento o un Rest Day.</div>`;
    return;
  }
  upEl.innerHTML = dates
    .map((d) => {
      const rows = byDate.get(d).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      const title = rows[0].sessionName || `Sessione ${rows[0].sessionType || 'SA'}`;
      const exNames = rows.map((r) => `${r.exercise} (${r.targetSets}×${r.targetValue || '?'}${r.metricType === 'sec' ? 's' : ''})`).join(' · ');
      return `<div class="social-card" data-open-plan-date="${escapeHtml(d)}">
        <div class="social-card-top">
          <span class="badge-sa mono">${escapeHtml(d)} · ${escapeHtml(rows[0].sessionType || 'SA')}</span>
          <span class="badge-set mono">${rows.length} esercizi</span>
        </div>
        <div class="social-title">${escapeHtml(title)}</div>
        <div class="social-metrics">${escapeHtml(exNames)}</div>
      </div>`;
    })
    .join('');
}

function renderPlanExSuggestions() {
  const input = document.getElementById('planExName');
  const box = document.getElementById('planExSuggestions');
  const raw = input.value.trim();
  const q = raw.toLowerCase();

  if (!q) {
    box.classList.add('hidden');
    return;
  }

  const matches = state.exercises
    .filter((ex) => ex.name.toLowerCase().includes(q) || (ex.category || '').toLowerCase().includes(q))
    .slice(0, 12);

  const exactMatch = state.exercises.some((ex) => ex.name.toLowerCase() === q);

  let html = matches
    .map(
      (ex) => `<button type="button" class="ac-item" data-ac-pick="${escapeHtml(ex.name)}">
        <div>
          <div class="ex-item-name">${escapeHtml(ex.name)}</div>
          <div class="ex-item-meta">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)}</div>
        </div>
        <span class="${ex.type === 'BA' ? 'badge-ba' : 'badge-sa'}">${escapeHtml(ex.type || 'SA')}</span>
      </button>`
    )
    .join('');

  if (matches.length === 0) {
    html = `<div class="muted-text" style="padding:6px 8px;">Nessun esercizio trovato per "${escapeHtml(raw)}".</div>
      <button type="button" class="ac-create" data-ac-create="${escapeHtml(raw)}">+ Aggiungi "${escapeHtml(raw)}" al Database (SA/BA, Categoria...)</button>`;
  } else if (!exactMatch) {
    html += `<button type="button" class="ac-create" data-ac-create="${escapeHtml(raw)}">+ Crea nuovo esercizio "${escapeHtml(raw)}" nel DB</button>`;
  }

  box.innerHTML = html;
  box.classList.remove('hidden');
}

function openNewExerciseModal(prefillName = '', target = 'plan') {
  state.newExerciseTarget = target;
  document.getElementById('newExerciseForm').reset();
  document.getElementById('newExName').value = prefillName.trim();
  openModal('newExerciseModal');
}

function openPlanItemEditor(itemId = null) {
  const form = document.getElementById('planItemForm');
  form.reset();
  document.getElementById('planExSuggestions').classList.add('hidden');

  // Render quick 1-tap presets inside modal
  document.getElementById('planPresetChips').innerHTML = CORE_PRESETS.map(
    (p) => `<button type="button" class="pill" data-plan-preset="${escapeHtml(p.name)}">${escapeHtml(p.short)}</button>`
  ).join('');

  if (itemId) {
    const it = state.plans.find((p) => p.id === itemId);
    if (!it) return;
    document.getElementById('planItemModalTitle').textContent = 'Modifica esercizio nel piano';
    document.getElementById('planItemId').value = it.id;
    document.getElementById('planExName').value = it.exercise;
    document.getElementById('planTargetSets').value = it.targetSets || 4;
    document.getElementById('planMetricType').value = it.metricType || 'sec';
    document.getElementById('planTargetVal').value = it.targetValue || '';
    document.getElementById('planLoad').value = it.load || '';
    document.getElementById('planRest').value = String(it.restSec || 180);
    document.getElementById('planNotes').value = it.notes || '';
  } else {
    document.getElementById('planItemModalTitle').textContent = 'Aggiungi esercizio al piano';
    document.getElementById('planItemId').value = '';
    document.getElementById('planTargetSets').value = '4';
    document.getElementById('planMetricType').value = 'sec';
    document.getElementById('planRest').value = '180';
  }
  openModal('planItemModal');
}

function movePlanItem(id, delta) {
  const items = getPlanForDate(state.planDate);
  const idx = items.findIndex((i) => i.id === id);
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= items.length) return;
  const a = items[idx];
  const b = items[targetIdx];
  const tmpOrder = a.order;
  a.order = b.order === tmpOrder ? tmpOrder + delta : b.order;
  b.order = tmpOrder;
  saveJSON(STORAGE_KEYS.PLANS, state.plans);
  enqueueAndSync('upsertPlanItem', a);
  enqueueAndSync('upsertPlanItem', b);
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
}

function deletePlanItem(id) {
  state.plans = state.plans.filter((p) => p.id !== id);
  saveJSON(STORAGE_KEYS.PLANS, state.plans);
  enqueueAndSync('deletePlanItem', { id });
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
  showToast('Esercizio rimosso dal piano');
}

function startCopyModeFromCurrentDay() {
  const items = getPlanForDate(state.planDate);
  if (items.length === 0 && !isRestDay(state.planDate)) {
    showToast('Nessun esercizio da duplicare in questo giorno');
    return;
  }
  state.copySourceDate = state.planDate;
  closeModal('dayDetailModal');
  renderCalendar();
  showToast('Modalità copia attiva: tocca i giorni sul calendario!');
}

// ==================== SOCIAL TAB ====================
function renderSocialTab() {
  const valid = [...state.checkins].filter(
    (c) => c.followersIG !== '' || c.followersTT !== '' || c.subsYT !== ''
  );
  const latest = valid[valid.length - 1] || DEFAULT_CHECKINS[0];
  const prev = valid.length > 1 ? valid[valid.length - 2] : null;

  document.getElementById('statIG').textContent = formatNum(latest.followersIG);
  document.getElementById('statTT').textContent = formatNum(latest.followersTT);
  document.getElementById('statYT').textContent = formatNum(latest.subsYT);

  const fmtDelta = (curr, old) => {
    if (!old || curr === '' || old === '') return 'Baseline';
    const diff = Number(curr) - Number(old);
    return diff >= 0 ? `+${diff}` : `${diff}`;
  };
  document.getElementById('deltaIG').textContent = fmtDelta(latest.followersIG, prev && prev.followersIG);
  document.getElementById('deltaTT').textContent = fmtDelta(latest.followersTT, prev && prev.followersTT);
  document.getElementById('deltaYT').textContent = fmtDelta(latest.subsYT, prev && prev.subsYT);

  const topPlatform = Math.max(Number(latest.followersIG) || 0, Number(latest.followersTT) || 0);
  const pct = Math.min(100, (topPlatform / 10000) * 100);
  document.getElementById('goalPct').textContent = `${pct.toFixed(1)}%`;
  document.getElementById('goalFill').style.width = `${pct}%`;

  const listEl = document.getElementById('socialList');
  const filtered = state.social.filter((item) => {
    if (state.socialFilter === 'ALL') return true;
    return String(item.status || '').toLowerCase().includes(state.socialFilter.toLowerCase());
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun contenuto con questo filtro. Premi "+ Nuovo Reel" per aggiungerlo.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((item) => {
      const realIdx = state.social.indexOf(item);
      const stLower = String(item.status || '').toLowerCase();
      const statusCls = stLower.includes('pubblic')
        ? 'status-pub'
        : stLower.includes('mont') || stLower.includes('gir')
          ? 'status-wip'
          : 'status-plan';
      const totalViews =
        (Number(item.viewsIG) || 0) + (Number(item.viewsTT) || 0) + (Number(item.viewsYT) || 0);
      return `<div class="social-card" data-social-idx="${realIdx}">
        <div class="social-card-top">
          <span class="badge-set">${escapeHtml(item.pillar || item.format)}</span>
          <span class="status-badge ${statusCls}">${escapeHtml(item.status || 'Da girare')}</span>
        </div>
        <div class="social-title">${escapeHtml(item.title)}</div>
        <div class="social-metrics mono">
          <span>Views: <strong>${totalViews > 0 ? formatNum(totalViews) : '—'}</strong></span>
          <span>IG: ${formatNum(item.viewsIG)}</span>
          <span>TT: ${formatNum(item.viewsTT)}</span>
          ${item.watchTime ? `<span>WT: ${escapeHtml(item.watchTime)}</span>` : ''}
          ${item.likesSaves ? `<span>♥ ${escapeHtml(item.likesSaves)}</span>` : ''}
        </div>
      </div>`;
    })
    .join('');
}

function openSocialEditor(idx = null) {
  const form = document.getElementById('socialForm');
  form.reset();
  if (idx !== null && state.social[idx]) {
    const it = state.social[idx];
    document.getElementById('socialModalTitle').textContent = 'Modifica Reel / Video';
    document.getElementById('socRow').value = String(idx);
    document.getElementById('socTitle').value = it.title || '';
    document.getElementById('socFormat').value = it.format || 'Short (IG+TT+YTS)';
    document.getElementById('socStatus').value = it.status || 'Pubblicato';
    document.getElementById('socPillar').value = it.pillar || 'Progresso / Clip Vecchie';
    document.getElementById('socDate').value = it.publishDate || '';
    document.getElementById('socViewsIG').value = it.viewsIG !== '' ? it.viewsIG : '';
    document.getElementById('socViewsTT').value = it.viewsTT !== '' ? it.viewsTT : '';
    document.getElementById('socViewsYT').value = it.viewsYT !== '' ? it.viewsYT : '';
    document.getElementById('socWatchTime').value = it.watchTime || '';
    document.getElementById('socLikesSaves').value = it.likesSaves || '';
    document.getElementById('socNotes').value = it.notes || '';
  } else {
    document.getElementById('socialModalTitle').textContent = 'Nuovo Reel / Video';
    document.getElementById('socRow').value = '';
    document.getElementById('socDate').value = todayISO();
  }
  openModal('socialModal');
}

// ==================== DASHBOARD & CHARTS ====================
function renderDashboard() {
  const realSets = getRealWorkouts();

  // STRICT FREE FULL PLANCHE ONLY (no bands, no Tuck/Adv/Straddle)
  const fullPlancheSets = realSets.filter(isStrictFullPlanche);
  if (fullPlancheSets.length > 0) {
    const maxFP = Math.max(...fullPlancheSets.map((w) => Number(w.value) || 0));
    document.getElementById('kpiPlanche').textContent = `${maxFP.toFixed(1)}s`;
    document.getElementById('kpiPlancheSub').textContent = `${fullPlancheSets.length} tentativi Full liberi`;
  } else {
    document.getElementById('kpiPlanche').textContent = '—';
    document.getElementById('kpiPlancheSub').textContent = 'Solo Full libero (no elastico)';
  }

  // STRICT FREE FULL FRONT LEVER ONLY (no bands, no Tuck/Adv/Straddle/OAFL)
  const fullFLSets = realSets.filter(isStrictFullFrontLever);
  if (fullFLSets.length > 0) {
    const maxFL = Math.max(...fullFLSets.map((w) => Number(w.value) || 0));
    document.getElementById('kpiFL').textContent = `${maxFL.toFixed(1)}s`;
    document.getElementById('kpiFLSub').textContent = `${fullFLSets.length} tentativi Full liberi`;
  } else {
    document.getElementById('kpiFL').textContent = '8.0s';
    document.getElementById('kpiFLSub').textContent = 'Baseline Full FL libero';
  }

  const weightedVals = realSets
    .filter((w) => /pull|muscle-up|mu/i.test(w.exercise))
    .map((w) => parseLoadKg(w.load))
    .filter((v) => v !== null);
  const maxWeighted = weightedVals.length ? Math.max(...weightedVals) : 60;
  document.getElementById('kpiWeighted').textContent = `+${maxWeighted}kg`;
  document.getElementById('kpiWeightedSub').textContent = weightedVals.length
    ? 'PR dal log'
    : 'Baseline Pull-Up +60kg';

  const latestChk = state.checkins[state.checkins.length - 1] || DEFAULT_CHECKINS[0];
  const totFol =
    (Number(latestChk.followersIG) || 0) +
    (Number(latestChk.followersTT) || 0) +
    (Number(latestChk.subsYT) || 0);
  document.getElementById('kpiFollowers').textContent = formatNum(totFol);

  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const recent = realSets.filter((w) => w.date >= cutoff && w.latPain !== '');
  const avgLat = recent.length
    ? recent.reduce((acc, w) => acc + Number(w.latPain || 0), 0) / recent.length
    : 0;
  const latLabel = avgLat <= 1 ? 'Verde' : avgLat <= 2.5 ? 'Attenzione' : 'Stop Carico';
  document.getElementById('healthLat').textContent = `${avgLat.toFixed(1)} / 10 — ${latLabel}`;
  document.getElementById('healthSets').textContent = String(realSets.length);

  if (typeof window.Chart === 'undefined') return;
  renderIsoChart();
  renderWeightedChart();
  renderSocialChart();
}

const CHART_COMMON = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 220 },
  plugins: {
    legend: { labels: { color: '#A3A3A3', boxWidth: 10, font: { size: 11 } } },
  },
  scales: {
    x: { ticks: { color: '#737373', font: { size: 10 } }, grid: { color: '#1B1B1B' } },
    y: { ticks: { color: '#737373', font: { size: 10 } }, grid: { color: '#1B1B1B' }, beginAtZero: true },
  },
};

function renderIsoChart() {
  const skill = document.getElementById('isoChartSkill').value;
  const isStrictFull = skill === 'Full Planche' || skill === 'Full Front Lever';
  const noteEl = document.getElementById('isoChartNote');
  if (noteEl) {
    noteEl.textContent = isStrictFull
      ? 'Solo tentativi liberi in Full (senza elastico e senza progressioni)'
      : 'Miglior tenuta per data (escluso elastico)';
  }

  const byDate = new Map();
  for (const w of getRealWorkouts()) {
    if (w.metricType !== 'sec') continue;
    if (isAssistedLoad(w.load)) continue;
    if (String(w.exercise || '').trim().toLowerCase() === skill.toLowerCase()) {
      const cur = byDate.get(w.date) || 0;
      if (Number(w.value) > cur) byDate.set(w.date, Number(w.value));
    }
  }
  const labels = [...byDate.keys()].sort();
  let data = labels.map((d) => byDate.get(d));
  let finalLabels = labels.map((d) => d.slice(5));
  if (finalLabels.length === 0) {
    finalLabels = ['Baseline'];
    data = [skill === 'Full Front Lever' ? 8 : skill === 'Straddle Planche' ? 5 : 0];
  }

  if (state.charts.iso) state.charts.iso.destroy();
  state.charts.iso = new Chart(document.getElementById('isoChart'), {
    type: 'line',
    data: {
      labels: finalLabels,
      datasets: [
        {
          label: `${skill} (max s)`,
          data,
          borderColor: '#DC2626',
          backgroundColor: 'rgba(220, 38, 38, 0.16)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: '#DC2626',
        },
      ],
    },
    options: CHART_COMMON,
  });
}

function renderWeightedChart() {
  const pullMap = new Map();
  const muMap = new Map();
  for (const w of state.workouts) {
    const kg = parseLoadKg(w.load);
    if (kg === null) continue;
    if (/muscle-up|mu\b/i.test(w.exercise)) {
      muMap.set(w.date, Math.max(muMap.get(w.date) || 0, kg));
    } else if (/pull/i.test(w.exercise)) {
      pullMap.set(w.date, Math.max(pullMap.get(w.date) || 0, kg));
    }
  }
  const dates = [...new Set([...pullMap.keys(), ...muMap.keys()])].sort();
  const labels = dates.length ? dates.map((d) => d.slice(5)) : ['Baseline'];
  const pullData = dates.length ? dates.map((d) => pullMap.get(d) ?? null) : [60];
  const muData = dates.length ? dates.map((d) => muMap.get(d) ?? null) : [30];

  if (state.charts.weighted) state.charts.weighted.destroy();
  state.charts.weighted = new Chart(document.getElementById('weightedChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Weighted Pull-Up (+kg)', data: pullData, backgroundColor: '#DC2626', borderRadius: 6 },
        { label: 'Weighted MU (+kg)', data: muData, backgroundColor: '#A3A3A3', borderRadius: 6 },
      ],
    },
    options: CHART_COMMON,
  });
}

function renderSocialChart() {
  if (state.charts.social) state.charts.social.destroy();
  const ctx = document.getElementById('socialChart');

  if (state.socialChartMode === 'followers') {
    const valid = state.checkins.filter(
      (c) => c.followersIG !== '' || c.followersTT !== '' || c.subsYT !== ''
    );
    const labels = valid.map((c) => (c.date ? c.date.slice(5) : c.week));
    state.charts.social = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Instagram', data: valid.map((c) => Number(c.followersIG) || null), borderColor: '#DC2626', tension: 0.3, pointRadius: 4 },
          { label: 'TikTok', data: valid.map((c) => Number(c.followersTT) || null), borderColor: '#F5F5F5', tension: 0.3, pointRadius: 4 },
          { label: 'YouTube', data: valid.map((c) => Number(c.subsYT) || null), borderColor: '#737373', tension: 0.3, pointRadius: 3 },
        ],
      },
      options: CHART_COMMON,
    });
  } else {
    const items = state.social.slice(-8);
    const labels = items.map((s) => (s.title || 'Reel').slice(0, 14) + '…');
    const totals = items.map(
      (s) => (Number(s.viewsIG) || 0) + (Number(s.viewsTT) || 0) + (Number(s.viewsYT) || 0)
    );
    state.charts.social = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Views Totali (IG+TT+YT)', data: totals, backgroundColor: '#DC2626', borderRadius: 6 },
        ],
      },
      options: CHART_COMMON,
    });
  }
}

// ==================== MODALS & EXERCISE SEARCH ====================
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function renderExerciseSearchResults() {
  const raw = document.getElementById('exerciseSearchInput').value.trim();
  const q = raw.toLowerCase();
  const listEl = document.getElementById('exerciseResultsList');
  const matches = state.exercises
    .filter((ex) => {
      if (state.exerciseTypeFilter !== 'ALL' && ex.type !== state.exerciseTypeFilter) return false;
      if (!q) return true;
      return ex.name.toLowerCase().includes(q) || (ex.category || '').toLowerCase().includes(q);
    })
    .slice(0, 60);

  if (matches.length === 0) {
    listEl.innerHTML = `<div class="empty-state">
      Nessun esercizio trovato per "${escapeHtml(raw)}".
      ${raw ? `<div style="margin-top:10px;"><button type="button" class="ac-create" data-db-create="${escapeHtml(raw)}">+ Aggiungi "${escapeHtml(raw)}" al Database</button></div>` : ''}
    </div>`;
    return;
  }

  listEl.innerHTML = matches
    .map(
      (ex) => `<button type="button" class="ex-item" data-pick-ex="${escapeHtml(ex.name)}">
        <div>
          <div class="ex-item-name">${escapeHtml(ex.name)}</div>
          <div class="ex-item-meta">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)}</div>
        </div>
        <span class="${ex.type === 'BA' ? 'badge-ba' : 'badge-sa'}">${escapeHtml(ex.type || 'SA')}</span>
      </button>`
    )
    .join('');
}

function renderAll() {
  renderPresetStrip();
  renderActiveExerciseHeader();
  renderTodayPlanRunner();
  renderTodayLog();
  renderRecentHistory();
  renderPlannerTab();
  renderSocialTab();
  renderDashboard();
  updateWellnessBadges();
}

// ==================== EVENT WIRING ====================
function initEvents() {
  // Bottom Tab Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Workout Date & Session Type
  const dateInput = document.getElementById('workoutDate');
  dateInput.value = state.activeDate;
  dateInput.addEventListener('change', () => {
    state.activeDate = dateInput.value || todayISO();
    renderActiveExerciseHeader();
    renderTodayPlanRunner();
    renderTodayLog();
    renderRecentHistory();
  });

  document.querySelectorAll('#sessionTypeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sessionType = btn.dataset.session;
      document.querySelectorAll('#sessionTypeGroup .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.getElementById('btnRepeatLast').addEventListener('click', repeatLastWorkout);
  document.getElementById('repeatBanner').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-repeat-ex]');
    if (btn) selectExercise(btn.dataset.repeatEx);
  });

  // Today Plan Runner (inside Workouts tab)
  document.getElementById('btnEditTodayPlan').addEventListener('click', () => {
    switchTab('plan');
    openDayDetailModal(state.activeDate);
  });
  document.getElementById('todayPlanList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-run-plan-id]');
    if (!btn) return;
    const it = state.plans.find((p) => p.id === btn.dataset.runPlanId);
    if (!it) return;
    selectExercise(it.exercise, {
      metricType: it.metricType,
      load: it.load,
      restSec: it.restSec,
      notes: it.notes,
    });
  });

  // 1-Tap Presets
  document.getElementById('presetStrip').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-preset]');
    if (chip) selectExercise(chip.dataset.preset);
  });

  // Metric toggle (Sec / Reps)
  document.querySelectorAll('#metricTypeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMetricType(btn.dataset.metric));
  });

  // Stopwatch + Direct Manual Edit
  const isoInput = document.getElementById('isoManualInput');
  isoInput.addEventListener('input', () => {
    if (state.isoRunning) stopStopwatch();
    const val = parseFloat(String(isoInput.value || '0').replace(',', '.'));
    state.isoElapsedMs = !Number.isNaN(val) && val >= 0 ? Math.round(val * 1000) : 0;
  });
  isoInput.addEventListener('focus', () => isoInput.select());

  document.getElementById('btnIsoStartStop').addEventListener('click', toggleStopwatch);
  document.getElementById('btnIsoSave').addEventListener('click', saveCurrentSet);
  document.getElementById('btnIsoReset').addEventListener('click', resetStopwatch);
  document.querySelectorAll('[data-iso-nudge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isoRunning) stopStopwatch();
      const deltaMs = parseFloat(btn.dataset.isoNudge) * 1000;
      state.isoElapsedMs = Math.max(0, state.isoElapsedMs + deltaMs);
      isoInput.value = (state.isoElapsedMs / 1000).toFixed(1);
    });
  });

  const chkPrep = document.getElementById('chkPrep3s');
  chkPrep.checked = Boolean(state.prefs.prep3s);
  chkPrep.addEventListener('change', () => {
    state.prefs.prep3s = chkPrep.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  });

  // Reps controls
  const repsInput = document.getElementById('repsInput');
  document.getElementById('btnRepMinus').addEventListener('click', () => {
    repsInput.value = String(Math.max(0, (Number(repsInput.value) || 0) - 1));
  });
  document.getElementById('btnRepPlus').addEventListener('click', () => {
    repsInput.value = String((Number(repsInput.value) || 0) + 1);
  });
  document.getElementById('quickRepsPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-rep]');
    if (p) repsInput.value = p.dataset.rep;
  });
  document.getElementById('btnRepsSave').addEventListener('click', saveCurrentSet);

  // Load quick chips
  document.getElementById('loadChips').addEventListener('click', (e) => {
    const p = e.target.closest('[data-load]');
    if (p) document.getElementById('loadInput').value = p.dataset.load;
  });

  // Full-Range Sliders + Mini Stepper Buttons
  const bindSlider = (id, setter) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => {
      setter(Number(el.value));
      updateWellnessBadges();
    });
  };
  bindSlider('rpeSlider', (v) => (state.rpe = v));
  bindSlider('latSlider', (v) => (state.latPain = v));
  bindSlider('bicepSlider', (v) => (state.bicepPain = v));
  bindSlider('sleepSlider', (v) => {
    state.sleep = v;
    state.prefs.sleep = v;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  });

  document.querySelectorAll('.mini-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slider = document.getElementById(btn.dataset.slider);
      const delta = Number(btn.dataset.delta);
      const next = Math.min(Number(slider.max), Math.max(Number(slider.min), Number(slider.value) + delta));
      slider.value = String(next);
      slider.dispatchEvent(new Event('input'));
    });
  });

  // Rest timer controls
  document.getElementById('btnManualRest').addEventListener('click', () => {
    startRestTimer(Number(document.getElementById('restPresetSelect').value) || 180);
  });
  document.getElementById('btnRestToggle').addEventListener('click', toggleRestPause);
  document.getElementById('btnRestStop').addEventListener('click', () => stopRestTimer(true));
  document.querySelector('[data-rest-add="30"]').addEventListener('click', () => {
    state.restTotalSec += 30;
    state.restRemainingSec += 30;
    state.restEndTs += 30000;
    updateRestUI();
  });

  // Delete logged set
  document.getElementById('todayLogList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del-set]');
    if (btn) deleteSet(btn.dataset.delSet);
  });

  // Finish & Lock Workout
  document.getElementById('btnFinishWorkout').addEventListener('click', openConfirmFinishModal);
  document.getElementById('btnConfirmFinishFinal').addEventListener('click', confirmAndLockWorkout);

  // Fullscreen Timer Controls
  document.getElementById('btnIsoFullscreen').addEventListener('click', () => openFullscreenTimer('iso'));
  document.getElementById('btnRestFullscreen').addEventListener('click', () => openFullscreenTimer('rest'));
  document.getElementById('btnCloseFullscreen').addEventListener('click', closeFullscreenTimer);
  document.getElementById('btnFsIsoStartStop').addEventListener('click', toggleStopwatch);
  document.getElementById('btnFsIsoReset').addEventListener('click', resetStopwatch);
  document.getElementById('btnFsIsoSave').addEventListener('click', () => {
    saveCurrentSet();
    if (state.restRunning) openFullscreenTimer('rest');
  });
  document.getElementById('btnFsRestToggle').addEventListener('click', toggleRestPause);
  document.getElementById('btnFsRestStop').addEventListener('click', () => stopRestTimer(true));
  document.getElementById('btnFsRestAdd30').addEventListener('click', () => {
    state.restTotalSec += 30;
    state.restRemainingSec += 30;
    state.restEndTs += 30000;
    updateRestUI();
  });

  // ==================== PLANNER & CALENDAR EVENTS ====================
  document.getElementById('btnCalPrev').addEventListener('click', () => {
    state.calMonth--;
    if (state.calMonth < 0) {
      state.calMonth = 11;
      state.calYear--;
    }
    renderCalendar();
  });

  document.getElementById('btnCalNext').addEventListener('click', () => {
    state.calMonth++;
    if (state.calMonth > 11) {
      state.calMonth = 0;
      state.calYear++;
    }
    renderCalendar();
  });

  document.getElementById('calGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-cal-date]');
    if (!cell) return;
    const dateStr = cell.dataset.calDate;
    if (state.copySourceDate) {
      pasteCopiedSessionTo(dateStr);
    } else {
      openDayDetailModal(dateStr);
    }
  });

  document.getElementById('btnExitCopyMode').addEventListener('click', () => {
    state.copySourceDate = null;
    renderCalendar();
  });

  document.getElementById('btnToggleRestDay').addEventListener('click', () => setRestDay(state.planDate, true));
  document.getElementById('btnRemoveRestDay').addEventListener('click', () => setRestDay(state.planDate, false));
  document.getElementById('btnAddPlanEx').addEventListener('click', () => openPlanItemEditor(null));
  document.getElementById('btnDuplicatePlan').addEventListener('click', startCopyModeFromCurrentDay);

  document.getElementById('btnStartPlannedWorkout').addEventListener('click', () => {
    state.activeDate = state.planDate;
    document.getElementById('workoutDate').value = state.activeDate;
    const items = getPlanForDate(state.activeDate);
    if (items.length > 0) {
      state.sessionType = items[0].sessionType || 'SA';
      document.querySelectorAll('#sessionTypeGroup .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.session === state.sessionType);
      });
      selectExercise(items[0].exercise, {
        metricType: items[0].metricType,
        load: items[0].load,
        restSec: items[0].restSec,
        notes: items[0].notes,
      });
    }
    closeModal('dayDetailModal');
    switchTab('workouts');
    renderTodayLog();
    showToast(`Sessione del ${state.activeDate} pronta in palestra!`);
  });

  document.getElementById('planDayList').addEventListener('click', (e) => {
    const moveBtn = e.target.closest('[data-plan-move]');
    if (moveBtn) {
      movePlanItem(moveBtn.dataset.planId, Number(moveBtn.dataset.planMove));
      return;
    }
    const editBtn = e.target.closest('[data-plan-edit]');
    if (editBtn) {
      openPlanItemEditor(editBtn.dataset.planEdit);
      return;
    }
    const delBtn = e.target.closest('[data-plan-del]');
    if (delBtn) deletePlanItem(delBtn.dataset.planDel);
  });

  document.getElementById('upcomingPlansList').addEventListener('click', (e) => {
    const card = e.target.closest('[data-open-plan-date]');
    if (!card) return;
    openDayDetailModal(card.dataset.openPlanDate);
  });

  document.getElementById('planPresetChips').addEventListener('click', (e) => {
    const p = e.target.closest('[data-plan-preset]');
    if (!p) return;
    const name = p.dataset.planPreset;
    document.getElementById('planExName').value = name;
    document.getElementById('planExSuggestions').classList.add('hidden');
    const meta = inferExerciseMeta(name);
    document.getElementById('planMetricType').value = meta.metric;
    document.getElementById('planRest').value = String(meta.rest);
  });

  // Live auto-search inside Planner modal
  document.getElementById('planExName').addEventListener('input', renderPlanExSuggestions);
  document.getElementById('planExName').addEventListener('focus', renderPlanExSuggestions);
  document.getElementById('planExSuggestions').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-ac-pick]');
    if (pick) {
      const name = pick.dataset.acPick;
      document.getElementById('planExName').value = name;
      document.getElementById('planExSuggestions').classList.add('hidden');
      const meta = inferExerciseMeta(name);
      document.getElementById('planMetricType').value = meta.metric;
      document.getElementById('planRest').value = String(meta.rest);
      return;
    }
    const createBtn = e.target.closest('[data-ac-create]');
    if (createBtn) {
      openNewExerciseModal(createBtn.dataset.acCreate, 'plan');
    }
  });

  // New Custom Exercise Form
  document.getElementById('newExerciseForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const newEx = {
      name: document.getElementById('newExName').value.trim(),
      category: document.getElementById('newExCategory').value,
      type: document.getElementById('newExType').value,
      level: document.getElementById('newExLevel').value,
    };
    if (!newEx.name) return;

    if (!state.exercises.some((ex) => ex.name.toLowerCase() === newEx.name.toLowerCase())) {
      state.exercises.unshift(newEx);
      saveJSON(STORAGE_KEYS.EXERCISES, state.exercises);
      enqueueAndSync('addExercise', newEx);
      document.getElementById('dbCount').textContent = String(state.exercises.length);
    }

    closeModal('newExerciseModal');
    if (state.newExerciseTarget === 'plan') {
      document.getElementById('planExName').value = newEx.name;
      document.getElementById('planExSuggestions').classList.add('hidden');
      document.getElementById('planMetricType').value = newEx.type === 'SA' ? 'sec' : 'reps';
    } else {
      selectExercise(newEx.name);
      closeModal('exerciseModal');
    }
    showToast(`"${newEx.name}" aggiunto al Database ✓`);
  });

  document.getElementById('planItemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const existingId = document.getElementById('planItemId').value;
    const existing = existingId ? state.plans.find((p) => p.id === existingId) : null;
    const dayItems = getPlanForDate(state.planDate);

    const entry = {
      id: existing ? existing.id : `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: state.planDate,
      sessionName: document.getElementById('planSessionName').value.trim(),
      sessionType: document.getElementById('planSessionType').value || 'SA',
      order: existing ? existing.order : dayItems.length + 1,
      exercise: document.getElementById('planExName').value.trim(),
      targetSets: Number(document.getElementById('planTargetSets').value) || 4,
      metricType: document.getElementById('planMetricType').value || 'sec',
      targetValue: document.getElementById('planTargetVal').value.trim(),
      load: document.getElementById('planLoad').value.trim(),
      restSec: Number(document.getElementById('planRest').value) || 180,
      notes: document.getElementById('planNotes').value.trim(),
      completed: existing ? existing.completed : false,
    };

    if (existing) {
      const idx = state.plans.findIndex((p) => p.id === existing.id);
      state.plans[idx] = entry;
    } else {
      state.plans.push(entry);
    }
    saveJSON(STORAGE_KEYS.PLANS, state.plans);
    enqueueAndSync('upsertPlanItem', entry);
    closeModal('planItemModal');
    renderPlannerTab();
    renderDayDetailModal();
    renderTodayPlanRunner();
    showToast('Esercizio salvato nel piano ✓');
  });

  // Exercise Search Modal
  document.getElementById('btnOpenExerciseModal').addEventListener('click', () => {
    state.exerciseModalTarget = 'workout';
    document.getElementById('exerciseSearchInput').value = '';
    renderExerciseSearchResults();
    openModal('exerciseModal');
    setTimeout(() => document.getElementById('exerciseSearchInput').focus(), 80);
  });
  document.getElementById('exerciseSearchInput').addEventListener('input', renderExerciseSearchResults);
  document.getElementById('exerciseTypeFilter').addEventListener('click', (e) => {
    const p = e.target.closest('[data-etype]');
    if (!p) return;
    state.exerciseTypeFilter = p.dataset.etype;
    document.querySelectorAll('#exerciseTypeFilter .pill').forEach((x) => x.classList.toggle('active', x === p));
    renderExerciseSearchResults();
  });
  document.getElementById('exerciseResultsList').addEventListener('click', (e) => {
    const createBtn = e.target.closest('[data-db-create]');
    if (createBtn) {
      openNewExerciseModal(createBtn.dataset.dbCreate, state.exerciseModalTarget);
      return;
    }
    const btn = e.target.closest('[data-pick-ex]');
    if (!btn) return;
    const picked = btn.dataset.pickEx;
    if (state.exerciseModalTarget === 'plan') {
      document.getElementById('planExName').value = picked;
      const meta = inferExerciseMeta(picked);
      document.getElementById('planMetricType').value = meta.metric;
      document.getElementById('planRest').value = String(meta.rest);
    } else {
      selectExercise(picked);
    }
    closeModal('exerciseModal');
  });

  // Social Tab
  document.getElementById('socialFilterPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-filter]');
    if (!p) return;
    state.socialFilter = p.dataset.filter;
    document.querySelectorAll('#socialFilterPills .pill').forEach((x) => x.classList.toggle('active', x === p));
    renderSocialTab();
  });
  document.getElementById('btnNewSocial').addEventListener('click', () => openSocialEditor(null));
  document.getElementById('socialList').addEventListener('click', (e) => {
    const card = e.target.closest('[data-social-idx]');
    if (card) openSocialEditor(Number(card.dataset.socialIdx));
  });

  document.getElementById('socialForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const idxStr = document.getElementById('socRow').value;
    const existing = idxStr !== '' ? state.social[Number(idxStr)] : null;
    const entry = {
      _row: existing ? existing._row : null,
      week: existing ? existing.week : 'Sett. corrente',
      format: document.getElementById('socFormat').value,
      pillar: document.getElementById('socPillar').value,
      title: document.getElementById('socTitle').value.trim(),
      structure: existing ? existing.structure : '',
      status: document.getElementById('socStatus').value,
      viewsIG: document.getElementById('socViewsIG').value === '' ? '' : Number(document.getElementById('socViewsIG').value),
      viewsTT: document.getElementById('socViewsTT').value === '' ? '' : Number(document.getElementById('socViewsTT').value),
      viewsYT: document.getElementById('socViewsYT').value === '' ? '' : Number(document.getElementById('socViewsYT').value),
      notes: document.getElementById('socNotes').value.trim(),
      publishDate: document.getElementById('socDate').value,
      watchTime: document.getElementById('socWatchTime').value.trim(),
      likesSaves: document.getElementById('socLikesSaves').value.trim(),
    };

    if (existing) state.social[Number(idxStr)] = entry;
    else state.social.unshift(entry);
    saveJSON(STORAGE_KEYS.SOCIAL, state.social);
    enqueueAndSync('upsertSocial', entry);
    closeModal('socialModal');
    renderSocialTab();
    showToast('Reel salvato ✓');
  });

  // Follower Snapshot Modal
  document.getElementById('btnOpenFollowerModal').addEventListener('click', () => {
    const latest = state.checkins[state.checkins.length - 1] || DEFAULT_CHECKINS[0];
    document.getElementById('chkDate').value = todayISO();
    document.getElementById('chkWeight').value = latest.weight || 85;
    document.getElementById('chkIG').value = latest.followersIG || '';
    document.getElementById('chkTT').value = latest.followersTT || '';
    document.getElementById('chkYT').value = latest.subsYT || '';
    document.getElementById('chkWeek').value = `Sett. ${state.checkins.length}`;
    document.getElementById('chkNotes').value = '';
    openModal('followerModal');
  });

  document.getElementById('followerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const entry = {
      week: document.getElementById('chkWeek').value.trim() || 'Snapshot',
      date: document.getElementById('chkDate').value || todayISO(),
      weight: document.getElementById('chkWeight').value === '' ? '' : Number(document.getElementById('chkWeight').value),
      followersIG: document.getElementById('chkIG').value === '' ? '' : Number(document.getElementById('chkIG').value),
      followersTT: document.getElementById('chkTT').value === '' ? '' : Number(document.getElementById('chkTT').value),
      subsYT: document.getElementById('chkYT').value === '' ? '' : Number(document.getElementById('chkYT').value),
      notes: document.getElementById('chkNotes').value.trim(),
    };
    state.checkins.push(entry);
    saveJSON(STORAGE_KEYS.CHECKINS, state.checkins);
    enqueueAndSync('addCheckIn', entry);
    closeModal('followerModal');
    renderSocialTab();
    renderDashboard();
    showToast('Follower & Check-in salvati ✓');
  });

  // Dashboard filters
  document.getElementById('isoChartSkill').addEventListener('change', renderIsoChart);
  document.querySelectorAll('#socialChartMode .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.socialChartMode = btn.dataset.mode;
      document.querySelectorAll('#socialChartMode .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderSocialChart();
    });
  });

  // Settings & Sync
  document.getElementById('btnSync').addEventListener('click', () => pullFromSheet(false));
  document.getElementById('btnSettings').addEventListener('click', () => {
    document.getElementById('scriptUrlInput').value = state.scriptUrl;
    document.getElementById('connTestResult').textContent = '';
    openModal('settingsModal');
  });

  document.getElementById('btnTestConn').addEventListener('click', async () => {
    const url = document.getElementById('scriptUrlInput').value.trim();
    const resEl = document.getElementById('connTestResult');
    if (!url) {
      resEl.textContent = 'Inserisci prima un URL valido.';
      return;
    }
    resEl.textContent = 'Test in corso...';
    try {
      const r = await fetch(`${url}?action=ping`);
      const d = await r.json();
      resEl.textContent = d.ok ? `✓ Connesso a "${d.sheetName}" (${d.version || 'v1'})!` : `Errore: ${d.error}`;
    } catch {
      resEl.textContent = '✕ Connessione fallita. Controlla che il deployment sia su "Chiunque".';
    }
  });

  document.getElementById('settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.scriptUrl = document.getElementById('scriptUrlInput').value.trim();
    localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, state.scriptUrl);
    closeModal('settingsModal');
    refreshSyncBadge();
    if (state.scriptUrl) pullFromSheet(false);
    else showToast('Modalità locale attiva');
  });

  document.getElementById('btnForceUpdate').addEventListener('click', async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {}
    window.location.reload();
  });

  document.getElementById('btnExportBackup').addEventListener('click', () => {
    const blob = new Blob(
      [JSON.stringify({ workouts: state.workouts, plans: state.plans, social: state.social, checkins: state.checkins }, null, 2)],
      { type: 'application/json' }
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `busasw-backup-${todayISO()}.json`;
    a.click();
  });

  // Close modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m) m.classList.add('hidden');
    });
  });

  window.addEventListener('online', () => flushQueue());
}

// ==================== BOOTSTRAP ====================
function init() {
  state.sleep = Number(state.prefs.sleep) || 4;
  document.getElementById('sleepSlider').value = String(state.sleep);
  initEvents();
  renderStopwatch();
  renderAll();
  refreshSyncBadge();
  if (state.scriptUrl) pullFromSheet(true);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
