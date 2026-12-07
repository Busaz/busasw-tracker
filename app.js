import { CORE_PRESETS, DEFAULT_EXERCISES } from './data/exercises.js';

const STORAGE_KEYS = {
  SCRIPT_URL: 'busasw_script_url_v1',
  WORKOUTS: 'busasw_workouts_v1',
  SOCIAL: 'busasw_social_v1',
  CHECKINS: 'busasw_checkins_v1',
  EXERCISES: 'busasw_exercises_v1',
  QUEUE: 'busasw_sync_queue_v1',
  PREFS: 'busasw_prefs_v1',
};

// Seed iniziale coerente col Google Sheet reale di @busa.sw (sovrascritto appena sincronizzi)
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

const DEFAULT_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbz2QbkafmPBbWkNccVam9zi5PbilV9o2U7uQdM-AUmFkhv9lNAydzxZFsElFnl5-_qQ/exec';

// ==================== STATE ====================
const state = {
  scriptUrl: localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) || DEFAULT_SCRIPT_URL,
  workouts: loadJSON(STORAGE_KEYS.WORKOUTS, []),
  social: loadJSON(STORAGE_KEYS.SOCIAL, DEFAULT_SOCIAL),
  checkins: loadJSON(STORAGE_KEYS.CHECKINS, DEFAULT_CHECKINS),
  exercises: loadJSON(STORAGE_KEYS.EXERCISES, DEFAULT_EXERCISES),
  queue: loadJSON(STORAGE_KEYS.QUEUE, []),
  prefs: loadJSON(STORAGE_KEYS.PREFS, { sleep: 4, prep3s: false, restSec: 180 }),

  // Active workout UI state
  activeDate: todayISO(),
  sessionType: 'SA',
  activeExercise: CORE_PRESETS[1].name, // Straddle Planche
  activeExerciseType: 'SA',
  metricType: 'sec', // 'sec' | 'reps'
  rpe: 8,
  latPain: 0,
  bicepPain: 0,
  sleep: 4,
  socialFilter: 'ALL',
  socialChartMode: 'followers',
  exerciseTypeFilter: 'ALL',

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

  // Chart.js instances
  charts: { iso: null, weighted: null, social: null },
};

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

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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

// Web Audio API subtle crisp gym beep (no audio files needed)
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
    } catch (err) {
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
      // Unisci eventuali elementi locali ancora in coda
      const queuedIds = new Set(state.queue.filter((q) => q.action === 'addSet').map((q) => q.payload.id));
      const localOnly = state.workouts.filter((w) => queuedIds.has(w.id));
      const merged = [...data.workouts];
      for (const lw of localOnly) {
        if (!merged.some((m) => m.id === lw.id)) merged.push(lw);
      }
      state.workouts = merged;
      saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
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
    rest: isIso ? 180 : 180,
  };
}

function selectExercise(name) {
  state.activeExercise = name;
  const meta = inferExerciseMeta(name);
  state.activeExerciseType = meta.type;
  setMetricType(meta.metric);

  const restSel = document.getElementById('restPresetSelect');
  if ([90, 120, 180, 210, 240, 300].includes(meta.rest)) {
    restSel.value = String(meta.rest);
  }

  // Precompila l'ultimo carico usato per questo esercizio
  const prev = [...state.workouts].reverse().find((w) => w.exercise === name && w.load);
  if (prev) {
    document.getElementById('loadInput').value = prev.load;
  }

  renderPresetStrip();
  renderActiveExerciseHeader();
}

function getNextSetNumber(exercise, date) {
  return state.workouts.filter((w) => w.date === date && w.exercise === exercise).length + 1;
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

// ==================== ISOMETRIC STOPWATCH ====================
function renderStopwatch() {
  const sec = (state.isoElapsedMs / 1000).toFixed(1);
  const padded = sec.length < 4 ? '0' + sec : sec;
  document.getElementById('stopwatchDisplay').innerHTML = `${padded}<span class="unit">s</span>`;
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
  document.querySelector('.stopwatch-box').classList.add('running');
  document.getElementById('btnIsoStartStop').textContent = '■ STOP';
  playBeep(1040, 0.1, 1);
  state.isoRafId = requestAnimationFrame(tickStopwatch);
}

function stopStopwatch() {
  clearInterval(state.isoPrepTimer);
  state.isoPrepActive = false;
  document.getElementById('prepOverlay').classList.add('hidden');
  state.isoRunning = false;
  cancelAnimationFrame(state.isoRafId);
  document.querySelector('.stopwatch-box').classList.remove('running');
  document.getElementById('btnIsoStartStop').textContent = state.isoElapsedMs > 0 ? '▶ RIPRENDI' : '▶ START TENUTA';
}

function resetStopwatch() {
  stopStopwatch();
  state.isoElapsedMs = 0;
  document.getElementById('btnIsoStartStop').textContent = '▶ START TENUTA';
  renderStopwatch();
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
    overlay.classList.remove('hidden');
    countEl.textContent = String(count);
    document.getElementById('btnIsoStartStop').textContent = '✕ ANNULLA';
    playBeep(660, 0.08, 1);
    state.isoPrepTimer = setInterval(() => {
      count--;
      if (count > 0) {
        countEl.textContent = String(count);
        playBeep(660, 0.08, 1);
      } else {
        clearInterval(state.isoPrepTimer);
        state.isoPrepActive = false;
        overlay.classList.add('hidden');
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
  document.getElementById('restDisplay').textContent = formatSecClock(state.restRemainingSec);
  const pct = state.restTotalSec > 0 ? Math.min(100, (state.restRemainingSec / state.restTotalSec) * 100) : 0;
  document.getElementById('restProgressBar').style.width = `${pct}%`;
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
}

function stopRestTimer(hide = true) {
  clearInterval(state.restInterval);
  state.restInterval = null;
  state.restRunning = false;
  if (hide) document.getElementById('restBanner').classList.add('hidden');
}

// ==================== SAVE & DELETE SET ====================
function saveCurrentSet() {
  let val = 0;
  if (state.metricType === 'sec') {
    if (state.isoRunning) stopStopwatch();
    val = Math.round((state.isoElapsedMs / 1000) * 10) / 10;
    if (val <= 0) {
      showToast('Avvia il cronometro o aggiungi secondi prima di salvare');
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
  renderTodayLog();
  renderRecentHistory();
  startRestTimer(restSec);
  showToast(`Serie #${setEntry.setNumber} salvata (${val}${state.metricType === 'sec' ? 's' : ' reps'}) · Rec ${formatSecClock(restSec)}`);
}

function deleteSet(id) {
  state.workouts = state.workouts.filter((w) => w.id !== id);
  saveJSON(STORAGE_KEYS.WORKOUTS, state.workouts);
  enqueueAndSync('deleteSet', { id });
  renderActiveExerciseHeader();
  renderTodayLog();
  renderRecentHistory();
  showToast('Serie eliminata');
}

function renderTodayLog() {
  const listEl = document.getElementById('todayLogList');
  const todaySets = state.workouts.filter((w) => w.date === state.activeDate);
  document.getElementById('todaySetsCount').textContent = String(todaySets.length);

  if (todaySets.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessuna serie registrata per il ${state.activeDate}.<br/>Scegli una skill sopra e premi Start o +1 Serie.</div>`;
    return;
  }

  // Raggruppa per esercizio mantenendo ordine cronologico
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
        <button type="button" class="log-del" data-del-set="${escapeHtml(s.id)}" title="Elimina serie">✕</button>
      </div>`;
    }
    html += `</div>`;
  }
  listEl.innerHTML = html;
}

function renderRecentHistory() {
  const el = document.getElementById('recentHistoryList');
  const byDate = new Map();
  for (const w of state.workouts) {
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
      const exList = [...new Set(rows.map((r) => r.exercise))].join(', ');
      return `<div class="history-card">
        <strong class="mono">${escapeHtml(d)}</strong> · <span class="accent">${escapeHtml(rows[0].sessionType || 'SA')}</span> · ${rows.length} serie<br/>
        <span class="muted-text">${escapeHtml(exList)}</span>
      </div>`;
    })
    .join('');
}

function repeatLastWorkout() {
  const prevDates = [...new Set(state.workouts.filter((w) => w.date !== state.activeDate).map((w) => w.date))].sort().reverse();
  if (prevDates.length === 0) {
    showToast('Nessun allenamento precedente da ripetere');
    return;
  }
  const lastDate = prevDates[0];
  const lastSets = state.workouts.filter((w) => w.date === lastDate);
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

// ==================== SOCIAL TAB ====================
function renderSocialTab() {
  // Latest & previous check-ins with follower data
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

  // Social Reels List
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
    .map((item, idx) => {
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
  // KPIs
  const plancheSets = state.workouts.filter(
    (w) => w.metricType === 'sec' && /planche/i.test(w.exercise)
  );
  const maxPlanche = plancheSets.length
    ? Math.max(...plancheSets.map((w) => Number(w.value) || 0))
    : 5.0;
  document.getElementById('kpiPlanche').textContent = `${maxPlanche.toFixed(1)}s`;
  document.getElementById('kpiPlancheSub').textContent = plancheSets.length
    ? `${plancheSets.length} serie loggate`
    : 'Baseline Straddle 5.0s';

  const flSets = state.workouts.filter(
    (w) => w.metricType === 'sec' && /front lever|oafl/i.test(w.exercise)
  );
  const maxFL = flSets.length ? Math.max(...flSets.map((w) => Number(w.value) || 0)) : 8.0;
  document.getElementById('kpiFL').textContent = `${maxFL.toFixed(1)}s`;
  document.getElementById('kpiFLSub').textContent = flSets.length
    ? `${flSets.length} serie loggate`
    : 'Baseline Full FL 8.0s';

  const weightedVals = state.workouts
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

  // Health 7d
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const recent = state.workouts.filter((w) => w.date >= cutoff && w.latPain !== '');
  const avgLat = recent.length
    ? recent.reduce((acc, w) => acc + Number(w.latPain || 0), 0) / recent.length
    : 0;
  const latLabel = avgLat <= 1 ? 'Verde' : avgLat <= 2.5 ? 'Attenzione' : 'Stop Carico';
  document.getElementById('healthLat').textContent = `${avgLat.toFixed(1)} / 10 — ${latLabel}`;
  document.getElementById('healthSets').textContent = String(state.workouts.length);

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
  const byDate = new Map();
  for (const w of state.workouts) {
    if (w.metricType === 'sec' && w.exercise.toLowerCase() === skill.toLowerCase()) {
      const cur = byDate.get(w.date) || 0;
      if (Number(w.value) > cur) byDate.set(w.date, Number(w.value));
    }
  }
  const labels = [...byDate.keys()].sort();
  let data = labels.map((d) => byDate.get(d));

  // Se non ci sono ancora dati, mostra baseline di riferimento
  let finalLabels = labels.map((d) => d.slice(5));
  if (finalLabels.length === 0) {
    finalLabels = ['Baseline'];
    data = [skill.includes('Front Lever') ? 8 : skill.includes('Straddle') ? 5 : 2];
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
    const labels = valid.map((c) => c.date ? c.date.slice(5) : c.week);
    state.charts.social = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Instagram',
            data: valid.map((c) => Number(c.followersIG) || null),
            borderColor: '#DC2626',
            tension: 0.3,
            pointRadius: 4,
          },
          {
            label: 'TikTok',
            data: valid.map((c) => Number(c.followersTT) || null),
            borderColor: '#F5F5F5',
            tension: 0.3,
            pointRadius: 4,
          },
          {
            label: 'YouTube',
            data: valid.map((c) => Number(c.subsYT) || null),
            borderColor: '#737373',
            tension: 0.3,
            pointRadius: 3,
          },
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
  const q = document.getElementById('exerciseSearchInput').value.trim().toLowerCase();
  const listEl = document.getElementById('exerciseResultsList');
  const matches = state.exercises
    .filter((ex) => {
      if (state.exerciseTypeFilter !== 'ALL' && ex.type !== state.exerciseTypeFilter) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        (ex.category || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 60);

  if (matches.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun esercizio trovato per "${escapeHtml(q)}".</div>`;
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
  renderTodayLog();
  renderRecentHistory();
  renderSocialTab();
  renderDashboard();
}

// ==================== EVENT WIRING ====================
function initEvents() {
  // Bottom Tab Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      document.getElementById(`tab-${target}`).classList.add('active');
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (target === 'dashboard') renderDashboard();
      if (target === 'social') renderSocialTab();
    });
  });

  // Workout Date & Session Type
  const dateInput = document.getElementById('workoutDate');
  dateInput.value = state.activeDate;
  dateInput.addEventListener('change', () => {
    state.activeDate = dateInput.value || todayISO();
    renderActiveExerciseHeader();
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

  // 1-Tap Presets
  document.getElementById('presetStrip').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-preset]');
    if (chip) selectExercise(chip.dataset.preset);
  });

  // Metric toggle (Sec / Reps)
  document.querySelectorAll('#metricTypeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMetricType(btn.dataset.metric));
  });

  // Stopwatch controls
  document.getElementById('btnIsoStartStop').addEventListener('click', toggleStopwatch);
  document.getElementById('btnIsoSave').addEventListener('click', saveCurrentSet);
  document.getElementById('btnIsoReset').addEventListener('click', resetStopwatch);
  document.querySelectorAll('[data-iso-nudge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const deltaMs = parseFloat(btn.dataset.isoNudge) * 1000;
      state.isoElapsedMs = Math.max(0, state.isoElapsedMs + deltaMs);
      renderStopwatch();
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

  // Wellness tap scales
  const bindScale = (id, onPick) => {
    const el = document.getElementById(id);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-val]');
      if (!b) return;
      el.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      onPick(Number(b.dataset.val));
    });
  };
  bindScale('rpeScale', (v) => (state.rpe = v));
  bindScale('latPainScale', (v) => {
    state.latPain = v;
    document.getElementById('latWarning').classList.toggle('hidden', v < 2);
  });
  bindScale('bicepPainScale', (v) => (state.bicepPain = v));
  bindScale('sleepScale', (v) => {
    state.sleep = v;
    state.prefs.sleep = v;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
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

  // Exercise Search Modal
  document.getElementById('btnOpenExerciseModal').addEventListener('click', () => {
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
    const btn = e.target.closest('[data-pick-ex]');
    if (!btn) return;
    selectExercise(btn.dataset.pickEx);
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
      resEl.textContent = d.ok ? `✓ Connesso a "${d.sheetName}"!` : `Errore: ${d.error}`;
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

  document.getElementById('btnExportBackup').addEventListener('click', () => {
    const blob = new Blob(
      [JSON.stringify({ workouts: state.workouts, social: state.social, checkins: state.checkins }, null, 2)],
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

  // Auto-sync when connection returns
  window.addEventListener('online', () => flushQueue());
}

// ==================== BOOTSTRAP ====================
function init() {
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
