import { CORE_PRESETS, DEFAULT_EXERCISES } from './data/exercises.js';
import { getLang, t as tr, applyI18nDOM } from './i18n.js';

const SUPABASE_URL = 'https://pzzbljlrqkfgnldgqraz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LMAD5b8R48r8s6dTW-E4YA_OUyjwC07';

const PREFS_KEY = 'busasw_prefs_v7';
const PENDING_ADD_FRIEND_KEY = 'busasw_pending_add_friend_v26';
const TUTORIAL_DONE_KEY = 'busasw_tutorial_done_v1';
let sb = null;

// ==================== STATE ====================
const state = {
  user: null,
  profile: null,
  allProfiles: [],
  viewingUserId: null,
  inviteCode: '',
  googleSheetUrl: '',
  peopleMap: new Map(),
  pendingCopyWorkout: null,
  viewingProfileData: null,
  spSelectedStreet: new Set(),
  spSelectedSkills: new Set(),
  swReg: null,

  workouts: [],
  plans: [],
  feedbacks: [],
  exercises: [...DEFAULT_EXERCISES],
  pendingExercises: [],
  combos: [],
  pendingCombos: [],
  friendships: [],
  friendsSubTab: 'friends',
  unreadBySender: {},
  chatFriend: null,
  chatMessages: [],
  chatShareTab: 'combos',
  chatChannel: null,
  prCat: 'static',
  doesFreestyleDraft: null,
  lbCat: 'general',
  lbMetric: 'streak',
  lbData: [],
  pendingPR: null,
  storyDate: null,
  storyPhotoImg: null,
  storyDim: 45,
  comboTab: 'combo',
  comboModalTarget: 'workout', // 'workout' | 'plan'
  todayPlanOpen: false,
  social: [],
  checkins: [],

  prefs: loadJSON(PREFS_KEY, { sleep: 4, prep3s: false, restSec: 180, lang: 'it', reminderTime: '17:00', lastReminderDate: '' }),
  authMode: 'login',

  // UI state
  activeDate: todayISO(),
  planDate: offsetDateISO(1),
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  copySourceDate: null,
  sessionType: 'SA',
  activeExercise: 'Straddle Planche',
  activeExerciseType: 'SA',
  metricType: 'sec',
  rpe: 8,
  latPain: 0,
  bicepPain: 0,
  sleep: 4,
  socialFilter: 'ALL',
  socialChartMode: 'followers',
  exerciseTypeFilter: 'ALL',
  exerciseModalTarget: 'workout',
  newExerciseTarget: 'plan',

  // Isometric Stopwatch
  isoRunning: false,
  isoPrepActive: false,
  isoElapsedMs: 0,
  isoStartTs: 0,
  isoRafId: null,
  isoPrepTimer: null,
  isoCueMode: 'off', // 'off' | 'once' | 'repeat'
  isoCueSec: 5,
  isoCueLastMark: 0,

  // Rest Timer
  restTotalSec: 180,
  restRemainingSec: 0,
  restRunning: false,
  restInterval: null,
  restEndTs: 0,

  // Fullscreen & WakeLock
  fsMode: null,
  wakeLock: null,

  // Charts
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
  } catch {}
}

function offsetDateISO(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayISO() {
  return offsetDateISO(0);
}

function formatSecClock(totalSec) {
  const s = Math.max(0, Math.ceil(totalSec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function formatNum(n) {
  if (n === '' || n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('it-IT', { useGrouping: 'always' });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_AVATAR_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/avatars/`;
let viewLoadSeq = 0;
let chatLoadSeq = 0;
let friendSearchTimer = null;
let friendSearchSeq = 0;
const _busyElements = new WeakSet();

function sanitizeAvatarUrl(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol === 'https:' && u.href.startsWith(ALLOWED_AVATAR_PREFIX)) return u.href;
  } catch {}
  return '';
}

async function withBusy(el, fn) {
  if (el && _busyElements.has(el)) return;
  const btn = el && el.tagName === 'FORM' ? el.querySelector('button[type="submit"], button:not([type])') : el;
  if (el) _busyElements.add(el);
  const prevDisabled = btn ? btn.disabled : false;
  if (btn) btn.disabled = true;
  try {
    return await fn();
  } finally {
    if (btn) btn.disabled = prevDisabled;
    if (el) _busyElements.delete(el);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function currentLang() {
  return getLang(state.prefs);
}

function L(key) {
  return tr(key, currentLang());
}

function getBadgeClass(type) {
  if (type === 'BA') return 'badge-ba';
  if (type === 'FR') return 'badge-fr';
  return 'badge-sa';
}

function refreshExercisesDatalist() {
  const dl = document.getElementById('allExercisesDatalist');
  if (!dl) return;
  dl.innerHTML = state.exercises.map((e) => `<option value="${escapeHtml(e.name)}"></option>`).join('');
}

function setLanguage(lang, notify = false) {
  const clean = lang === 'en' ? 'en' : 'it';
  state.prefs.lang = clean;
  saveJSON(PREFS_KEY, state.prefs);
  applyI18nDOM(clean);
  document.querySelectorAll('[data-lang]').forEach((b) => {
    const active = b.dataset.lang === clean;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  if (state.user) {
    applyRoleAndProfileUI();
    renderAll();
    if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
  }
  if (!document.getElementById('storyModal').classList.contains('hidden')) {
    renderStoryCanvas(false);
  }
  if (notify) showToast(L('lang_saved'));
}

function parseLoadKg(loadStr) {
  if (!loadStr) return null;
  const m = String(loadStr).match(/\+?(\d+(?:[.,]\d+)?)\s*kg/i);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

function isCoach() {
  return Boolean(state.profile && state.profile.role === 'coach');
}

function isViewingOther() {
  return Boolean(isCoach() && state.viewingUserId && state.user && state.viewingUserId !== state.user.id);
}

function getViewedProfile() {
  if (!state.viewingUserId) return state.profile;
  return state.allProfiles.find((p) => p.id === state.viewingUserId) || state.profile;
}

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
  return Boolean(loadStr && /elast|band|assist|loop|gomma/i.test(String(loadStr)));
}

function isStrictFullPlanche(w) {
  return !isSummaryRow(w) && w.metricType === 'sec' && !isAssistedLoad(w.load) && String(w.exercise || '').trim().toLowerCase() === 'full planche';
}

function isStrictFullFrontLever(w) {
  return !isSummaryRow(w) && w.metricType === 'sec' && !isAssistedLoad(w.load) && String(w.exercise || '').trim().toLowerCase() === 'full front lever';
}

let audioCtx = null;
let audioUnlocked = false;
let audioNeedsReset = false;

function getAudioSessionMode() {
  return state.prefs.audioMode === 'ambient' ? 'ambient' : 'playback';
}

function ensureAudioSession() {
  try {
    const mode = getAudioSessionMode();
    if (navigator.audioSession && navigator.audioSession.type !== mode) {
      navigator.audioSession.type = mode;
    }
  } catch {}
}

function resetAudioContext() {
  if (audioCtx) {
    try { audioCtx.close().catch(() => {}); } catch {}
    audioCtx = null;
  }
  audioUnlocked = false;
  audioNeedsReset = false;
}

function unlockAudio() {
  try {
    ensureAudioSession();
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    // iOS WebKit often leaves AudioContext in a silent "zombie" state after backgrounding/interruption:
    // recreating a fresh AudioContext on the next user tap fixes it reliably.
    if (audioCtx && (audioNeedsReset || audioCtx.state === 'closed' || audioCtx.state === 'interrupted')) {
      resetAudioContext();
    }
    if (!audioCtx) audioCtx = new AudioCtor();
    const needsResume = audioCtx.state === 'suspended' || audioCtx.state === 'interrupted';
    if (needsResume) {
      audioCtx.resume().catch(() => {});
    }
    if (!audioUnlocked || needsResume) {
      const buf = audioCtx.createBuffer(1, 1, 22050);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
      audioUnlocked = true;
    }
    return audioCtx;
  } catch {
    return null;
  }
}

['pointerdown', 'touchstart', 'click'].forEach((evt) => {
  window.addEventListener(evt, unlockAudio, { passive: true });
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Flag for clean recreation on next tap when returning from background on iOS
    if (!state.isoRunning && !state.isoPrepActive && !cf.running) {
      audioNeedsReset = true;
    }
  } else {
    ensureAudioSession();
    if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
      audioCtx.resume().catch(() => {});
    }
  }
});
window.addEventListener('pagehide', () => { audioNeedsReset = true; });
window.addEventListener('pageshow', (e) => {
  if (e.persisted) audioNeedsReset = true;
  ensureAudioSession();
});

function getTimerVolume() {
  if (typeof state.prefs.timerVolume === 'number' && !Number.isNaN(state.prefs.timerVolume)) {
    return Math.max(0, Math.min(100, Math.round(state.prefs.timerVolume)));
  }
  return 75;
}

async function playBeep(freq = 880, duration = 0.12, count = 1) {
  try {
    const vol = getTimerVolume();
    if (vol <= 0) {
      if (navigator.vibrate) navigator.vibrate(count > 1 ? [120, 80, 120] : 50);
      return;
    }
    const peakGain = Math.max(0.02, 0.55 * (vol / 100));
    let ctx = unlockAudio();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise((r) => setTimeout(r, 120)),
      ]);
      if (ctx.state !== 'running') {
        resetAudioContext();
        ctx = unlockAudio();
        if (!ctx) return;
      }
    }
    for (let i = 0; i < count; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * (duration + 0.08);
      gain.gain.setValueAtTime(peakGain, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration);
    }
    if (navigator.vibrate) navigator.vibrate(count > 1 ? [120, 80, 120] : 50);
  } catch {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = msg;
    el.classList.remove('hidden', 'toast-hidden');
  });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('toast-hidden'), 2800);
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function hasHealthConsent() {
  return Boolean(state.prefs && state.prefs.healthConsent === true);
}

function getBlockedSet() {
  return new Set(Array.isArray(state.prefs?.blockedUsers) ? state.prefs.blockedUsers : []);
}

function applyHealthConsentUI() {
  const enabled = hasHealthConsent();
  const fields = document.getElementById('healthTelemetryFields');
  if (fields) fields.classList.toggle('hidden', !enabled);
  const toggle = document.getElementById('setHealthConsent');
  if (toggle) toggle.checked = enabled;
}

function setSyncState(text, mode = 'synced') {
  const pill = document.getElementById('btnSync');
  pill.classList.remove('synced', 'pending', 'syncing');
  pill.classList.add(mode);
  document.getElementById('syncLabel').textContent = text;
}

function checkSbError(error) {
  if (error) {
    console.error('Supabase write error:', error?.code || error?.message || 'unknown');
    showToast(L('offline_err'));
    return true;
  }
  return false;
}

// ==================== NOTIFICATIONS ENGINE (v24) ====================
async function sendAppNotification(title, body) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const opts = {
    body: body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: 'sw-tracker-notif',
  };
  try {
    if (state.swReg && state.swReg.showNotification) {
      await state.swReg.showNotification(title, opts);
      return;
    }
    new Notification(title, opts);
  } catch {}
}

function updateNotifButtonUI() {
  const btn = document.getElementById('btnEnableNotifs');
  if (!btn) return;
  if (typeof Notification === 'undefined') {
    btn.textContent = 'N/A';
    btn.disabled = true;
    return;
  }
  if (Notification.permission === 'granted') {
    btn.textContent = L('notif_enabled');
  } else if (Notification.permission === 'denied') {
    btn.textContent = L('notif_denied');
  } else {
    btn.textContent = L('notif_enable');
  }
}

function checkDailyWorkoutReminder() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const today = todayISO();
  if (state.prefs.lastReminderDate === today) return;
  if (isRestDay(today) || getRealWorkouts().some((w) => w.date === today)) return;

  const remTime = state.prefs.reminderTime || '17:00';
  const [hh, mm] = remTime.split(':').map(Number);
  const now = new Date();
  if (now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm)) {
    state.prefs.lastReminderDate = today;
    saveJSON(PREFS_KEY, state.prefs);
    const planToday = getPlanForDate(today);
    const body = planToday.length > 0
      ? `${planToday[0].sessionName || planToday[0].sessionType}: ${planToday.map((p) => p.exercise).slice(0, 3).join(', ')}`
      : L('notif_workout_rem_body');
    sendAppNotification(L('notif_workout_rem_title'), body);
  }
}

function withViewTransition(fn) {
  if (typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
    try {
      document.startViewTransition(() => { fn(); });
      return;
    } catch {}
  }
  fn();
}

function switchTab(target) {
  if (target === 'social' && !isCoach()) target = 'workouts';
  const applySwitch = () => {
    document.querySelectorAll('.nav-btn').forEach((b) => {
      const active = b.dataset.tab === target;
      b.classList.toggle('active', active);
      if (active) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`tab-${target}`).classList.add('active');
    const tabHeadingMap = {
      workouts: 'nav_workouts',
      plan: 'nav_plan',
      friends: 'nav_friends',
      social: 'nav_social',
      dashboard: 'nav_dashboard',
    };
    const h1 = document.getElementById('activeTabHeading');
    if (h1 && tabHeadingMap[target]) {
      h1.dataset.i18n = tabHeadingMap[target];
      h1.textContent = L(tabHeadingMap[target]);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (target === 'dashboard') renderDashboard();
    if (target === 'social') renderSocialTab();
    if (target === 'plan') renderPlannerTab();
    if (target === 'friends') renderFriendsTab();
    if (target === 'workouts') renderTodayPlanRunner();
  };
  withViewTransition(applySwitch);
}

// ==================== SUPABASE DATA LAYER ====================
function mapWorkoutFromDB(r) {
  return {
    id: r.id,
    userId: r.user_id,
    timestamp: r.timestamp,
    date: r.date,
    sessionType: r.session_type || 'SA',
    exercise: r.exercise,
    setNumber: Number(r.set_number) || 1,
    metricType: r.metric_type || 'sec',
    value: Number(r.value) || 0,
    load: r.load || '',
    restSec: Number(r.rest_sec) || 0,
    rpe: r.rpe === null || r.rpe === undefined ? '' : Number(r.rpe),
    latPain: r.pain_1 === null || r.pain_1 === undefined ? '' : Number(r.pain_1),
    bicepPain: r.pain_2 === null || r.pain_2 === undefined ? '' : Number(r.pain_2),
    sleep: r.sleep === null || r.sleep === undefined ? '' : Number(r.sleep),
    notes: r.notes || '',
  };
}

function mapPlanFromDB(r) {
  return {
    id: r.id,
    userId: r.user_id,
    date: r.date,
    sessionName: r.session_name || '',
    sessionType: r.session_type || 'SA',
    order: Number(r.sort_order) || 1,
    exercise: r.exercise,
    targetSets: Number(r.target_sets) || 4,
    metricType: r.metric_type || 'sec',
    targetValue: r.target_value || '',
    load: r.load || '',
    restSec: Number(r.rest_sec) || 180,
    notes: r.notes || '',
    completed: Boolean(r.completed),
    assignedByCoach: Boolean(r.assigned_by_coach),
  };
}

function mapSocialFromDB(r) {
  return {
    id: r.id,
    week: r.week || '',
    format: r.format || 'Short (IG+TT+YTS)',
    pillar: r.pillar || '',
    title: r.title || '',
    structure: r.structure || '',
    status: r.status || 'Da girare',
    viewsIG: r.views_ig ?? '',
    viewsTT: r.views_tt ?? '',
    viewsYT: r.views_yt ?? '',
    notes: r.notes || '',
    publishDate: r.publish_date || '',
    watchTime: r.watch_time || '',
    likesSaves: r.likes_saves || '',
  };
}

function mapCheckInFromDB(r) {
  return {
    id: r.id,
    week: r.week || '',
    date: r.date || '',
    weight: r.weight ?? '',
    latPainMax: r.lat_pain_max || '',
    bicepPainMax: r.bicep_pain_max || '',
    plancheStatus: r.planche_status || '',
    hspuStatus: r.hspu_status || '',
    frontLeverStatus: r.front_lever_status || '',
    followersIG: r.followers_ig ?? '',
    followersTT: r.followers_tt ?? '',
    subsYT: r.subs_yt ?? '',
    notes: r.notes || '',
  };
}

async function loadUserData(silent = false) {
  if (!state.user || !sb) return;
  setSyncState('Sync...', 'syncing');
  try {
    // 1. Profile
    const { data: prof, error: pErr } = await sb.from('profiles').select('*').eq('id', state.user.id).single();
    if (pErr) throw pErr;
    state.profile = prof;
    if (!state.viewingUserId) state.viewingUserId = state.user.id;

    // 2. Coach extras: all profiles, pending exercises, invite code, social & checkins
    if (isCoach()) {
      const [profsRes, cfgRes, socRes, chkRes] = await Promise.all([
        sb.from('profiles').select('*').order('created_at', { ascending: true }),
        sb.from('app_config').select('*'),
        sb.from('social_posts').select('*').order('created_at', { ascending: false }),
        sb.from('checkins').select('*').order('date', { ascending: true }),
      ]);
      state.allProfiles = profsRes.data || [prof];
      const inv = (cfgRes.data || []).find((c) => c.key === 'invite_code');
      if (inv) state.inviteCode = inv.value;
      const gsUrl = (cfgRes.data || []).find((c) => c.key === 'google_sheet_url');
      if (gsUrl) state.googleSheetUrl = gsUrl.value;
      state.social = (socRes.data || []).map(mapSocialFromDB);
      state.checkins = (chkRes.data || []).map(mapCheckInFromDB);
    } else {
      state.allProfiles = [prof];
      state.viewingUserId = state.user.id;
    }

    // 3. Exercises (global + own private + pending for coach)
    const { data: exRows } = await sb.from('exercises').select('*').order('name', { ascending: true }).limit(500);
    if (exRows && exRows.length > 0) {
      state.pendingExercises = isCoach() ? exRows.filter((e) => e.status === 'pending') : [];
      const visibleEx = exRows.filter(
        (e) => e.is_global || e.created_by === state.user.id
      );
      state.exercises = visibleEx.map((e) => ({
        id: e.id,
        name: e.name,
        category: e.category || 'Altro',
        type: e.type || 'SA',
        level: e.level || 'Intermedio',
        isGlobal: e.is_global,
        status: e.status,
      }));
    }

    // 3b. Combos & Endurance Circuits + Friendships + Unread Chat Counts + People Cache
    const [ccRes, frRes, unreadRes, pplRes] = await Promise.all([
      sb.from('combos_circuits').select('*').order('created_at', { ascending: false }),
      sb.from('friendships').select('*'),
      sb.from('friend_messages').select('sender_id').eq('receiver_id', state.user.id).is('read_at', null),
      sb.rpc('search_athletes', { p_query: '' }),
    ]);
    const allCC = ccRes.data || [];
    state.pendingCombos = isCoach() ? allCC.filter((c) => c.status === 'pending') : [];
    state.combos = allCC.filter((c) => c.is_global || c.created_by === state.user.id);
    state.friendships = frRes.data || [];
    state.peopleMap = new Map((pplRes.data || []).map((p) => [p.id, p]));
    const unreadMap = {};
    for (const row of unreadRes.data || []) {
      unreadMap[row.sender_id] = (unreadMap[row.sender_id] || 0) + 1;
    }
    state.unreadBySender = unreadMap;
    subscribeChatRealtime();
    await processPendingFriendInvite();

    // 4. Workouts, Plans & Coach Feedback for currently viewed user
    await loadViewedUserRecords();

    applyRoleAndProfileUI();
    renderAll();
    checkDailyWorkoutReminder();
    maybeShowFirstTimeTutorial();
    requestPersistentStorageOnce();
    updateOfflineSyncPill();
    if (navigator.onLine) flushOfflineQueue();
    handleAppShortcut();
    handlePendingDeepLink();
    syncPushToggleUI();
    setSyncState('Cloud ✓', 'synced');
    if (!silent) showToast(L('synced_toast'));
  } catch (err) {
    console.error('loadUserData error:', err?.code || err?.message || 'unknown');
    setSyncState('Errore', 'pending');
    if (!silent) showToast('Errore caricamento dati');
  }
}

async function loadViewedUserRecords() {
  if (!state.user) return;
  const seq = ++viewLoadSeq;
  const targetId = state.viewingUserId || state.user.id;
  const [wRes, plRes, fbRes] = await Promise.all([
    sb.from('workouts').select('*').eq('user_id', targetId).order('timestamp', { ascending: true }).limit(1000),
    sb.from('plans').select('*').eq('user_id', targetId).order('sort_order', { ascending: true }).limit(1000),
    sb.from('coach_feedback').select('*').eq('athlete_id', targetId).limit(500),
  ]);
  if (seq !== viewLoadSeq || !state.user || (state.viewingUserId || state.user.id) !== targetId) return;
  state.workouts = (wRes.data || []).map(mapWorkoutFromDB);
  state.plans = (plRes.data || []).map(mapPlanFromDB);
  state.feedbacks = fbRes.data || [];
}

function applyRoleAndProfileUI() {
  const coach = isCoach();
  const viewed = getViewedProfile() || state.profile;
  const roleTag = document.getElementById('userRoleTag');
  if (roleTag) {
    roleTag.textContent = coach ? 'COACH' : L('role_athlete');
    roleTag.classList.toggle('hidden', !coach);
  }
  document.getElementById('coachBar').classList.toggle('hidden', !coach);
  document.getElementById('navSocialBtn').classList.toggle('hidden', !coach);
  document.getElementById('bottomNav').classList.remove('nav-3');
  document.getElementById('bottomNav').classList.toggle('nav-5', coach);
  document.getElementById('socialChartCard').classList.toggle('hidden', !coach);
  document.getElementById('coachSheetTools').classList.toggle('hidden', !coach);

  // Pain labels customized per user
  const en = currentLang() === 'en';
  const rawLabels = Array.isArray(viewed && viewed.pain_labels) && viewed.pain_labels.length >= 2
    ? viewed.pain_labels
    : ['Fastidio / Dolore', 'Spalla / Gomito'];
  const trPainDefault = (lbl) => {
    if (!en) return lbl;
    const low = String(lbl).trim().toLowerCase();
    if (low === 'fastidio / dolore') return 'Discomfort / Pain';
    if (low === 'spalla / gomito') return 'Shoulder / Elbow';
    if (low === 'dolore 1') return 'Pain 1';
    if (low === 'dolore 2') return 'Pain 2';
    return lbl;
  };
  const labels = [trPainDefault(rawLabels[0]), trPainDefault(rawLabels[1])];
  document.getElementById('pain1Label').textContent = `${String(labels[0]).toUpperCase()} (0-10)`;
  document.getElementById('pain2Label').textContent = `${String(labels[1]).toUpperCase()} (0-10)`;
  document.getElementById('healthPainLabel').textContent = `${String(labels[0]).toUpperCase()} (${en ? '7D' : '7GG'})`;

  // Coach Athlete Selector
  if (coach) {
    const sel = document.getElementById('coachAthleteSelect');
    sel.innerHTML = state.allProfiles
      .map((p) => {
        const label = p.id === state.user.id ? `${p.display_name} (Io)` : p.display_name;
        return `<option value="${escapeHtml(p.id)}" ${p.id === state.viewingUserId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('');

    const pendingTotal = state.pendingExercises.length + state.pendingCombos.length;
    const badge = document.getElementById('pendingExBadge');
    badge.textContent = String(pendingTotal);
    badge.classList.toggle('hidden', pendingTotal === 0);
    const dPend = document.getElementById('drawerPendingBadge');
    if (dPend) {
      dPend.textContent = String(pendingTotal);
      dPend.classList.toggle('hidden', pendingTotal === 0);
    }
  }

  // Drawer profile & notification dot (friend requests + unread chat messages)
  const incomingReqs = state.friendships.filter((f) => f.addressee_id === state.user.id && f.status === 'pending');
  const unreadTotal = Object.values(state.unreadBySender || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const friendNotifs = incomingReqs.length + unreadTotal;
  const frBadge = document.getElementById('friendReqBadge');
  if (frBadge) {
    frBadge.textContent = String(friendNotifs);
    frBadge.classList.toggle('hidden', friendNotifs === 0);
  }
  const navFrDot = document.getElementById('navFriendDot');
  if (navFrDot) {
    navFrDot.textContent = String(friendNotifs);
    navFrDot.classList.toggle('hidden', friendNotifs === 0);
  }
  updateAppBadgeCount(friendNotifs);

  const pendingCoach = isCoach() ? state.pendingExercises.length + state.pendingCombos.length : 0;
  const totalNotifs = friendNotifs + pendingCoach;
  const drawerDot = document.getElementById('drawerNotifDot');
  if (drawerDot) {
    drawerDot.textContent = String(totalNotifs);
    drawerDot.classList.toggle('hidden', totalNotifs === 0);
  }
  const drawerCoachBtn = document.getElementById('btnDrawerCoach');
  if (drawerCoachBtn) drawerCoachBtn.classList.toggle('hidden', !isCoach());
  const dName = document.getElementById('drawerUserName');
  if (dName && state.profile) dName.textContent = state.profile.display_name || 'Atleta';
  const topName = document.getElementById('topUserName');
  if (topName && (viewed || state.profile)) {
    const nm = (viewed && viewed.display_name) || (state.profile && state.profile.display_name) || 'SW Tracker';
    topName.textContent = isViewingOther() ? nm : `${nm}`;
  }
  const dRank = document.getElementById('drawerRankBadge');
  if (dRank && state.profile) dRank.textContent = `${L('pr_level_prefix')} ${computeAthleteRank(state.profile.prs || {})}`;
  if (state.profile) {
    renderAvatarSlot(
      document.getElementById('drawerAvatarImg'),
      document.getElementById('drawerAvatarInitials'),
      state.profile.avatar_url,
      state.profile.display_name
    );
  }

  // Coach viewing another athlete notice
  const viewingOther = isViewingOther();
  document.getElementById('coachViewingNotice').classList.toggle('hidden', !viewingOther);
  if (viewingOther && viewed) {
    document.getElementById('coachViewingName').textContent = viewed.display_name;
  }
}

// ==================== GOOGLE SHEET IMPORT & BACKUP (COACH ONLY) ====================
async function importFromGoogleSheet(silent = false) {
  if (!isCoach() || !state.googleSheetUrl) return;
  setSyncState('Import...', 'syncing');
  try {
    const res = await fetch(`${state.googleSheetUrl}?action=syncAll`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Errore Apps Script');

    let count = 0;
    if (Array.isArray(data.workouts) && data.workouts.length > 0) {
      const rows = data.workouts.map((w) => ({
        id: String(w.id),
        user_id: state.user.id,
        timestamp: w.timestamp || new Date().toISOString(),
        date: w.date || todayISO(),
        session_type: w.sessionType || 'SA',
        exercise: w.exercise || '',
        set_number: Number(w.setNumber) || 1,
        metric_type: w.metricType || 'sec',
        value: Number(w.value) || 0,
        load: w.load || '',
        rest_sec: Number(w.restSec) || 0,
        rpe: w.rpe === '' ? null : Number(w.rpe),
        pain_1: w.latPain === '' ? null : Number(w.latPain),
        pain_2: w.bicepPain === '' ? null : Number(w.bicepPain),
        sleep: w.sleep === '' ? null : Number(w.sleep),
        notes: w.notes || '',
      }));
      await sb.from('workouts').upsert(rows, { onConflict: 'id' });
      count += rows.length;
    }

    if (Array.isArray(data.plans) && data.plans.length > 0) {
      const pRows = data.plans.map((p) => ({
        id: String(p.id),
        user_id: state.user.id,
        date: p.date || todayISO(),
        session_name: p.sessionName || '',
        session_type: p.sessionType || 'SA',
        sort_order: Number(p.order) || 1,
        exercise: p.exercise || '',
        target_sets: Number(p.targetSets) || 4,
        metric_type: p.metricType || 'sec',
        target_value: String(p.targetValue || ''),
        load: p.load || '',
        rest_sec: Number(p.restSec) || 180,
        notes: p.notes || '',
        completed: Boolean(p.completed),
        assigned_by_coach: false,
      }));
      await sb.from('plans').upsert(pRows, { onConflict: 'id' });
      count += pRows.length;
    }

    if (Array.isArray(data.social) && data.social.length > 0) {
      const sRows = data.social.map((s, idx) => ({
        id: `soc_sheet_${s._row || idx + 2}`,
        week: s.week || '',
        format: s.format || 'Short (IG+TT+YTS)',
        pillar: s.pillar || '',
        title: s.title || '',
        structure: s.structure || '',
        status: s.status || 'Da girare',
        views_ig: s.viewsIG === '' ? null : Number(s.viewsIG),
        views_tt: s.viewsTT === '' ? null : Number(s.viewsTT),
        views_yt: s.viewsYT === '' ? null : Number(s.viewsYT),
        notes: s.notes || '',
        publish_date: s.publishDate || '',
        watch_time: s.watchTime || '',
        likes_saves: s.likesSaves || '',
      }));
      await sb.from('social_posts').upsert(sRows, { onConflict: 'id' });
    }

    if (Array.isArray(data.checkins) && data.checkins.length > 0) {
      const cRows = data.checkins.map((c, idx) => ({
        id: `chk_sheet_${c._row || idx + 2}`,
        week: c.week || '',
        date: c.date || todayISO(),
        weight: c.weight === '' ? null : Number(c.weight),
        lat_pain_max: String(c.latPainMax || ''),
        bicep_pain_max: String(c.bicepPainMax || ''),
        planche_status: c.plancheStatus || '',
        hspu_status: c.hspuStatus || '',
        front_lever_status: c.frontLeverStatus || '',
        followers_ig: c.followersIG === '' ? null : Number(c.followersIG),
        followers_tt: c.followersTT === '' ? null : Number(c.followersTT),
        subs_yt: c.subsYT === '' ? null : Number(c.subsYT),
        notes: c.notes || '',
      }));
      await sb.from('checkins').upsert(cRows, { onConflict: 'id' });
    }

    await loadViewedUserRecords();
    const [socRes, chkRes] = await Promise.all([
      sb.from('social_posts').select('*').order('created_at', { ascending: false }),
      sb.from('checkins').select('*').order('date', { ascending: true }),
    ]);
    state.social = (socRes.data || []).map(mapSocialFromDB);
    state.checkins = (chkRes.data || []).map(mapCheckInFromDB);
    renderAll();
    setSyncState('Cloud ✓', 'synced');
    if (!silent) showToast(`Importati dati dal Google Sheet (${count} record) ✓`);
  } catch (err) {
    console.error('Import Sheet error:', err?.code || err?.message || 'unknown');
    setSyncState('Cloud ✓', 'synced');
    if (!silent) showToast('Errore import Google Sheet');
  }
}

async function backupToGoogleSheet() {
  if (!isCoach() || !sb) return;
  const en = currentLang() === 'en';
  setSyncState('Backup...', 'syncing');
  try {
    const { data, error } = await sb.functions.invoke('backup-to-sheet', { body: {} });
    if (error || !data?.ok) {
      throw new Error(error?.message || data?.error || 'Backup failed');
    }
    setSyncState('Cloud ✓', 'synced');
    const wCount = Number(data.workoutsBackedUp) || 0;
    const pCount = Number(data.plansBackedUp) || 0;
    showToast(
      en
        ? `Google Sheet backup complete (${wCount} sets, ${pCount} plans) ✓`
        : `Backup su Google Sheet completato (${wCount} serie, ${pCount} piani) ✓`,
    );
  } catch (err) {
    console.error('Backup Sheet error:', err?.message || 'unknown');
    setSyncState('Cloud ✓', 'synced');
    showToast(en ? 'Google Sheet backup error' : 'Errore backup Google Sheet');
  }
}

// ==================== WELLNESS SLIDERS ====================
const SLEEP_LABELS_IT = { 1: '1/5 · Pessimo', 2: '2/5 · Scarso', 3: '3/5 · Ok', 4: '4/5 · Bene', 5: '5/5 · Top' };
const SLEEP_LABELS_EN = { 1: '1/5 · Awful', 2: '2/5 · Poor', 3: '3/5 · Ok', 4: '4/5 · Good', 5: '5/5 · Great' };

function rpeLabel(v) {
  const en = currentLang() === 'en';
  if (v <= 3) return `${v}/10 · ${en ? 'Very easy' : 'Molto facile'}`;
  if (v <= 5) return `${v}/10 · ${en ? 'Light' : 'Leggero'}`;
  if (v <= 6) return `${v}/10 · ${en ? 'Moderate' : 'Medio'}`;
  if (v <= 8) return `${v}/10 · ${en ? 'Hard' : 'Duro'}`;
  if (v === 9) return `9/10 · ${en ? 'Near max' : 'Quasi max'}`;
  return `10/10 · ${en ? 'Max effort' : 'Massimale'}`;
}

function painMeta(v) {
  const en = currentLang() === 'en';
  if (v === 0) return { text: `0/10 · ${en ? 'No pain' : 'Nessun dolore'}`, cls: 'green' };
  if (v === 1) return { text: `1/10 · ${en ? 'Mild discomfort' : 'Lieve fastidio'}`, cls: 'green' };
  if (v <= 3) return { text: `${v}/10 · ${en ? 'Caution' : 'Attenzione'}`, cls: 'amber' };
  return { text: `${v}/10 · ${en ? 'Sharp pain / Stop' : 'Fitta / Stop'}`, cls: 'red' };
}

function updateWellnessBadges() {
  const en = currentLang() === 'en';
  const rpeEl = document.getElementById('rpeBadge');
  const rpeTxt = rpeLabel(state.rpe);
  rpeEl.textContent = rpeTxt;
  rpeEl.className = `val-badge mono ${state.rpe >= 9 ? 'red' : state.rpe >= 7 ? 'amber' : ''}`;
  document.getElementById('rpeSlider')?.setAttribute('aria-valuetext', rpeTxt);

  const latM = painMeta(state.latPain);
  const latEl = document.getElementById('latBadge');
  latEl.textContent = latM.text;
  latEl.className = `val-badge mono ${latM.cls}`;
  document.getElementById('latSlider')?.setAttribute('aria-valuetext', latM.text);
  document.getElementById('latWarning').classList.toggle('hidden', state.latPain < 2);

  const bicM = painMeta(state.bicepPain);
  const bicEl = document.getElementById('bicepBadge');
  bicEl.textContent = state.bicepPain === 0 ? '0/10 · OK' : bicM.text;
  bicEl.className = `val-badge mono ${bicM.cls}`;
  document.getElementById('bicepSlider')?.setAttribute('aria-valuetext', bicEl.textContent);

  const slEl = document.getElementById('sleepBadge');
  const slMap = en ? SLEEP_LABELS_EN : SLEEP_LABELS_IT;
  slEl.textContent = slMap[state.sleep] || `${state.sleep}/5`;
  slEl.className = `val-badge mono ${state.sleep >= 4 ? 'green' : state.sleep === 3 ? '' : state.sleep === 2 ? 'amber' : 'red'}`;
  document.getElementById('sleepSlider')?.setAttribute('aria-valuetext', slEl.textContent);
}

// ==================== WORKOUT LOGIC & PINNED 1-TAP ====================
function getPinnedExerciseNames() {
  const prof = getViewedProfile() || state.profile;
  if (prof && Array.isArray(prof.pinned_exercises)) {
    return prof.pinned_exercises;
  }
  return CORE_PRESETS.map((p) => p.name);
}

async function togglePinExercise(name) {
  if (!state.profile || isViewingOther()) return;
  let pins = [...getPinnedExerciseNames()];
  const idx = pins.findIndex((p) => p.toLowerCase() === name.toLowerCase());
  const added = idx === -1;
  if (!added) {
    pins.splice(idx, 1);
    showToast(`"${name}" rimosso dai 1-Tap`);
  } else {
    pins.unshift(name);
    showToast(`★ "${name}" aggiunto ai 1-Tap!`);
  }
  state.profile.pinned_exercises = pins;
  const viewedProf = getViewedProfile();
  if (viewedProf && viewedProf !== state.profile) {
    viewedProf.pinned_exercises = pins;
  }
  const apSelf = state.allProfiles.find((p) => state.user && p.id === state.user.id);
  if (apSelf && apSelf !== state.profile) {
    apSelf.pinned_exercises = pins;
  }
  renderPresetStrip();
  if (added) {
    const strip = document.getElementById('presetStrip');
    if (strip) strip.scrollLeft = 0;
  }
  renderExerciseSearchResults();
  if (!document.getElementById('comboModal')?.classList.contains('hidden')) renderComboModal();
  const { error } = await sb.from('profiles').update({ pinned_exercises: pins }).eq('id', state.user.id);
  checkSbError(error);
}

function findComboByPinName(name) {
  if (!name) return null;
  const isCombo = name.startsWith('[COMBO] ');
  const isCircuit = name.startsWith('[CIRCUITO] ');
  if (!isCombo && !isCircuit) return null;
  const clean = name.replace(/^\[(COMBO|CIRCUITO)\]\s*/i, '').trim().toLowerCase();
  const kind = isCombo ? 'combo' : 'circuit';
  return state.combos.find((c) => c.kind === kind && c.name.toLowerCase() === clean) || null;
}

function inferExerciseMeta(name) {
  if (name.startsWith('[COMBO] ') || name.startsWith('[CIRCUITO] ')) {
    const c = findComboByPinName(name);
    return { type: name.startsWith('[COMBO] ') ? 'COMBO' : 'CIRCUITO', metric: 'reps', rest: (c && Number(c.rest_between_sec)) || 180 };
  }
  const preset = CORE_PRESETS.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (preset) return { type: preset.type, metric: preset.metric, rest: preset.defaultRest };
  const dbEx = state.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  const lower = name.toLowerCase();
  const isIso =
    (dbEx && dbEx.type === 'SA' && !lower.includes('press') && !lower.includes('raise') && !lower.includes('pull')) ||
    /planche|front lever|back lever|handstand|maltese|victorian|flag|iron cross|l-sit|v-sit|hold/.test(lower);
  return { type: dbEx ? dbEx.type || 'SA' : 'SA', metric: isIso ? 'sec' : 'reps', rest: 180 };
}

function selectExercise(name, overrides = null) {
  if (!overrides && (name.startsWith('[COMBO] ') || name.startsWith('[CIRCUITO] '))) {
    const c = findComboByPinName(name);
    if (c) {
      const stepsTxt = (c.steps || []).map(formatComboStep).join(c.kind === 'combo' ? ' → ' : ' · ');
      overrides = {
        metricType: 'reps',
        load: c.kind === 'circuit' ? `${c.rounds || 1} giri · Rec ${c.rest_between_sec || 0}s` : 'Combo',
        notes: stepsTxt,
      };
    }
  }
  state.activeExercise = name;
  const meta = inferExerciseMeta(name);
  state.activeExerciseType = meta.type;
  const reqMetric = overrides && overrides.metricType;
  setMetricType(reqMetric === 'sec' || reqMetric === 'reps' ? reqMetric : meta.metric);

  const restVal = (overrides && overrides.restSec) || meta.rest;
  const restSel = document.getElementById('restPresetSelect');
  if ([90, 120, 180, 210, 240, 300].includes(Number(restVal))) restSel.value = String(restVal);

  if (overrides && overrides.load !== undefined) {
    document.getElementById('loadInput').value = overrides.load;
  } else {
    const prev = [...getRealWorkouts()].reverse().find((w) => w.exercise === name && w.load);
    if (prev) document.getElementById('loadInput').value = prev.load;
  }

  document.getElementById('setNotesInput').placeholder =
    reqMetric === 'max'
      ? (overrides && overrides.notes ? `MAX · ${overrides.notes}` : (currentLang() === 'en' ? 'MAX — log actual sec or reps after set' : 'MAX — segna sec o reps effettive a fine serie'))
      : (overrides && overrides.notes ? `Focus: ${overrides.notes}` : (currentLang() === 'en' ? 'Quick notes / feelings / clip ok...' : 'Note rapide / sensazioni / clip ok...'));

  if (overrides && overrides.targetValue && (reqMetric === 'sec' || (reqMetric !== 'reps' && meta.metric === 'sec'))) {
    const parsedTarget = parseFloat(String(overrides.targetValue).replace(',', '.'));
    if (!Number.isNaN(parsedTarget) && parsedTarget > 0) {
      setIsoCueSec(Math.round(parsedTarget));
    }
  }

  renderPresetStrip();
  renderActiveExerciseHeader();
  renderTodayPlanRunner();
  const cfBtn = document.getElementById('btnOpenComboFlow');
  if (cfBtn) cfBtn.classList.toggle('hidden', !findActiveComboForFlow());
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
  typeEl.className = getBadgeClass(state.activeExerciseType);
  const setWord = currentLang() === 'en' ? 'SET' : 'SERIE';
  document.getElementById('activeSetBadge').textContent = `${setWord} #${getNextSetNumber(state.activeExercise, state.activeDate)}`;
}

function formatPresetChipLabel(name) {
  const preset = CORE_PRESETS.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (preset) return preset.short;
  if (name.startsWith('[COMBO] ')) {
    const clean = name.slice(8).trim();
    return `⚡ ${clean.length > 13 ? clean.slice(0, 12) + '…' : clean}`;
  }
  if (name.startsWith('[CIRCUITO] ')) {
    const clean = name.slice(11).trim();
    return `🔁 ${clean.length > 13 ? clean.slice(0, 12) + '…' : clean}`;
  }
  return name.length > 16 ? name.slice(0, 15) + '…' : name;
}

function renderPresetStrip() {
  const wrap = document.getElementById('presetStrip');
  const dotsWrap = document.getElementById('presetDots');
  const pins = getPinnedExerciseNames();
  const pageSize = 6;
  const pages = [];
  for (let i = 0; i < pins.length; i += pageSize) {
    pages.push(pins.slice(i, i + pageSize));
  }
  if (pages.length === 0) pages.push([]);

  wrap.innerHTML = pages
    .map((pagePins) => {
      const chips = pagePins
        .map((name) => {
          const meta = inferExerciseMeta(name);
          const shortName = formatPresetChipLabel(name);
          const active = name.toLowerCase() === state.activeExercise.toLowerCase() ? 'active' : '';
          return `<button type="button" class="preset-chip ${active}" data-preset="${escapeHtml(name)}" title="${escapeHtml(name)}">
            <span>${escapeHtml(shortName)}</span>
            <span class="tag-mini">${escapeHtml(meta.type)}</span>
          </button>`;
        })
        .join('');
      return `<div class="preset-page">${chips}</div>`;
    })
    .join('');

  if (dotsWrap) {
    if (pages.length > 1) {
      dotsWrap.classList.remove('hidden');
      dotsWrap.innerHTML = pages
        .map((_, idx) => `<button type="button" class="preset-dot ${idx === 0 ? 'active' : ''}" data-preset-page="${idx}" aria-label="${escapeHtml(L('a11y_page_prefix'))} ${idx + 1}"></button>`)
        .join('');
    } else {
      dotsWrap.classList.add('hidden');
      dotsWrap.innerHTML = '';
    }
  }
  document.getElementById('dbCount').textContent = String(state.exercises.length);
}

// ==================== STOPWATCH + FULLSCREEN + REST ====================
async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !state.wakeLock) {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => (state.wakeLock = null));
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

function getPrepSeconds() {
  if (typeof state.prefs.prepSec === 'number' && !Number.isNaN(state.prefs.prepSec)) {
    return Math.max(0, Math.min(30, Math.round(state.prefs.prepSec)));
  }
  return state.prefs.prep3s ? 3 : 0;
}

function setPrepSeconds(sec) {
  const clean = Math.max(0, Math.min(30, Math.round(Number(sec) || 0)));
  state.prefs.prepSec = clean;
  state.prefs.prep3s = clean > 0;
  saveJSON(PREFS_KEY, state.prefs);
  syncPrepConfigUI();
}

function syncPrepConfigUI() {
  const sec = getPrepSeconds();
  const chk = document.getElementById('chkPrep3s');
  if (chk) chk.checked = sec > 0;
  const isoPrep = document.getElementById('isoPrepInput');
  if (isoPrep && document.activeElement !== isoPrep) isoPrep.value = String(sec);
  const valLbl = document.getElementById('fsPrepValLabel');
  if (valLbl) valLbl.textContent = `${sec}s`;
  const prepPillVal = document.getElementById('prepPillVal');
  if (prepPillVal) prepPillVal.textContent = `${sec} s`;
  const prepDot = document.getElementById('prepStatusDot');
  if (prepDot) prepDot.classList.toggle('active', sec > 0);
  const cfVal = document.getElementById('cfPrepVal');
  if (cfVal) cfVal.textContent = `${sec}s`;
  document.querySelectorAll('#fsPrepPills [data-fs-prep]').forEach((p) => {
    p.classList.toggle('active', Number(p.dataset.fsPrep) === sec);
  });
}

// ==================== COMBO FLOW RUNNER (v37) ====================
const cf = {
  active: false,
  running: false,
  prepping: false,
  finished: false,
  item: null,
  mode: 'tap', // 'tap' | 'auto'
  secPerRep: 2,
  rounds: 1,
  roundIdx: 0,
  stepIdx: 0,
  voice: true,
  stepEndTs: 0,
  stepDurationMs: 0,
  rafId: null,
  prepTimer: null,
  bgTimer: null,
};

function findActiveComboForFlow() {
  const name = String(state.activeExercise || '').trim();
  if (!/^\[(COMBO|CIRCUITO)\]\s+/i.test(name)) return null;
  const clean = name.replace(/^\[(COMBO|CIRCUITO)\]\s+/i, '').trim().toLowerCase();
  const found = (state.combos || []).find((c) => String(c.name || '').trim().toLowerCase() === clean);
  if (found && Array.isArray(found.steps) && found.steps.length > 0) return found;
  const ph = String(document.getElementById('setNotesInput')?.placeholder || '').replace(/^Focus:\s*/i, '');
  const parts = ph.split(/→|·/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 0) {
    const steps = parts.map((p) => {
      const mSec = p.match(/^(\d+(?:\.\d+)?)s\s+(.+)$/i);
      if (mSec) return { value: Number(mSec[1]), metric: 'sec', exercise: mSec[2].trim() };
      const mMax = p.match(/^MAX\s+(.+)$/i);
      if (mMax) return { value: 'MAX', metric: 'max', exercise: mMax[1].trim() };
      const mRep = p.match(/^(\d+(?:\.\d+)?)\s+(.+)$/i);
      if (mRep) return { value: Number(mRep[1]), metric: 'reps', exercise: mRep[2].trim() };
      return { value: 1, metric: 'reps', exercise: p };
    });
    return { name: name.replace(/^\[(COMBO|CIRCUITO)\]\s+/i, ''), kind: 'combo', steps };
  }
  return null;
}

let cachedVoices = [];
function refreshTtsVoices() {
  try {
    if ('speechSynthesis' in window) cachedVoices = window.speechSynthesis.getVoices() || [];
  } catch {}
}
if ('speechSynthesis' in window) {
  refreshTtsVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshTtsVoices);
}

function pickBestVoice(langCode) {
  if (!cachedVoices.length) refreshTtsVoices();
  const short = langCode.slice(0, 2).toLowerCase();
  const pool = cachedVoices.filter((v) => (v.lang || '').toLowerCase().startsWith(short));
  if (!pool.length) return null;
  const score = (v) => {
    const n = `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();
    let s = 0;
    if (/premium|enhanced|natural|neural|online/.test(n)) s += 50;
    if (/siri|federica|luca|paola|google|microsoft|ava|samantha/.test(n)) s += 25;
    if (/compact|eloquence|espeak|fred|albert|bad|bells|boing|bubbles|cellos|deranged|good|hysterical|junior|kathy|organ|princess|ralph|trinoids|whisper|zarvox/.test(n)) s -= 60;
    if (!v.localService) s += 15;
    if ((v.lang || '').toLowerCase() === langCode.toLowerCase()) s += 10;
    return s;
  };
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

function speakComboCue(text) {
  if (!cf.voice || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const langCode = currentLang() === 'en' ? 'en-US' : 'it-IT';
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langCode;
    const best = pickBestVoice(langCode);
    if (best) u.voice = best;
    u.rate = 1.0;
    u.pitch = 1.0;
    window.speechSynthesis.speak(u);
  } catch {}
}

function openComboFlow() {
  const item = findActiveComboForFlow();
  if (!item) return;
  cf.item = item;
  cf.active = true;
  cf.rounds = Math.max(1, Number(document.getElementById('repsInput').value) || 1);
  resetComboFlow();
  syncPrepConfigUI();
  document.body.style.overflow = 'hidden';
  document.getElementById('comboFlowOverlay').classList.remove('hidden');
  pushOverlayFocus('comboFlowOverlay', closeComboFlow);
}

function closeComboFlow() {
  stopComboFlow(false);
  cf.active = false;
  document.getElementById('comboFlowOverlay').classList.add('hidden');
  document.body.style.overflow = '';
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  popOverlayFocus('comboFlowOverlay');
}

function renderComboFlowUI() {
  if (!cf.item) return;
  const ov = document.getElementById('comboFlowOverlay');
  ov.classList.toggle('running', cf.running);
  ov.classList.toggle('prepping', cf.prepping);

  document.getElementById('cfTitle').textContent = cf.item.name;
  document.getElementById('cfRoundBadge').textContent = `ROUND ${Math.min(cf.roundIdx + 1, cf.rounds)} / ${cf.rounds}`;

  const steps = cf.item.steps || [];
  document.getElementById('cfStepStrip').innerHTML = steps
    .map((s, idx) => {
      const cls = cf.finished || idx < cf.stepIdx ? 'done' : idx === cf.stepIdx ? 'active' : '';
      return `<span class="cf-step-pill ${cls}">${idx + 1}. ${escapeHtml(formatComboStep(s))}</span>`;
    })
    .join('');

  document.getElementById('cfPrepStage').classList.toggle('hidden', !cf.prepping);
  document.getElementById('cfMainStage').classList.toggle('hidden', cf.prepping);

  document.querySelectorAll('#cfModeGroup [data-cf-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.cfMode === cf.mode);
  });
  document.getElementById('cfAutoSecWrap').classList.toggle('hidden', cf.mode !== 'auto');
  document.getElementById('cfSecPerRepVal').textContent = `${cf.secPerRep}s`;
  document.getElementById('cfRoundsVal').textContent = String(cf.rounds);
  const cfPrepEl = document.getElementById('cfPrepVal');
  if (cfPrepEl) cfPrepEl.textContent = `${getPrepSeconds()}s`;
  document.getElementById('chkCfVoice').checked = cf.voice;

  const btnStart = document.getElementById('btnCfStartStop');
  if (cf.finished) {
    btnStart.textContent = currentLang() === 'en' ? '↻ RUN AGAIN' : '↻ RIPETI COMBO';
    document.getElementById('cfStepBadge').textContent = currentLang() === 'en' ? 'COMPLETED ✓' : 'COMPLETATA ✓';
    document.getElementById('cfExName').textContent = cf.item.name;
    document.getElementById('cfBigMetric').textContent = `${cf.rounds} ${cf.rounds === 1 ? 'ROUND' : 'ROUNDS'}`;
    document.getElementById('cfProgressWrap').classList.add('hidden');
    document.getElementById('cfTapHint').classList.add('hidden');
    document.getElementById('cfNextPreview').textContent = currentLang() === 'en' ? 'Tap ✓ Save Set below!' : 'Premi ✓ Salva Serie qui sotto!';
    return;
  }

  btnStart.textContent = cf.running || cf.prepping ? '■ STOP' : (currentLang() === 'en' ? '▶ START COMBO' : '▶ AVVIA COMBO');

  const cur = steps[cf.stepIdx];
  if (!cur) return;
  const kindLbl = cur.metric === 'sec' ? 'HOLD' : cur.metric === 'max' ? 'MAX' : 'REPS';
  document.getElementById('cfStepBadge').textContent = `STEP ${cf.stepIdx + 1} / ${steps.length} · ${kindLbl}`;
  document.getElementById('cfExName').textContent = cur.exercise;

  const isTimed = cur.metric === 'sec' || (cf.mode === 'auto' && cur.metric !== 'max');
  const progWrap = document.getElementById('cfProgressWrap');
  const tapHint = document.getElementById('cfTapHint');

  if (!cf.running) {
    document.getElementById('cfBigMetric').textContent = cur.metric === 'sec' ? `${Number(cur.value).toFixed(1)}s` : cur.metric === 'max' ? 'MAX' : `${cur.value} REP`;
    progWrap.classList.add('hidden');
    tapHint.classList.add('hidden');
  } else if (isTimed) {
    const remMs = Math.max(0, cf.stepEndTs - Date.now());
    document.getElementById('cfBigMetric').textContent = `${(remMs / 1000).toFixed(1)}s`;
    progWrap.classList.remove('hidden');
    const pct = cf.stepDurationMs > 0 ? Math.max(0, Math.min(100, (remMs / cf.stepDurationMs) * 100)) : 0;
    document.getElementById('cfProgressFill').style.width = `${pct}%`;
    tapHint.classList.add('hidden');
  } else {
    document.getElementById('cfBigMetric').textContent = cur.metric === 'max' ? 'MAX' : `${cur.value} REP`;
    progWrap.classList.add('hidden');
    tapHint.classList.remove('hidden');
  }

  let nextText = '';
  if (cf.stepIdx + 1 < steps.length) {
    nextText = `NEXT → ${formatComboStep(steps[cf.stepIdx + 1])}`;
  } else if (cf.roundIdx + 1 < cf.rounds) {
    nextText = `NEXT → Round ${cf.roundIdx + 2}/${cf.rounds} (${formatComboStep(steps[0])})`;
  } else {
    nextText = currentLang() === 'en' ? 'LAST STEP ✓' : 'ULTIMO STEP ✓';
  }
  document.getElementById('cfNextPreview').textContent = nextText;
}

function tickComboFlow() {
  if (!cf.running || !cf.stepEndTs) return;
  const rem = cf.stepEndTs - Date.now();
  if (rem <= 0) {
    const cur = cf.item.steps[cf.stepIdx];
    playBeep(cur && cur.metric === 'sec' ? 1046 : 880, 0.14, cur && cur.metric === 'sec' ? 2 : 1);
    advanceComboFlowStep();
    return;
  }
  renderComboFlowUI();
  cf.rafId = requestAnimationFrame(tickComboFlow);
}

function runComboFlowStep() {
  if (!cf.item || !cf.running) return;
  cancelAnimationFrame(cf.rafId);
  clearInterval(cf.bgTimer);
  const step = cf.item.steps[cf.stepIdx];
  if (!step) { finishComboFlow(); return; }

  const secWord = currentLang() === 'en' ? 'seconds' : 'secondi';
  if (step.metric === 'sec') speakComboCue(`${step.exercise}, ${step.value} ${secWord}`);
  else if (step.metric === 'max') speakComboCue(`${step.exercise}, max`);
  else speakComboCue(`${step.exercise}, ${step.value} rep`);

  playBeep(1120, 0.12, 1);

  const isTimed = step.metric === 'sec' || (cf.mode === 'auto' && step.metric !== 'max');
  if (isTimed) {
    const durMs = step.metric === 'sec' ? Math.max(500, Number(step.value) * 1000) : Math.max(1000, (Number(step.value) || 1) * cf.secPerRep * 1000);
    cf.stepDurationMs = durMs;
    cf.stepEndTs = Date.now() + durMs;
    renderComboFlowUI();
    cf.rafId = requestAnimationFrame(tickComboFlow);
    cf.bgTimer = setInterval(() => {
      if (cf.running && cf.stepEndTs && Date.now() >= cf.stepEndTs) tickComboFlow();
    }, 150);
  } else {
    cf.stepEndTs = 0;
    cf.stepDurationMs = 0;
    renderComboFlowUI();
  }
}

function advanceComboFlowStep() {
  cancelAnimationFrame(cf.rafId);
  clearInterval(cf.bgTimer);
  cf.stepIdx++;
  if (cf.stepIdx >= (cf.item.steps || []).length) {
    cf.stepIdx = 0;
    cf.roundIdx++;
    if (cf.roundIdx >= cf.rounds) {
      finishComboFlow();
      return;
    }
  }
  runComboFlowStep();
}

function finishComboFlow() {
  stopComboFlow(false);
  cf.finished = true;
  playBeep(1180, 0.14, 3);
  speakComboCue(currentLang() === 'en' ? 'Combo complete!' : 'Combo completata!');
  renderComboFlowUI();
}

function stopComboFlow(resetPos = false) {
  clearInterval(cf.prepTimer);
  cf.prepTimer = null;
  cf.prepEndTs = 0;
  clearInterval(cf.bgTimer);
  cf.bgTimer = null;
  cancelAnimationFrame(cf.rafId);
  cf.prepping = false;
  cf.running = false;
  cf.stepEndTs = 0;
  stopBgAudioKeepAlive();
  releaseIsoWakeLock();
  if (resetPos) {
    cf.finished = false;
    cf.roundIdx = 0;
    cf.stepIdx = 0;
  }
  renderComboFlowUI();
}

function resetComboFlow() {
  stopComboFlow(true);
}

function reconcileComboFlow() {
  if (cf.prepping && cf.prepEndTs) {
    const remSec = Math.ceil((cf.prepEndTs - Date.now()) / 1000);
    const numEl = document.getElementById('cfPrepBigNum');
    if (remSec > 0) {
      if (remSec !== cf.prepLastShown) {
        cf.prepLastShown = remSec;
        if (numEl) numEl.textContent = String(remSec);
        playBeep(660, 0.08, 1);
      }
    } else {
      clearInterval(cf.prepTimer);
      cf.prepTimer = null;
      cf.prepEndTs = 0;
      cf.prepping = false;
      cf.running = true;
      runComboFlowStep();
    }
    return;
  }
  if (cf.running && cf.stepEndTs) {
    tickComboFlow();
  }
}

function toggleComboFlow() {
  if (cf.running || cf.prepping) {
    stopComboFlow(false);
    return;
  }
  if (cf.finished) resetComboFlow();
  unlockAudio();
  if (cf.voice && 'speechSynthesis' in window) {
    try { window.speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch {}
  }
  requestIsoWakeLock();
  startBgAudioKeepAlive();

  const prepSec = getPrepSeconds();
  if (prepSec > 0 && cf.roundIdx === 0 && cf.stepIdx === 0) {
    cf.prepping = true;
    cf.prepEndTs = Date.now() + prepSec * 1000;
    cf.prepLastShown = prepSec;
    const numEl = document.getElementById('cfPrepBigNum');
    const first = cf.item.steps[0];
    document.getElementById('cfPrepFirstHint').textContent = first ? `1. ${formatComboStep(first)}` : '';
    if (numEl) numEl.textContent = String(prepSec);
    renderComboFlowUI();
    playBeep(660, 0.08, 1);
    clearInterval(cf.prepTimer);
    cf.prepTimer = setInterval(reconcileComboFlow, 150);
  } else {
    cf.running = true;
    runComboFlowStep();
  }
}

async function saveFromComboFlow() {
  document.getElementById('repsInput').value = String(cf.rounds);
  closeComboFlow();
  await saveCurrentSet();
}

function openFullscreenTimer(mode) {
  state.fsMode = mode;
  document.body.style.overflow = 'hidden';
  document.getElementById('fullscreenTimer').classList.remove('hidden');
  document.getElementById('fsIsoControls').classList.toggle('hidden', mode !== 'iso');
  document.getElementById('fsRestControls').classList.toggle('hidden', mode !== 'rest');
  document.getElementById('fsProgressWrap').classList.toggle('hidden', mode !== 'rest');
  document.getElementById('fsModeTag').textContent = mode === 'iso' ? L('fs_iso_tag') : L('fs_rest_tag');
  document.getElementById('fsTitle').textContent = state.activeExercise;
  syncPrepConfigUI();
  if (mode === 'iso') syncFullscreenIsoUI();
  else {
    document.getElementById('fullscreenTimer').classList.remove('prepping', 'running');
    document.getElementById('fsPrepStage').classList.add('hidden');
    document.getElementById('fsMainStage').classList.remove('hidden');
    document.getElementById('fsLivePill').classList.add('hidden');
    document.getElementById('fsNudgeRow').classList.add('hidden');
    updateRestUI();
  }
  acquireWakeLock();
  pushOverlayFocus('fullscreenTimer', closeFullscreenTimer);
}

function closeFullscreenTimer() {
  state.fsMode = null;
  document.body.style.overflow = '';
  document.getElementById('fullscreenTimer').classList.add('hidden');
  releaseWakeLock();
  popOverlayFocus('fullscreenTimer');
}

function syncFullscreenIsoUI() {
  if (state.fsMode !== 'iso') return;
  const fsEl = document.getElementById('fullscreenTimer');
  fsEl.classList.toggle('running', state.isoRunning);
  fsEl.classList.toggle('prepping', state.isoPrepActive);

  document.getElementById('fsPrepStage').classList.toggle('hidden', !state.isoPrepActive);
  document.getElementById('fsMainStage').classList.toggle('hidden', state.isoPrepActive);
  document.getElementById('fsLivePill').classList.toggle('hidden', !state.isoRunning);
  document.getElementById('fsNudgeRow').classList.toggle('hidden', state.isoRunning || state.isoPrepActive || state.isoElapsedMs <= 0);
  document.getElementById('fsPrepConfig').classList.toggle('dimmed', state.isoRunning || state.isoPrepActive);
  document.getElementById('fsTimeDisplay').textContent = `${(state.isoElapsedMs / 1000).toFixed(1)}s`;

  document.getElementById('btnFsIsoStartStop').textContent = state.isoRunning
    ? '■ STOP'
    : state.isoPrepActive
      ? L('fs_cancel')
      : state.isoElapsedMs > 0
        ? L('fs_resume')
        : '▶ START';
}

function renderStopwatch() {
  const sec = (state.isoElapsedMs / 1000).toFixed(1);
  const input = document.getElementById('isoManualInput');
  if (document.activeElement !== input || state.isoRunning) input.value = sec;
  syncFullscreenIsoUI();
}

function syncIsoCueUI() {
  const mode = state.isoCueMode || 'off';
  const sec = Math.max(1, Math.min(300, Number(state.isoCueSec) || 5));
  state.isoCueSec = sec;
  document.querySelectorAll('[data-cue-modes] [data-cue-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cueMode === mode);
  });
  const inp1 = document.getElementById('isoCueSecInput');
  const inp2 = document.getElementById('fsCueSecInput');
  if (inp1 && document.activeElement !== inp1) inp1.value = String(sec);
  if (inp2 && document.activeElement !== inp2) inp2.value = String(sec);
  const cuePillVal = document.getElementById('cuePillVal');
  if (cuePillVal) {
    cuePillVal.textContent = mode === 'off' ? 'Off' : mode === 'once' ? `1× ${sec}s` : `${sec}s`;
    cuePillVal.classList.toggle('is-on', mode !== 'off');
  }
}

function setIsoCueMode(mode) {
  state.isoCueMode = mode === 'once' || mode === 'repeat' ? mode : 'off';
  state.isoCueLastMark = 0;
  syncIsoCueUI();
}

function setIsoCueSec(sec) {
  const n = Math.max(1, Math.min(300, Math.round(Number(sec) || 5)));
  state.isoCueSec = n;
  state.isoCueLastMark = 0;
  syncIsoCueUI();
}

let isoWakeLock = null;
let isoSilentAudio = null;
let isoBgTimer = null;

function startBgAudioKeepAlive() {
  // Intentionally no-op: playing a hidden <audio> element steals iOS Now Playing & pauses Spotify
  ensureAudioSession();
}

function stopBgAudioKeepAlive() {}

async function requestIsoWakeLock() {
  try {
    if ('wakeLock' in navigator && !isoWakeLock) {
      isoWakeLock = await navigator.wakeLock.request('screen');
      isoWakeLock.addEventListener('release', () => { isoWakeLock = null; });
    }
  } catch {}
}

function releaseIsoWakeLock() {
  try {
    if (isoWakeLock) {
      isoWakeLock.release().catch(() => {});
      isoWakeLock = null;
    }
  } catch {}
}

function hasActiveWakeLockConsumer() {
  return Boolean(
    state.isoRunning ||
    state.isoPrepActive ||
    state.fsMode ||
    (typeof cf !== 'undefined' && cf && (cf.running || cf.prepping))
  );
}

function reconcileIsoPrep() {
  if (!state.isoPrepActive || !state.isoPrepEndTs) return;
  const now = Date.now();
  const remSec = Math.ceil((state.isoPrepEndTs - now) / 1000);
  const overlay = document.getElementById('prepOverlay');
  const countEl = document.getElementById('prepCount');
  if (remSec > 0) {
    if (remSec !== state.isoPrepLastShown) {
      state.isoPrepLastShown = remSec;
      if (countEl) countEl.textContent = String(remSec);
      triggerBigPrepNum(remSec, state.isoPrepTotalSec || remSec);
      playBeep(660, 0.08, 1);
    }
  } else {
    const startAt = state.isoPrepEndTs;
    clearInterval(state.isoPrepTimer);
    state.isoPrepTimer = null;
    state.isoPrepEndTs = 0;
    state.isoPrepActive = false;
    if (overlay) overlay.classList.add('hidden');
    startStopwatchNow(startAt);
  }
}

function reconcileRestTimer() {
  if (!state.restRunning || !state.restEndTs) return;
  const rem = Math.max(0, (state.restEndTs - Date.now()) / 1000);
  state.restRemainingSec = rem;
  updateRestUI();
  if (rem <= 0) {
    stopRestTimer(true);
    playBeep(980, 0.14, 3);
    showToast(L('notif_rest_done'));
    sendAppNotification('SW Tracker', L('notif_rest_done'));
  }
}

function reconcileAllTimers() {
  if (state.isoPrepActive) reconcileIsoPrep();
  if (state.isoRunning) checkStopwatchCueAndRender();
  if (state.restRunning) reconcileRestTimer();
  if (typeof cf !== 'undefined' && cf && (cf.prepping || cf.running)) reconcileComboFlow();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    reconcileAllTimers();
    if (hasActiveWakeLockConsumer()) {
      requestIsoWakeLock();
      if (state.fsMode) acquireWakeLock();
    }
    if (typeof flushOfflineQueue === 'function' && navigator.onLine && state.user) {
      flushOfflineQueue();
    }
  }
});

function checkStopwatchCueAndRender() {
  if (!state.isoRunning) return false;
  state.isoElapsedMs = Date.now() - state.isoStartTs;
  if (state.isoCueMode !== 'off' && state.isoCueSec > 0) {
    const cueMs = state.isoCueSec * 1000;
    if (state.isoCueMode === 'once') {
      if (state.isoElapsedMs >= cueMs) {
        state.isoElapsedMs = cueMs;
        renderStopwatch();
        stopStopwatch();
        playBeep(1046, 0.16, 2);
        const msg = currentLang() === 'en' ? `Target ${state.isoCueSec}s reached ✓` : `Target ${state.isoCueSec}s raggiunto ✓`;
        showToast(msg);
        sendAppNotification('SW Tracker', msg);
        return false;
      }
    } else if (state.isoCueMode === 'repeat') {
      const step = Math.floor(state.isoElapsedMs / cueMs);
      if (step > state.isoCueLastMark && step >= 1) {
        state.isoCueLastMark = step;
        playBeep(880, 0.12, 1);
      }
    }
  }
  renderStopwatch();
  return true;
}

function tickStopwatch() {
  if (!checkStopwatchCueAndRender()) return;
  state.isoRafId = requestAnimationFrame(tickStopwatch);
}

function startStopwatchNow(customStartTs = null) {
  if (state.isoElapsedMs === 0) state.isoCueLastMark = 0;
  state.isoRunning = true;
  state.isoStartTs = customStartTs ? customStartTs : Date.now() - state.isoElapsedMs;
  document.getElementById('stopwatchBox').classList.add('running');
  const btn = document.getElementById('btnIsoStartStop');
  btn.textContent = '■ STOP';
  btn.classList.add('is-running');
  syncFullscreenIsoUI();
  requestIsoWakeLock();
  startBgAudioKeepAlive();
  clearInterval(isoBgTimer);
  isoBgTimer = setInterval(checkStopwatchCueAndRender, 200);
  playBeep(1120, 0.14, 1);
  state.isoRafId = requestAnimationFrame(tickStopwatch);
}

function stopStopwatch() {
  clearInterval(state.isoPrepTimer);
  state.isoPrepTimer = null;
  state.isoPrepEndTs = 0;
  clearInterval(isoBgTimer);
  isoBgTimer = null;
  state.isoPrepActive = false;
  document.getElementById('prepOverlay').classList.add('hidden');
  state.isoRunning = false;
  cancelAnimationFrame(state.isoRafId);
  stopBgAudioKeepAlive();
  if (!hasActiveWakeLockConsumer()) releaseIsoWakeLock();
  document.getElementById('stopwatchBox').classList.remove('running');
  const btn = document.getElementById('btnIsoStartStop');
  btn.textContent = state.isoElapsedMs > 0 ? L('fs_resume') : L('iso_start');
  btn.classList.remove('is-running');
  syncFullscreenIsoUI();
}

function resetStopwatch() {
  stopStopwatch();
  state.isoElapsedMs = 0;
  state.isoCueLastMark = 0;
  document.getElementById('btnIsoStartStop').textContent = L('iso_start');
  document.getElementById('isoManualInput').value = '0.0';
  syncFullscreenIsoUI();
}

function triggerBigPrepNum(val, total) {
  const numEl = document.getElementById('fsPrepBigNum');
  const barEl = document.getElementById('fsPrepBarFill');
  if (numEl) {
    numEl.textContent = String(val);
    numEl.style.animation = 'none';
    void numEl.offsetWidth;
    numEl.style.animation = '';
  }
  if (barEl && total > 0) {
    barEl.style.width = `${Math.max(0, (val / total) * 100)}%`;
  }
}

function toggleStopwatch() {
  if (state.isoRunning || state.isoPrepActive) {
    stopStopwatch();
    return;
  }
  const prepSec = getPrepSeconds();
  if (prepSec > 0 && state.isoElapsedMs === 0) {
    state.isoPrepActive = true;
    state.isoPrepTotalSec = prepSec;
    state.isoPrepLastShown = prepSec;
    state.isoPrepEndTs = Date.now() + prepSec * 1000;
    requestIsoWakeLock();
    startBgAudioKeepAlive();
    const overlay = document.getElementById('prepOverlay');
    const countEl = document.getElementById('prepCount');
    overlay.classList.remove('hidden');
    countEl.textContent = String(prepSec);
    triggerBigPrepNum(prepSec, prepSec);
    document.getElementById('btnIsoStartStop').textContent = L('fs_cancel');
    syncFullscreenIsoUI();
    playBeep(660, 0.08, 1);
    clearInterval(state.isoPrepTimer);
    state.isoPrepTimer = setInterval(reconcileIsoPrep, 150);
  } else {
    startStopwatchNow();
  }
}

function startRestTimer(seconds) {
  stopRestTimer(false);
  state.restTotalSec = seconds;
  state.restRemainingSec = seconds;
  state.restRunning = true;
  state.restEndTs = Date.now() + seconds * 1000;
  document.getElementById('restBanner').classList.remove('hidden');
  document.getElementById('btnRestToggle').textContent = L('pause');
  updateRestUI();

  state.restInterval = setInterval(reconcileRestTimer, 200);
}

function updateRestUI() {
  const clock = formatSecClock(state.restRemainingSec);
  const pct = state.restTotalSec > 0 ? Math.min(100, (state.restRemainingSec / state.restTotalSec) * 100) : 0;
  document.getElementById('restDisplay').textContent = clock;
  document.getElementById('restProgressBar').style.width = `${pct}%`;
  if (state.fsMode === 'rest') {
    document.getElementById('fsTimeDisplay').textContent = clock;
    document.getElementById('fsProgressFill').style.width = `${pct}%`;
    document.getElementById('btnFsRestToggle').textContent = state.restRunning ? L('pause') : L('resume');
    document.getElementById('fullscreenTimer').classList.toggle('running', state.restRunning);
  }
}

function toggleRestPause() {
  if (!state.restInterval) return;
  if (state.restRunning) {
    state.restRunning = false;
    document.getElementById('btnRestToggle').textContent = L('resume');
  } else {
    state.restRunning = true;
    state.restEndTs = Date.now() + state.restRemainingSec * 1000;
    document.getElementById('btnRestToggle').textContent = L('pause');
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

// ==================== SAVE, POST-SAVE SHEET (v19), DELETE, LOCK & COACH FEEDBACK ====================
function saveCurrentSet() {
  if (isViewingOther() || isWorkoutLocked(state.activeDate)) {
    showToast(currentLang() === 'en' ? 'Read-only session' : 'Sessione in sola lettura');
    return;
  }
  let val = 0;
  if (state.metricType === 'sec') {
    if (state.isoRunning) stopStopwatch();
    const parsed = parseFloat(String(document.getElementById('isoManualInput').value || '').replace(',', '.'));
    val = !Number.isNaN(parsed) && parsed > 0 ? Math.round(parsed * 10) / 10 : Math.round((state.isoElapsedMs / 1000) * 10) / 10;
    if (!Number.isFinite(val) || val <= 0 || val > 600) {
      showToast(currentLang() === 'en' ? 'Enter a valid hold (0.1–600s)' : 'Inserisci una durata valida (0.1–600s)');
      return;
    }
  } else {
    val = Number(document.getElementById('repsInput').value) || 0;
    if (!Number.isFinite(val) || val <= 0 || val > 500) {
      showToast(currentLang() === 'en' ? 'Enter valid reps (1–500)' : 'Inserisci ripetizioni valide (1–500)');
      return;
    }
  }

  if (state.fsMode === 'iso') closeFullscreenTimer();

  state.pendingSaveVal = val;
  const setNum = getNextSetNumber(state.activeExercise, state.activeDate);
  const setWord = currentLang() === 'en' ? 'SET' : 'SERIE';
  document.getElementById('saveSheetExName').textContent = state.activeExercise;
  document.getElementById('saveSheetSetNum').textContent = `${setWord} #${setNum} · ${state.sessionType}`;
  document.getElementById('saveSheetVal').textContent = `${val}${state.metricType === 'sec' ? 's' : ' reps'}`;
  updateWellnessBadges();
  openModal('setDetailsModal');
}

async function commitCurrentSet() {
  if (isViewingOther() || isWorkoutLocked(state.activeDate)) {
    closeModal('setDetailsModal');
    return;
  }
  const val = Number(state.pendingSaveVal) || 0;
  if (val <= 0) {
    closeModal('setDetailsModal');
    return;
  }

  const restSec = Number(document.getElementById('restPresetSelect').value) || 180;
  const entry = {
    id: `set_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: state.user.id,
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
    latPain: hasHealthConsent() ? state.latPain : null,
    bicepPain: hasHealthConsent() ? state.bicepPain : null,
    sleep: hasHealthConsent() ? state.sleep : null,
    notes: document.getElementById('setNotesInput').value.trim(),
  };

  state.pendingSaveVal = null;
  closeModal('setDetailsModal');
  state.workouts.push(entry);
  if (state.metricType === 'sec') resetStopwatch();
  document.getElementById('setNotesInput').value = '';
  renderActiveExerciseHeader();
  renderTodayPlanRunner();
  renderTodayLog();
  renderRecentHistory();
  const swBox = document.getElementById('stopwatchBox');
  if (swBox) {
    swBox.classList.remove('set-saved-pop');
    void swBox.offsetWidth;
    swBox.classList.add('set-saved-pop');
  }
  startRestTimer(restSec);
  showToast(`#${entry.setNumber} · ${val}${state.metricType === 'sec' ? 's' : ' reps'} ✓`);
  checkAndPromptNewPR(entry);

  const rowPayload = {
    id: entry.id,
    user_id: state.user.id,
    timestamp: entry.timestamp,
    date: entry.date,
    session_type: entry.sessionType,
    exercise: entry.exercise,
    set_number: entry.setNumber,
    metric_type: entry.metricType,
    value: entry.value,
    load: entry.load,
    rest_sec: entry.restSec,
    rpe: entry.rpe,
    pain_1: entry.latPain,
    pain_2: entry.bicepPain,
    sleep: entry.sleep,
    notes: entry.notes,
  };

  maybeShowInstallBanner();
  if (!isViewingOther()) {
    resolveActiveBreakOnDate(entry.date).catch(() => {});
  }

  if (!navigator.onLine) {
    await enqueueOfflineWorkoutOp({ op: 'insert', id: entry.id, payload: rowPayload });
    showToast(L('pwa_saved_offline'));
    return;
  }

  try {
    const { error } = await sb.from('workouts').insert(rowPayload);
    if (error) {
      if (isNetworkError(error)) {
        await enqueueOfflineWorkoutOp({ op: 'insert', id: entry.id, payload: rowPayload });
        showToast(L('pwa_saved_offline'));
      } else {
        state.workouts = state.workouts.filter((w) => w.id !== entry.id);
        renderActiveExerciseHeader();
        renderTodayPlanRunner();
        renderTodayLog();
        renderRecentHistory();
        checkSbError(error);
      }
    }
  } catch (err) {
    if (isNetworkError(err)) {
      await enqueueOfflineWorkoutOp({ op: 'insert', id: entry.id, payload: rowPayload });
      showToast(L('pwa_saved_offline'));
    } else {
      state.workouts = state.workouts.filter((w) => w.id !== entry.id);
      renderActiveExerciseHeader();
      renderTodayPlanRunner();
      renderTodayLog();
      renderRecentHistory();
      checkSbError(err);
    }
  }
}

async function deleteSet(id) {
  if (isViewingOther() || isWorkoutLocked(state.activeDate)) return;
  const applyLocalDelete = () => {
    state.workouts = state.workouts.filter((w) => w.id !== id);
    renderActiveExerciseHeader();
    renderTodayPlanRunner();
    renderTodayLog();
    renderRecentHistory();
  };
  if (!navigator.onLine) {
    await enqueueOfflineWorkoutOp({ op: 'delete', id, payload: null });
    applyLocalDelete();
    showToast(L('pwa_saved_offline'));
    return;
  }
  try {
    const { error } = await sb.from('workouts').delete().eq('id', id);
    if (error) {
      if (isNetworkError(error)) {
        await enqueueOfflineWorkoutOp({ op: 'delete', id, payload: null });
        applyLocalDelete();
        showToast(L('pwa_saved_offline'));
        return;
      }
      if (checkSbError(error)) return;
    }
    applyLocalDelete();
    showToast(currentLang() === 'en' ? 'Set deleted' : 'Serie eliminata');
  } catch (err) {
    if (isNetworkError(err)) {
      await enqueueOfflineWorkoutOp({ op: 'delete', id, payload: null });
      applyLocalDelete();
      showToast(L('pwa_saved_offline'));
    } else {
      checkSbError(err);
    }
  }
}

function getFeedbackForDate(dateStr) {
  return state.feedbacks.find((f) => f.workout_date === dateStr) || null;
}

async function saveCoachFeedback(dateStr, noteText) {
  if (!isViewingOther()) return;
  const trimmed = noteText.trim();
  const id = `fb_${state.viewingUserId}_${dateStr}`;
  if (!trimmed) {
    await sb.from('coach_feedback').delete().eq('id', id);
    state.feedbacks = state.feedbacks.filter((f) => f.id !== id);
  } else {
    const row = {
      id,
      athlete_id: state.viewingUserId,
      workout_date: dateStr,
      coach_id: state.user.id,
      note: trimmed,
      updated_at: new Date().toISOString(),
    };
    await sb.from('coach_feedback').upsert(row, { onConflict: 'id' });
    const idx = state.feedbacks.findIndex((f) => f.id === id);
    if (idx === -1) state.feedbacks.push(row);
    else state.feedbacks[idx] = row;
  }
  renderTodayLog();
  renderDayDetailModal();
  showToast('Feedback Coach salvato ✓');
}

function renderLockState() {
  const summary = getSessionSummary(state.activeDate);
  const locked = Boolean(summary);
  const viewingOther = isViewingOther();
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);

  document.getElementById('lockedSessionCard').classList.toggle('hidden', !locked);
  document.getElementById('workoutInputArea').classList.toggle('hidden', locked || viewingOther);
  document.getElementById('finishWorkoutCard').classList.toggle('hidden', locked || viewingOther || todaySets.length === 0);
  document.getElementById('coachLeaveFeedbackCard').classList.toggle('hidden', !viewingOther);

  const fb = getFeedbackForDate(state.activeDate);
  const fbBox = document.getElementById('workoutCoachFeedback');
  if (fb && fb.note) {
    fbBox.classList.remove('hidden');
    document.getElementById('workoutCoachFeedbackText').textContent = fb.note;
  } else {
    fbBox.classList.add('hidden');
  }
  if (viewingOther) {
    document.getElementById('coachFeedbackInput').value = fb ? fb.note : '';
  }

  if (locked) {
    document.getElementById('lockedDateBadge').textContent = state.activeDate;
    const lockedIntBox = document.getElementById('lockedIntensityBox');
    if (lockedIntBox) {
      const info = computeSessionIntensity(todaySets);
      if (info) {
        lockedIntBox.className = `intensity-meter-box zone-${info.zone}`;
        lockedIntBox.innerHTML = renderIntensityHtml(info);
        lockedIntBox.classList.remove('hidden');
      } else {
        lockedIntBox.classList.add('hidden');
      }
    }
    const notesBox = document.getElementById('lockedNotesBox');
    if (summary.notes) {
      notesBox.textContent = `Note generali: ${summary.notes}`;
      notesBox.classList.remove('hidden');
    } else {
      notesBox.classList.add('hidden');
    }
    document.getElementById('todayPlanCard').classList.add('hidden');
  }
}

function openConfirmFinishModal() {
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);
  if (todaySets.length === 0) return;
  const exCount = new Set(todaySets.map((s) => s.exercise)).size;
  const generalNotes = document.getElementById('sessionGeneralNotes').value.trim();
  const en = currentLang() === 'en';
  const intInfo = computeSessionIntensity(todaySets);
  const intRow = intInfo
    ? `<div><strong>${en ? 'Intensity' : 'Intensità'}:</strong> <span class="mono">${intInfo.pct}%</span> (${escapeHtml(intInfo.label)} · RPE ${intInfo.avgRpe.toFixed(1)})</div>`
    : '';
  document.getElementById('confirmFinishSummary').innerHTML = `
    <div><strong>${en ? 'Date' : 'Data'}:</strong> <span class="mono">${escapeHtml(state.activeDate)}</span> (${escapeHtml(state.sessionType)})</div>
    <div><strong>Volume:</strong> ${todaySets.length} ${en ? 'sets across' : 'serie su'} ${exCount} ${en ? 'exercises' : 'esercizi'}</div>
    ${intRow}
    <div><strong>${en ? 'General notes' : 'Note generali'}:</strong> ${generalNotes ? escapeHtml(generalNotes) : `<span class="muted-text">${en ? 'No notes' : 'Nessuna nota'}</span>`}</div>
  `;
  openModal('confirmFinishModal');
}

async function confirmAndLockWorkout() {
  if (isViewingOther() || isWorkoutLocked(state.activeDate)) {
    closeModal('confirmFinishModal');
    return;
  }
  const generalNotes = document.getElementById('sessionGeneralNotes').value.trim();
  const id = `summary_${state.user.id}_${state.activeDate}`;
  const entry = {
    id,
    userId: state.user.id,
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
  state.workouts.push(entry);
  document.getElementById('sessionGeneralNotes').value = '';
  closeModal('confirmFinishModal');
  renderTodayLog();
  renderRecentHistory();
  renderCalendar();
  showToast(currentLang() === 'en' ? `Workout ${state.activeDate} confirmed & locked ✓` : `Allenamento del ${state.activeDate} confermato e bloccato ✓`);

  const { error } = await sb.from('workouts').upsert(
    {
      id: entry.id,
      user_id: state.user.id,
      timestamp: entry.timestamp,
      date: entry.date,
      session_type: entry.sessionType,
      exercise: entry.exercise,
      set_number: 0,
      metric_type: 'summary',
      value: 0,
      load: 'LOCKED',
      rest_sec: 0,
      sleep: state.sleep,
      notes: generalNotes,
    },
    { onConflict: 'id' }
  );
  checkSbError(error);
}

async function quickCompleteTodayPlan() {
  return withBusy(document.getElementById('btnQuickCompletePlan'), async () => {
    if (isViewingOther() || isWorkoutLocked(state.activeDate)) return;
    const items = getPlanForDate(state.activeDate);
    if (items.length === 0) return;
    const { error } = await sb.from('plans').update({ completed: true }).eq('user_id', state.user.id).eq('date', state.activeDate);
    if (checkSbError(error)) return;
    for (const it of items) it.completed = true;
    const notesEl = document.getElementById('sessionGeneralNotes');
    if (notesEl && !notesEl.value.trim()) {
      notesEl.value = currentLang() === 'en' ? 'Completed in 1 tap from Plan' : 'Completato in 1 tap dal Piano';
    }
    await confirmAndLockWorkout();
    renderTodayPlanRunner();
    renderPlannerTab();
  });
}

async function unlockSession() {
  if (isViewingOther()) return;
  const summary = getSessionSummary(state.activeDate);
  if (!summary) return;
  if (!window.confirm(L('unlock_confirm'))) return;
  const { error } = await sb.from('workouts').delete().eq('id', summary.id);
  if (checkSbError(error)) return;
  state.workouts = state.workouts.filter((w) => w.id !== summary.id);
  const dayPlans = getPlanForDate(state.activeDate);
  if (dayPlans.length > 0) {
    for (const p of dayPlans) p.completed = false;
    await sb.from('plans').update({ completed: false }).eq('user_id', state.user.id).eq('date', state.activeDate);
  }
  renderTodayLog();
  renderTodayPlanRunner();
  renderRecentHistory();
  renderCalendar();
  renderPlannerTab();
  showToast(L('session_unlocked'));
}

function openEditSetModal(setId) {
  if (isViewingOther() || isWorkoutLocked(state.activeDate)) return;
  const s = state.workouts.find((w) => w.id === setId && !isSummaryRow(w));
  if (!s) return;
  document.getElementById('editSetId').value = s.id;
  document.getElementById('editSetExLabel').textContent = `${s.exercise} · #${s.setNumber}`;
  document.getElementById('editSetValue').value = String(s.value);
  document.getElementById('editSetLoad').value = s.load || '';
  document.getElementById('editSetNotes').value = s.notes || '';
  openModal('editSetModal');
}

function renderTodayLog() {
  const listEl = document.getElementById('todayLogList');
  const readOnly = isWorkoutLocked(state.activeDate) || isViewingOther();
  const todaySets = getRealWorkouts().filter((w) => w.date === state.activeDate);
  document.getElementById('todaySetsCount').textContent = String(todaySets.length);
  const storyBtnW = document.getElementById('btnStoryFromWorkout');
  if (storyBtnW) storyBtnW.classList.toggle('hidden', todaySets.length === 0);
  renderLiveIntensityMeter(todaySets);
  renderSmartCoachHints();
  renderLockState();

  if (todaySets.length === 0) {
    listEl.innerHTML = `<div class="empty-state">${escapeHtml(L('no_sets_today'))} ${escapeHtml(state.activeDate)}.</div>`;
    return;
  }

  const viewed = getViewedProfile() || state.profile;
  const pLabels = (viewed && viewed.pain_labels) || ['Dolore 1', 'Dolore 2'];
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
        <span class="badge-set mono">${sets.length} ${escapeHtml(L('sets_unit').toLowerCase())}</span>
      </div>`;
    for (const s of sets) {
      const valStr = s.metricType === 'sec' ? `${s.value}s` : `${s.value} reps`;
      const parts = [];
      if (s.load) parts.push(s.load);
      if (s.rpe !== '') parts.push(`RPE ${s.rpe}`);
      if (s.latPain > 0) parts.push(`${pLabels[0]} ${s.latPain}/10`);
      if (s.bicepPain > 0) parts.push(`${pLabels[1]} ${s.bicepPain}/10`);
      if (s.notes) parts.push(`"${s.notes}"`);
      html += `<div class="log-row ${readOnly ? '' : 'editable'}">
        ${readOnly
          ? `<div class="log-main">
              <span class="log-primary mono">Set ${s.setNumber}: ${escapeHtml(valStr)}</span>
              <span class="log-sub">${escapeHtml(parts.join(' · ') || '—')}</span>
            </div>`
          : `<button type="button" class="log-main btn-reset-card" data-edit-set="${escapeHtml(s.id)}">
              <span class="log-primary mono">Set ${s.setNumber}: ${escapeHtml(valStr)}</span>
              <span class="log-sub">${escapeHtml(parts.join(' · ') || '—')}</span>
            </button>`}
        ${readOnly ? '' : `<button type="button" class="log-del" data-del-set="${escapeHtml(s.id)}" title="${escapeHtml(L('a11y_del_set'))}" aria-label="${escapeHtml(L('a11y_del_set'))} ${escapeHtml(exName)} #${s.setNumber}"><span aria-hidden="true">✕</span></button>`}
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
  const en = currentLang() === 'en';
  if (dates.length === 0) {
    el.innerHTML = `<div class="muted-text">${en ? 'No previous sessions saved.' : 'Nessuna sessione precedente salvata.'}</div>`;
    return;
  }
  el.innerHTML = dates
    .map((d) => {
      const rows = byDate.get(d);
      const summary = getSessionSummary(d);
      const exList = [...new Set(rows.map((r) => r.exercise))].join(', ');
      return `<button type="button" class="history-card btn-reset-card" data-open-history-date="${escapeHtml(d)}">
        <strong class="mono">${escapeHtml(d)}</strong> · <span class="accent">${escapeHtml(rows[0].sessionType || 'SA')}</span> · ${rows.length} ${en ? 'sets' : 'serie'} ${summary ? `· <span style="color:var(--green);">${en ? '✓ Confirmed' : '✓ Confermato'}</span>` : ''}<br/>
        <span class="muted-text">${escapeHtml(exList)}</span>
        ${summary && summary.notes ? `<div class="muted-text" style="margin-top:3px;">${en ? 'Notes' : 'Note'}: ${escapeHtml(summary.notes)}</div>` : ''}
      </button>`;
    })
    .join('');
}

function repeatLastWorkout() {
  const real = getRealWorkouts();
  const prevDates = [...new Set(real.filter((w) => w.date !== state.activeDate).map((w) => w.date))].sort().reverse();
  if (prevDates.length === 0) {
    showToast(currentLang() === 'en' ? 'No previous workout to repeat' : 'Nessun allenamento precedente da ripetere');
    return;
  }
  const lastDate = prevDates[0];
  const lastSets = real.filter((w) => w.date === lastDate);
  const uniqueEx = [...new Set(lastSets.map((s) => s.exercise))];
  const banner = document.getElementById('repeatBanner');
  banner.classList.remove('hidden');
  banner.innerHTML =
    `<span class="field-label" style="align-self:center;margin-right:4px;">ULTIMA (${escapeHtml(String(lastDate || '').slice(5))}):</span>` +
    uniqueEx.map((ex) => `<button type="button" class="pill" data-repeat-ex="${escapeHtml(ex)}">${escapeHtml(ex)}</button>`).join('');
  selectExercise(uniqueEx[0]);
  showToast(`Caricati ${uniqueEx.length} esercizi del ${lastDate}`);
}

// ==================== PLANNER, CALENDAR & SMART STREAK ====================
const IT_MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const IT_DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];

function formatDateIt(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const days = L('daysFull');
  const months = L('months');
  return `${days[new Date(y, m - 1, d).getDay()]} ${d} ${months[m - 1]}`;
}

function isBreakRow(p) {
  return Boolean(p && (p.sessionType === 'BREAK' || p.exercise === '__BREAK__'));
}

function getBreakRows(plansArr = state.plans) {
  return (plansArr || [])
    .filter(isBreakRow)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
}

function getActiveBreak(plansArr = state.plans) {
  const today = todayISO();
  const rows = getBreakRows(plansArr);
  for (let i = rows.length - 1; i >= 0; i--) {
    const b = rows[i];
    if (!b.date) continue;
    if (!b.targetValue || b.targetValue > today) return b;
  }
  return null;
}

function isDateInBreak(dateStr, plansArr = state.plans) {
  if (!dateStr) return false;
  const today = todayISO();
  for (const b of getBreakRows(plansArr)) {
    if (!b.date) continue;
    const end = b.targetValue || '';
    if (!end) {
      if (dateStr >= b.date && dateStr <= today) return true;
    } else if (dateStr >= b.date && dateStr < end) {
      return true;
    }
  }
  return false;
}

function diffDaysISO(startIso, endIso) {
  if (!startIso || !endIso) return 0;
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1, 12, 0, 0).getTime();
  const t2 = new Date(y2, m2 - 1, d2, 12, 0, 0).getTime();
  return Math.round((t2 - t1) / 86400000);
}

function computeSessionIntensity(sets) {
  const rated = (sets || [])
    .map((s) => Number(s.rpe))
    .filter((v) => Number.isFinite(v) && v >= 1 && v <= 10);
  if (rated.length === 0) return null;
  const avgRpe = rated.reduce((a, b) => a + b, 0) / rated.length;
  const pct = Math.min(100, Math.max(0, Math.round(avgRpe * 10)));
  let zone = 'easy';
  if (pct >= 85) zone = 'peak';
  else if (pct >= 75) zone = 'hard';
  else if (pct >= 60) zone = 'moderate';
  return {
    pct,
    avgRpe,
    zone,
    label: L(`intensity_${zone}`),
    ratedCount: rated.length,
  };
}

function renderIntensityHtml(info) {
  const en = currentLang() === 'en';
  const sub = en
    ? `Avg RPE ${info.avgRpe.toFixed(1)}/10 · ${info.ratedCount} rated ${info.ratedCount === 1 ? 'set' : 'sets'}`
    : `RPE medio ${info.avgRpe.toFixed(1)}/10 · ${info.ratedCount} ${info.ratedCount === 1 ? 'serie' : 'serie'} valutate`;
  return `
    <div class="intensity-meter-top">
      <span class="intensity-meter-label">${escapeHtml(L('intensity_label'))}</span>
      <span class="intensity-meter-val">
        <span class="mono">${info.pct}%</span>
        <span class="intensity-zone-pill">${escapeHtml(info.label)}</span>
      </span>
    </div>
    <div class="intensity-bar-track" aria-hidden="true">
      <div class="intensity-bar-fill" style="width:${info.pct}%"></div>
    </div>
    <div class="muted-text mono">${escapeHtml(sub)}</div>
  `;
}

function renderLiveIntensityMeter(todaySets) {
  const card = document.getElementById('liveIntensityCard');
  if (!card) return;
  const info = computeSessionIntensity(todaySets);
  if (!info || isWorkoutLocked(state.activeDate)) {
    card.classList.add('hidden');
    return;
  }
  card.className = `intensity-meter-box zone-${info.zone}`;
  document.getElementById('liveIntensityPct').textContent = `${info.pct}%`;
  document.getElementById('liveIntensityZone').textContent = info.label;
  document.getElementById('liveIntensityFill').style.width = `${info.pct}%`;
  const en = currentLang() === 'en';
  document.getElementById('liveIntensitySub').textContent = en
    ? `Avg RPE ${info.avgRpe.toFixed(1)}/10 · ${info.ratedCount} rated ${info.ratedCount === 1 ? 'set' : 'sets'}`
    : `RPE medio ${info.avgRpe.toFixed(1)}/10 · ${info.ratedCount} serie valutate`;
}

function renderSmartCoachHints() {
  const banner = document.getElementById('smartCoachHintBanner');
  const textEl = document.getElementById('smartCoachHintText');
  if (!banner || !textEl) return;
  if (isViewingOther() || !state.user) {
    banner.classList.add('hidden');
    return;
  }

  const today = todayISO();
  const realSets = getRealWorkouts();
  let hintId = '';
  let hintText = '';
  let isRecovery = false;

  // 1. Post-Break Ramp-Up hint (returned from a 5+ day break, < 2 sessions logged since return)
  const endedBreaks = getBreakRows().filter((b) => b.date && b.targetValue && b.targetValue <= today);
  if (endedBreaks.length > 0) {
    const lastBrk = endedBreaks[endedBreaks.length - 1];
    const breakDays = diffDaysISO(lastBrk.date, lastBrk.targetValue);
    const daysSinceReturn = diffDaysISO(lastBrk.targetValue, today);
    const postBreakDates = new Set(realSets.filter((w) => w.date >= lastBrk.targetValue).map((w) => w.date));
    if (breakDays >= 5 && daysSinceReturn >= 0 && daysSinceReturn <= 7 && postBreakDates.size < 2) {
      hintId = `ramp_${lastBrk.date}_${lastBrk.targetValue}`;
      hintText = L('hint_ramp_up');
      isRecovery = false;
    }
  }

  // 2. Peak Intensity Recovery hint (last 3 consecutive rated sessions all >= 85%)
  if (!hintId) {
    const byDate = new Map();
    for (const w of realSets) {
      if (!w.date) continue;
      if (!byDate.has(w.date)) byDate.set(w.date, []);
      byDate.get(w.date).push(w);
    }
    const recentDates = [...byDate.keys()].sort().reverse();
    const ratedSessions = [];
    for (const d of recentDates) {
      const info = computeSessionIntensity(byDate.get(d));
      if (info) ratedSessions.push({ date: d, pct: info.pct });
      if (ratedSessions.length >= 3) break;
    }
    if (ratedSessions.length === 3 && ratedSessions.every((s) => s.pct >= 85)) {
      hintId = `peak3_${ratedSessions[0].date}`;
      hintText = L('hint_peak_recovery');
      isRecovery = true;
    }
  }

  let dismissed = '';
  try { dismissed = sessionStorage.getItem('busasw_hint_dismissed') || ''; } catch {}
  if (!hintId || dismissed === hintId) {
    banner.classList.add('hidden');
    return;
  }
  banner.dataset.hintId = hintId;
  banner.classList.toggle('is-recovery', isRecovery);
  textEl.textContent = hintText;
  banner.classList.remove('hidden');
}

async function startStreakBreak() {
  if (isViewingOther() || !state.user) return;
  if (getActiveBreak()) return;
  const startDate = todayISO();
  const breakEntry = {
    id: `break_${state.user.id}_${startDate}`,
    userId: state.user.id,
    date: startDate,
    sessionName: 'Break',
    sessionType: 'BREAK',
    order: 0,
    exercise: '__BREAK__',
    targetSets: 0,
    metricType: 'sec',
    targetValue: '',
    load: '',
    restSec: 0,
    notes: '',
    completed: false,
    assignedByCoach: false,
  };
  state.plans = state.plans.filter((p) => p.id !== breakEntry.id);
  state.plans.push(breakEntry);
  const { error } = await upsertPlanDB(breakEntry);
  if (checkSbError(error)) {
    state.plans = state.plans.filter((p) => p.id !== breakEntry.id);
    return;
  }
  renderCalendar();
  renderTodayPlanRunner();
  renderSmartCoachHints();
  showToast(L('break_started_toast'));
}

async function resolveActiveBreakOnDate(returnDate) {
  if (!returnDate || isViewingOther() || !state.user) return;
  const breaks = getBreakRows();
  let changed = false;
  for (const b of breaks) {
    if (!b.date || returnDate < b.date) continue;
    const isOpen = !b.targetValue;
    const isEarlierReturn = Boolean(b.targetValue && returnDate < b.targetValue);
    if (isOpen || isEarlierReturn) {
      b.targetValue = returnDate;
      b.completed = true;
      await upsertPlanDB(b);
      changed = true;
    }
  }
  if (changed) {
    renderCalendar();
    renderSmartCoachHints();
    showToast(L('break_ended_toast'));
  }
}

function isRestDay(dateStr) {
  return state.plans.some((p) => p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__'));
}

function getPlanForDate(dateStr) {
  return state.plans
    .filter((p) => p.date === dateStr && p.sessionType !== 'REST' && p.exercise !== '__REST__' && !isBreakRow(p))
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

function getDayState(dateStr) {
  if (getRealWorkouts().some((w) => w.date === dateStr)) return 'done';
  if (isRestDay(dateStr)) return 'rest';
  if (getPlanForDate(dateStr).length > 0) return 'plan';
  if (isDateInBreak(dateStr)) return 'break';
  return 'empty';
}

function computeStreakStats(workoutsArr = state.workouts, plansArr = state.plans) {
  const MAX_CONSEC_REST = 2;
  const today = todayISO();
  const workoutSet = new Set();
  const restSet = new Set();
  for (const w of workoutsArr) {
    if (!isSummaryRow(w) && w.date && w.date <= today) workoutSet.add(w.date);
  }
  for (const p of plansArr) {
    if (p.date && p.date <= today && (p.sessionType === 'REST' || p.exercise === '__REST__') && !workoutSet.has(p.date)) {
      restSet.add(p.date);
    }
  }

  const isFrozenNow = Boolean(getActiveBreak(plansArr)) && !workoutSet.has(today);
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let current = 0;
  let consecRest = 0;
  let hasRealWorkout = false;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!workoutSet.has(toISO(cursor)) && !restSet.has(toISO(cursor)) && !isDateInBreak(toISO(cursor), plansArr)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let guard = 0;
  while (guard < 2000) {
    guard++;
    const iso = toISO(cursor);
    if (workoutSet.has(iso)) {
      current++;
      consecRest = 0;
      hasRealWorkout = true;
    } else if (isDateInBreak(iso, plansArr)) {
      // Break day freezes/pauses streak: neither adds to count nor breaks it
    } else if (restSet.has(iso) && consecRest < MAX_CONSEC_REST) {
      current++;
      consecRest++;
    } else {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  if (!hasRealWorkout) current = 0;

  const sorted = [...new Set([...workoutSet, ...restSet])].sort();
  let best = 0, run = 0, prevIso = null, runRest = 0, runHasWorkout = false;
  for (const iso of sorted) {
    let bridged = false;
    if (prevIso !== null) {
      const gap = diffDaysISO(prevIso, iso);
      if (gap === 1) {
        bridged = true;
      } else if (gap > 1 && gap <= 365) {
        // Check if every intervening day was covered by a Break freeze
        bridged = true;
        const [y, m, d] = prevIso.split('-').map(Number);
        const step = new Date(y, m - 1, d, 12, 0, 0);
        for (let k = 1; k < gap; k++) {
          step.setDate(step.getDate() + 1);
          if (!isDateInBreak(toISO(step), plansArr)) {
            bridged = false;
            break;
          }
        }
      }
    }
    if (!bridged) {
      run = 0;
      runRest = 0;
      runHasWorkout = false;
    }
    if (workoutSet.has(iso)) {
      run++;
      runRest = 0;
      runHasWorkout = true;
    } else if (runRest < MAX_CONSEC_REST) {
      run++;
      runRest++;
    } else {
      run = 0;
      runRest = 0;
      runHasWorkout = false;
    }
    if (runHasWorkout && run > best) best = run;
    prevIso = iso;
  }

  const prefix = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-`;
  const monthWorkouts = new Set(workoutsArr.filter((w) => !isSummaryRow(w) && w.date && w.date.startsWith(prefix)).map((w) => w.date)).size;
  const monthRest = new Set(plansArr.filter((p) => p.date && p.date.startsWith(prefix) && (p.sessionType === 'REST' || p.exercise === '__REST__')).map((p) => p.date)).size;
  return { current, best, monthWorkouts, monthRest, isFrozenNow };
}

function formatPlanTargetVal(metricType, targetValue, short = false) {
  if (metricType === 'max') return 'MAX';
  if (metricType === 'sec') return `${targetValue || '—'}s`;
  return `${targetValue || '—'}${short ? 'r' : ' reps'}`;
}

function formatComboStep(s) {
  if (!s) return '';
  if (s.metric === 'max') return `MAX ${s.exercise}`;
  return `${s.value}${s.metric === 'sec' ? 's' : ''} ${s.exercise}`;
}

function renderTodayPlanRunner() {
  const card = document.getElementById('todayPlanCard');
  const listEl = document.getElementById('todayPlanList');
  const bodyEl = document.getElementById('todayPlanBody');
  const toggleBtn = document.getElementById('btnToggleTodayPlan');
  const ratioEl = document.getElementById('todayPlanRatio');
  const fillEl = document.getElementById('todayPlanProgressFill');
  if (isWorkoutLocked(state.activeDate) || isViewingOther()) {
    card.classList.add('hidden');
    return;
  }
  const items = getPlanForDate(state.activeDate);
  if (isRestDay(state.activeDate) && items.length === 0) {
    card.classList.remove('hidden');
    document.getElementById('todayPlanTitle').textContent = currentLang() === 'en' ? 'Rest Day — Recovery & CNS' : 'Rest Day — Recupero & SNC';
    if (ratioEl) ratioEl.textContent = 'REST';
    if (fillEl) fillEl.style.width = '100%';
    if (bodyEl) bodyEl.classList.add('hidden');
    if (toggleBtn) toggleBtn.classList.remove('open');
    const qRow = document.getElementById('todayPlanQuickRow');
    if (qRow) qRow.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }
  if (items.length === 0) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  const qRow = document.getElementById('todayPlanQuickRow');
  if (qRow) qRow.classList.remove('hidden');
  const coachTag = items.some((i) => i.assignedByCoach) ? ' · COACH' : '';
  document.getElementById('todayPlanTitle').textContent = `${items[0].sessionName || 'Sessione'} (${items[0].sessionType || 'SA'}${coachTag})`;

  let totalTargetSets = 0;
  let totalDoneSets = 0;
  listEl.innerHTML = items
    .map((it) => {
      const doneCount = getRealWorkouts().filter((w) => w.date === state.activeDate && w.exercise.toLowerCase() === it.exercise.toLowerCase()).length;
      const target = Number(it.targetSets) || 4;
      totalTargetSets += target;
      totalDoneSets += Math.min(doneCount, target);
      const isDone = doneCount >= target;
      const isActive = it.exercise.toLowerCase() === state.activeExercise.toLowerCase();
      const targetStr = [it.metricType === 'max' || it.targetValue ? formatPlanTargetVal(it.metricType, it.targetValue, false) : '', it.load, it.restSec ? `Rec ${formatSecClock(it.restSec)}` : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="plan-runner-item ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}" data-run-plan-id="${escapeHtml(it.id)}">
        <div class="plan-item-main">
          <span class="plan-item-title">${escapeHtml(it.exercise)}</span>
          <span class="plan-item-sub">${escapeHtml(targetStr || it.notes || 'Tocca per caricare')}</span>
        </div>
        <span class="plan-progress-pill mono ${isDone ? 'done' : ''}">${doneCount}/${target}${isDone ? ' ✓' : ''}</span>
      </button>`;
    })
    .join('');

  const pct = totalTargetSets > 0 ? Math.min(100, Math.round((totalDoneSets / totalTargetSets) * 100)) : 0;
  if (ratioEl) {
    ratioEl.textContent = `${totalDoneSets}/${totalTargetSets}`;
    ratioEl.classList.toggle('done', totalTargetSets > 0 && totalDoneSets >= totalTargetSets);
  }
  if (fillEl) fillEl.style.width = `${pct}%`;
  if (bodyEl) bodyEl.classList.toggle('hidden', !state.todayPlanOpen);
  if (toggleBtn) {
    toggleBtn.classList.toggle('open', Boolean(state.todayPlanOpen));
    toggleBtn.setAttribute('aria-expanded', String(Boolean(state.todayPlanOpen)));
  }
}

function renderCalendar() {
  const stats = computeStreakStats();
  const unit = currentLang() === 'en' ? 'd' : 'g';
  const hdrStreak = document.getElementById('headerStreakVal');
  const hdrPill = document.getElementById('headerStreakPill');
  if (hdrStreak) hdrStreak.textContent = `${stats.isFrozenNow ? '❄ ' : ''}${stats.current}${unit}`;
  if (hdrPill) hdrPill.classList.toggle('is-frozen', Boolean(stats.isFrozenNow));
  document.getElementById('streakCount').textContent = String(stats.current);
  document.getElementById('streakFrozenBadge')?.classList.toggle('hidden', !stats.isFrozenNow);

  const activeBreak = getActiveBreak();
  const breakRow = document.getElementById('streakBreakRow');
  const btnBreak = document.getElementById('btnStartBreak');
  const breakNotice = document.getElementById('breakActiveNotice');
  if (breakRow) breakRow.classList.toggle('hidden', isViewingOther() && !activeBreak);
  if (btnBreak) btnBreak.classList.toggle('hidden', Boolean(activeBreak) || isViewingOther());
  if (breakNotice) breakNotice.classList.toggle('hidden', !activeBreak);

  document.getElementById('monthWorkoutsCount').textContent = String(stats.monthWorkouts);
  document.getElementById('monthRestCount').textContent = String(stats.monthRest);
  document.getElementById('bestStreakCount').textContent = `${stats.best}${unit}`;
  document.getElementById('calMonthTitle').textContent = `${L('months')[state.calMonth]} ${state.calYear}`;

  const copyBanner = document.getElementById('copyModeBanner');
  if (state.copySourceDate) {
    copyBanner.classList.remove('hidden');
    document.getElementById('copySourceLabel').textContent = state.copySourceDate.slice(5);
  } else {
    copyBanner.classList.add('hidden');
  }

  const startOffset = (new Date(state.calYear, state.calMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();
  const today = todayISO();
  let html = '';
  for (let i = 0; i < startOffset; i++) html += `<div class="cal-cell empty"></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const st = getDayState(iso);
    const hasFb = Boolean(getFeedbackForDate(iso));
    let tag = st === 'done' ? '✓' : st === 'rest' ? 'REST' : st === 'break' ? '❄' : st === 'plan' ? (getPlanForDate(iso)[0]?.sessionType || '•') : '';
    if (hasFb) tag += ' ·';
    const stateLbl = st === 'done' ? (currentLang() === 'en' ? 'completed' : 'completato') : st === 'rest' ? 'Rest Day' : st === 'break' ? (currentLang() === 'en' ? 'streak break' : 'pausa streak') : st === 'plan' ? (currentLang() === 'en' ? 'planned' : 'pianificato') : (currentLang() === 'en' ? 'free' : 'libero');
    html += `<button type="button" class="cal-cell state-${st} ${iso === today ? 'today' : ''}" data-cal-date="${iso}" aria-label="${escapeHtml(formatDateIt(iso))} — ${escapeHtml(stateLbl)}">
      <span class="cal-day-num mono" aria-hidden="true">${day}</span>
      <span class="cal-day-tag" aria-hidden="true">${escapeHtml(tag)}</span>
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
  const summary = getSessionSummary(dateStr);
  const fb = getFeedbackForDate(dateStr);

  const en = currentLang() === 'en';
  document.getElementById('dayModalTitle').textContent = formatDateIt(dateStr);
  const badge = document.getElementById('dayModalStatusBadge');
  badge.textContent = st === 'done' ? (en ? 'COMPLETED' : 'COMPLETATO') : st === 'rest' ? 'REST DAY' : st === 'plan' ? (en ? 'PLANNED' : 'PIANIFICATO') : (en ? 'FREE' : 'LIBERO');
  badge.className = `status-badge ${st === 'done' ? 'status-pub' : st === 'plan' ? 'status-wip' : 'status-plan'}`;

  const fbBox = document.getElementById('dayCoachFeedbackBox');
  if (fb && fb.note) {
    fbBox.classList.remove('hidden');
    document.getElementById('dayCoachFeedbackText').textContent = fb.note;
  } else {
    fbBox.classList.add('hidden');
  }

  const writeFb = document.getElementById('dayCoachWriteBlock');
  writeFb.classList.toggle('hidden', !isViewingOther());
  if (isViewingOther()) {
    document.getElementById('dayCoachFeedbackInput').value = fb ? fb.note : '';
  }

  document.getElementById('dayRestNotice').classList.toggle('hidden', !rest);
  document.getElementById('dayPlanControls').classList.toggle('hidden', rest);

  if (!rest) {
    document.getElementById('planDayCount').textContent = String(items.length);
    document.getElementById('planSessionType').value = items[0]?.sessionType || 'SA';
    document.getElementById('planSessionName').value = items[0]?.sessionName || '';
    const listEl = document.getElementById('planDayList');
    if (items.length === 0) {
      listEl.innerHTML = `<div class="empty-state">${en ? 'No exercises scheduled.<br/>Tap <strong>+ Exercise</strong> or mark <strong>🌙 Rest Day</strong>.' : 'Nessun esercizio in programma.<br/>Premi <strong>+ Esercizio</strong> o segna <strong>🌙 Rest Day</strong>.'}</div>`;
    } else {
      listEl.innerHTML = items
        .map((it, idx) => {
          const meta = [`${it.targetSets} × ${formatPlanTargetVal(it.metricType, it.targetValue, false)}`, it.load, `Rec ${formatSecClock(it.restSec || 180)}`].filter(Boolean).join(' · ');
          return `<div class="plan-item-card">
            <div class="plan-item-main">
              <span class="plan-item-title"><span class="accent mono">${idx + 1}.</span> ${escapeHtml(it.exercise)} ${it.assignedByCoach ? '<span class="badge-sa">COACH</span>' : ''}</span>
              <span class="plan-item-sub mono">${escapeHtml(meta)}</span>
              ${it.notes ? `<span class="plan-item-sub">"${escapeHtml(it.notes)}"</span>` : ''}
            </div>
            <div class="plan-item-actions">
              <button type="button" class="plan-act-btn" data-plan-move="-1" data-plan-id="${escapeHtml(it.id)}" aria-label="${escapeHtml(L('a11y_move_up'))} ${escapeHtml(it.exercise)}"><span aria-hidden="true">↑</span></button>
              <button type="button" class="plan-act-btn" data-plan-move="1" data-plan-id="${escapeHtml(it.id)}" aria-label="${escapeHtml(L('a11y_move_down'))} ${escapeHtml(it.exercise)}"><span aria-hidden="true">↓</span></button>
              <button type="button" class="plan-act-btn" data-plan-edit="${escapeHtml(it.id)}" aria-label="${escapeHtml(L('a11y_edit_item'))} ${escapeHtml(it.exercise)}"><span aria-hidden="true">✎</span></button>
              <button type="button" class="plan-act-btn" data-plan-del="${escapeHtml(it.id)}" aria-label="${escapeHtml(L('a11y_del_item'))} ${escapeHtml(it.exercise)}"><span aria-hidden="true">✕</span></button>
            </div>
          </div>`;
        })
        .join('');
    }
  }

  const logBlock = document.getElementById('dayLoggedBlock');
  const dayIntBox = document.getElementById('dayIntensityBox');
  if (logged.length > 0 || summary) {
    logBlock.classList.remove('hidden');
    if (dayIntBox) {
      const info = computeSessionIntensity(logged);
      if (info) {
        dayIntBox.className = `intensity-meter-box zone-${info.zone}`;
        dayIntBox.innerHTML = renderIntensityHtml(info);
        dayIntBox.classList.remove('hidden');
      } else {
        dayIntBox.classList.add('hidden');
      }
    }
    const viewed = getViewedProfile() || state.profile;
    const rawPLabels = (viewed && viewed.pain_labels) || ['Dolore 1', 'Dolore 2'];
    const pLabels = rawPLabels.map((lbl) => {
      if (!en) return lbl;
      const low = String(lbl || '').toLowerCase();
      if (low === 'fastidio / dolore') return 'Discomfort / Pain';
      if (low === 'spalla / gomito') return 'Shoulder / Elbow';
      if (low === 'dolore 1') return 'Pain 1';
      if (low === 'dolore 2') return 'Pain 2';
      return lbl;
    });
    const setsWord = en ? 'sets' : 'serie';
    const byEx = new Map();
    for (const s of logged) {
      if (!byEx.has(s.exercise)) byEx.set(s.exercise, []);
      byEx.get(s.exercise).push(s);
    }
    let html = summary && summary.notes ? `<div class="history-card"><strong>${en ? 'Session notes:' : 'Note sessione:'}</strong> ${escapeHtml(summary.notes)}</div>` : '';
    for (const [ex, sets] of byEx.entries()) {
      const summaryVals = sets.map((s) => `${s.value}${s.metricType === 'sec' ? 's' : 'r'}`).join(', ');
      const detailRows = sets
        .map((s) => {
          const valStr = s.metricType === 'sec' ? `${s.value}s` : `${s.value} reps`;
          const metaParts = [];
          if (s.load) metaParts.push(s.load);
          if (s.rpe !== '' && s.rpe !== null && s.rpe !== undefined) metaParts.push(`RPE ${s.rpe}`);
          if (Number(s.latPain) > 0) metaParts.push(`${pLabels[0]} ${s.latPain}/10`);
          if (Number(s.bicepPain) > 0) metaParts.push(`${pLabels[1]} ${s.bicepPain}/10`);
          if (s.notes) metaParts.push(`"${s.notes}"`);
          return `<div class="history-detail-row">
            <span class="mono"><strong>Set ${s.setNumber}:</strong> ${escapeHtml(valStr)}</span>
            <span class="history-detail-sub">${escapeHtml(metaParts.join(' · ') || '—')}</span>
          </div>`;
        })
        .join('');
      html += `<details class="history-card history-expandable">
        <summary class="history-sum">
          <div><strong>${escapeHtml(ex)}</strong> <span class="muted-text">(${sets.length} ${setsWord})</span></div>
          <span class="mono history-vals">${escapeHtml(summaryVals)} ▾</span>
        </summary>
        <div class="history-detail-list">${detailRows}</div>
      </details>`;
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

async function upsertPlanDB(p) {
  const { error } = await sb.from('plans').upsert(
    {
      id: p.id,
      user_id: p.userId || state.viewingUserId || state.user.id,
      date: p.date,
      session_name: p.sessionName || '',
      session_type: p.sessionType || 'SA',
      sort_order: Number(p.order) || 1,
      exercise: p.exercise,
      target_sets: Number(p.targetSets) || 4,
      metric_type: p.metricType || 'sec',
      target_value: String(p.targetValue || ''),
      load: p.load || '',
      rest_sec: Number(p.restSec) || 180,
      notes: p.notes || '',
      completed: Boolean(p.completed),
      assigned_by_coach: Boolean(p.assignedByCoach),
    },
    { onConflict: 'id' }
  );
  if (!error && !isBreakRow(p) && p.sessionType !== 'REST' && p.exercise !== '__REST__' && !isViewingOther()) {
    resolveActiveBreakOnDate(p.date).catch(() => {});
  }
  return { error };
}

async function setRestDay(dateStr, enable) {
  const targetUserId = state.viewingUserId || state.user.id;
  const restId = `rest_${targetUserId}_${dateStr}`;
  if (enable) {
    const existing = getPlanForDate(dateStr);
    for (const it of existing) await sb.from('plans').delete().eq('id', it.id);
    state.plans = state.plans.filter((p) => p.date !== dateStr || isBreakRow(p));
    const restEntry = {
      id: restId,
      userId: targetUserId,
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
      assignedByCoach: isViewingOther(),
    };
    state.plans.push(restEntry);
    await upsertPlanDB(restEntry);
    showToast(`${dateStr} segnato come Rest Day`);
  } else {
    const restItems = state.plans.filter((p) => p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__'));
    for (const it of restItems) await sb.from('plans').delete().eq('id', it.id);
    state.plans = state.plans.filter((p) => !(p.date === dateStr && (p.sessionType === 'REST' || p.exercise === '__REST__')));
    showToast('Rest Day rimosso');
  }
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
}

async function pasteCopiedSessionTo(destDate) {
  const srcDate = state.copySourceDate;
  if (!srcDate || srcDate === destDate) return;
  if (isRestDay(srcDate)) {
    await setRestDay(destDate, true);
    return;
  }
  const srcItems = getPlanForDate(srcDate);
  if (srcItems.length === 0) return;
  if (isRestDay(destDate)) await setRestDay(destDate, false);
  const existingCount = getPlanForDate(destDate).length;
  const targetUserId = state.viewingUserId || state.user.id;
  for (let idx = 0; idx < srcItems.length; idx++) {
    const copy = {
      ...srcItems[idx],
      id: `plan_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      userId: targetUserId,
      date: destDate,
      order: existingCount + idx + 1,
      completed: false,
      assignedByCoach: isViewingOther(),
    };
    state.plans.push(copy);
    await upsertPlanDB(copy);
  }
  renderPlannerTab();
  renderTodayPlanRunner();
  showToast(`Sessione copiata sul ${destDate} ✓`);
}

async function saveDaySessionMeta() {
  if (!state.planDate || !state.user) return;
  const items = getPlanForDate(state.planDate);
  if (items.length === 0) return;
  const newName = document.getElementById('planSessionName').value.trim();
  const newType = document.getElementById('planSessionType').value || 'SA';
  const changed = items.some((it) => (it.sessionName || '') !== newName || (it.sessionType || 'SA') !== newType);
  if (!changed) return;
  const targetUserId = state.viewingUserId || state.user.id;
  for (const it of items) {
    it.sessionName = newName;
    it.sessionType = newType;
  }
  renderPlannerTab();
  renderTodayPlanRunner();
  await sb
    .from('plans')
    .update({ session_name: newName, session_type: newType })
    .eq('user_id', targetUserId)
    .eq('date', state.planDate)
    .neq('session_type', 'REST')
    .neq('session_type', 'BREAK');
}

function renderPlannerTab() {
  renderCalendar();
  const upEl = document.getElementById('upcomingPlansList');
  const en = currentLang() === 'en';
  const byDate = new Map();
  for (const p of state.plans) {
    if (p.sessionType === 'REST' || p.exercise === '__REST__' || isBreakRow(p)) continue;
    if (!byDate.has(p.date)) byDate.set(p.date, []);
    byDate.get(p.date).push(p);
  }
  const loggedByDate = new Map();
  for (const w of getRealWorkouts()) {
    if (!loggedByDate.has(w.date)) loggedByDate.set(w.date, []);
    loggedByDate.get(w.date).push(w);
  }
  const allDates = new Set([...byDate.keys(), ...loggedByDate.keys()]);
  const plannedDates = [...allDates].filter((d) => byDate.has(d) && getDayState(d) !== 'done').sort();
  const completedDates = [...allDates].filter((d) => getDayState(d) === 'done').sort().reverse().slice(0, 10);

  if (plannedDates.length === 0 && completedDates.length === 0) {
    upEl.innerHTML = `<div class="empty-state">${en ? 'Tap any day on the calendar above to schedule a workout or Rest Day.' : 'Tocca qualsiasi giorno sul calendario sopra per programmare un allenamento o un Rest Day.'}</div>`;
    return;
  }
  const exWord = en ? 'exercises' : 'esercizi';
  const setsWord = en ? 'sets' : 'serie';
  const openWord = en ? 'Open / Details →' : 'Apri / Dettagli →';

  const renderPlanCard = (d, isDone) => {
    const planRows = (byDate.get(d) || []).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    const logRows = loggedByDate.get(d) || [];
    const sessType = (planRows[0] && planRows[0].sessionType) || (logRows[0] && logRows[0].sessionType) || 'SA';
    const title = (planRows[0] && planRows[0].sessionName) || `${en ? 'Session' : 'Sessione'} ${sessType}`;
    const countLabel = planRows.length > 0 ? `${planRows.length} ${exWord}` : `${logRows.length} ${setsWord}`;
    const rowsHtml = planRows.length > 0
      ? planRows
          .map((r, i) => {
            const val = `${r.targetSets}×${formatPlanTargetVal(r.metricType, r.targetValue, true)}`;
            const extra = r.load ? ` · ${r.load}` : '';
            return `<div class="up-plan-row">
              <span class="up-plan-ex"><span class="accent mono">${i + 1}.</span> ${escapeHtml(r.exercise)}</span>
              <span class="up-plan-meta mono">${escapeHtml(val + extra)}</span>
            </div>`;
          })
          .join('')
      : [...new Set(logRows.map((r) => r.exercise))]
          .map((exName, i) => {
            const exSets = logRows.filter((r) => r.exercise === exName);
            const vals = exSets.map((s) => `${s.value}${s.metricType === 'sec' ? 's' : 'r'}`).join(', ');
            return `<div class="up-plan-row">
              <span class="up-plan-ex"><span class="accent mono">${i + 1}.</span> ${escapeHtml(exName)}</span>
              <span class="up-plan-meta mono">${escapeHtml(vals)}</span>
            </div>`;
          })
          .join('');
    const badgeCls = isDone ? 'status-badge status-pub mono' : 'badge-sa mono';
    const badgeTxt = isDone ? `✓ ${d} · ${sessType}` : `${d} · ${sessType}`;
    return `<div class="social-card up-plan-card">
      <button type="button" class="up-plan-head" data-toggle-plan-card="${escapeHtml(d)}">
        <div class="social-card-top">
          <span class="${badgeCls}">${escapeHtml(badgeTxt)}</span>
          <span class="badge-set mono">${countLabel} ▾</span>
        </div>
        <div class="social-title">${escapeHtml(title)}</div>
      </button>
      <div class="up-plan-body hidden" data-plan-card-body="${escapeHtml(d)}">
        ${rowsHtml}
        <div style="margin-top:6px;display:flex;justify-content:flex-end;">
          <button type="button" class="btn-ghost-sm" data-open-plan-date="${escapeHtml(d)}">${openWord}</button>
        </div>
      </div>
    </div>`;
  };

  let html = '';
  if (plannedDates.length > 0) {
    html += `<div class="section-label" style="margin:4px 2px 2px;">${en ? 'SCHEDULED SESSIONS' : 'SESSIONI PIANIFICATE'} (${plannedDates.length})</div>`;
    html += plannedDates.map((d) => renderPlanCard(d, false)).join('');
  }
  if (completedDates.length > 0) {
    html += `<div class="section-label" style="margin:12px 2px 2px;color:var(--green);">${en ? 'COMPLETED SESSIONS' : 'SESSIONI COMPLETATE'} (${completedDates.length})</div>`;
    html += completedDates.map((d) => renderPlanCard(d, true)).join('');
  }
  upEl.innerHTML = html;
}

function renderPlanExSuggestions() {
  const raw = document.getElementById('planExName').value.trim();
  const box = document.getElementById('planExSuggestions');
  const q = raw.toLowerCase();
  if (!q) {
    box.classList.add('hidden');
    document.getElementById('planExName')?.setAttribute('aria-expanded', 'false');
    return;
  }
  const matches = state.exercises.filter((ex) => ex.name.toLowerCase().includes(q) || (ex.category || '').toLowerCase().includes(q)).slice(0, 10);
  const comboMatches = state.combos
    .filter((c) => c.name.toLowerCase().includes(q))
    .slice(0, 4);
  const exactMatch =
    state.exercises.some((ex) => ex.name.toLowerCase() === q) ||
    state.combos.some((c) => c.name.toLowerCase() === q);

  let html = comboMatches
    .map((c) => {
      const prefix = c.kind === 'combo' ? '[COMBO]' : '[CIRCUITO]';
      const stepsStr = (c.steps || []).map((s) => `${s.value}${s.metric === 'sec' ? 's' : ''} ${s.exercise}`).join(c.kind === 'combo' ? ' → ' : ' · ');
      return `<button type="button" class="ac-item" data-ac-pick="${escapeHtml(prefix + ' ' + c.name)}">
        <div><div class="ex-item-name">⚡ ${escapeHtml(c.name)}</div><div class="ex-item-meta">${escapeHtml(stepsStr)}</div></div>
        <span class="badge-sa">${c.kind === 'combo' ? 'COMBO' : 'CIRC'}</span>
      </button>`;
    })
    .join('');

  html += matches
    .map((ex) => `<button type="button" class="ac-item" data-ac-pick="${escapeHtml(ex.name)}">
      <div><div class="ex-item-name">${escapeHtml(ex.name)}</div><div class="ex-item-meta">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)}</div></div>
      <span class="${getBadgeClass(ex.type)}">${escapeHtml(ex.type || 'SA')}</span>
    </button>`)
    .join('');

  if (matches.length === 0 && comboMatches.length === 0) {
    const en = currentLang() === 'en';
    html = `<div class="muted-text" style="padding:6px 8px;">${en ? 'No exercise or combo found for' : 'Nessun esercizio o combo trovata per'} "${escapeHtml(raw)}".</div>
      <button type="button" class="ac-create" data-ac-create="${escapeHtml(raw)}">+ ${en ? 'Add' : 'Aggiungi'} "${escapeHtml(raw)}" ${en ? 'to Database' : 'al Database'}</button>`;
  } else if (!exactMatch) {
    html += `<button type="button" class="ac-create" data-ac-create="${escapeHtml(raw)}">+ ${currentLang() === 'en' ? 'Create new exercise' : 'Crea nuovo esercizio'} "${escapeHtml(raw)}"</button>`;
  }
  box.innerHTML = html;
  box.classList.remove('hidden');
  document.getElementById('planExName')?.setAttribute('aria-expanded', 'true');
}

function openNewExerciseModal(prefillName = '', target = 'plan') {
  state.newExerciseTarget = target;
  document.getElementById('newExerciseForm').reset();
  document.getElementById('newExName').value = prefillName.trim();
  openModal('newExerciseModal');
}

function openPlanItemEditor(itemId = null) {
  document.getElementById('planItemForm').reset();
  document.getElementById('planExSuggestions').classList.add('hidden');
  const pins = getPinnedExerciseNames();
  document.getElementById('planPresetChips').innerHTML = pins
    .map((name) => `<button type="button" class="pill" data-plan-preset="${escapeHtml(name)}">${escapeHtml(name.length > 15 ? name.slice(0, 14) + '…' : name)}</button>`)
    .join('');

  if (itemId) {
    const it = state.plans.find((p) => p.id === itemId);
    if (!it) return;
    document.getElementById('planItemModalTitle').textContent = currentLang() === 'en' ? 'Edit planned exercise' : 'Modifica esercizio nel piano';
    document.getElementById('planItemId').value = it.id;
    document.getElementById('planExName').value = it.exercise;
    document.getElementById('planTargetSets').value = it.targetSets || 4;
    document.getElementById('planMetricType').value = it.metricType || 'sec';
    document.getElementById('planTargetVal').value = it.targetValue || '';
    document.getElementById('planLoad').value = it.load || '';
    document.getElementById('planRest').value = String(it.restSec || 180);
    document.getElementById('planNotes').value = it.notes || '';
  } else {
    document.getElementById('planItemModalTitle').textContent = currentLang() === 'en' ? 'Add exercise to plan' : 'Aggiungi esercizio al piano';
    document.getElementById('planItemId').value = '';
    document.getElementById('planTargetSets').value = '4';
    document.getElementById('planMetricType').value = 'sec';
    document.getElementById('planRest').value = '180';
  }
  syncPlanTargetField();
  openModal('planItemModal');
}

function syncPlanTargetField() {
  const m = document.getElementById('planMetricType');
  const v = document.getElementById('planTargetVal');
  if (!m || !v) return;
  const isMax = m.value === 'max';
  v.readOnly = isMax;
  v.style.opacity = isMax ? '0.65' : '';
  if (isMax) v.value = 'MAX';
  else if (v.value.trim().toUpperCase() === 'MAX') v.value = '';
}

async function movePlanItem(id, delta) {
  const items = getPlanForDate(state.planDate);
  const idx = items.findIndex((i) => i.id === id);
  const tIdx = idx + delta;
  if (idx < 0 || tIdx < 0 || tIdx >= items.length) return;
  const a = items[idx], b = items[tIdx];
  const tmp = a.order;
  a.order = b.order === tmp ? tmp + delta : b.order;
  b.order = tmp;
  await Promise.all([upsertPlanDB(a), upsertPlanDB(b)]);
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
}

async function deletePlanItem(id) {
  const { error } = await sb.from('plans').delete().eq('id', id);
  if (checkSbError(error)) return;
  state.plans = state.plans.filter((p) => p.id !== id);
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
  showToast('Esercizio rimosso dal piano');
}

// ==================== COACH OVERVIEW PANEL ====================
async function openCoachPanel() {
  if (!isCoach()) return;
  document.getElementById('coachInviteCodeInput').value = state.inviteCode;

  // Fetch lightweight workout summary across all athletes
  const { data: allW } = await sb.from('workouts').select('user_id, date, exercise, metric_type');
  const { data: allP } = await sb.from('plans').select('user_id, date, session_type, exercise');
  const today = todayISO();

  const athEl = document.getElementById('coachAthletesList');
  athEl.innerHTML = state.allProfiles
    .map((p) => {
      const pW = (allW || []).filter((w) => w.user_id === p.id).map(mapWorkoutFromDB);
      const pP = (allP || []).filter((pl) => pl.user_id === p.id).map(mapPlanFromDB);
      const st = computeStreakStats(pW, pP);
      const realW = pW.filter((w) => !isSummaryRow(w));
      const trainedToday = realW.some((w) => w.date === today);
      const lastDate = realW.length ? [...new Set(realW.map((w) => w.date))].sort().reverse()[0] : 'Mai';
      return `<div class="athlete-row">
        <div>
          <div class="plan-item-title">${escapeHtml(p.display_name)} ${p.role === 'coach' ? '<span class="badge-sa">COACH</span>' : ''}</div>
          <div class="plan-item-sub mono">Streak ${st.current}g · Oggi: ${trainedToday ? '✓' : '—'} · Ultimo: ${escapeHtml(lastDate)}</div>
        </div>
        <button type="button" class="btn-ghost-sm" data-coach-open-uid="${escapeHtml(p.id)}">Apri →</button>
      </div>`;
    })
    .join('');

  const pendEl = document.getElementById('coachPendingExList');
  if (state.pendingExercises.length === 0 && state.pendingCombos.length === 0) {
    pendEl.innerHTML = `<div class="empty-state">Nessun esercizio o combo in attesa di approvazione.</div>`;
  } else {
    const exHtml = state.pendingExercises
      .map((ex) => {
        const author = state.allProfiles.find((p) => p.id === ex.created_by)?.display_name || 'Atleta';
        return `<div class="pending-ex-card">
          <div>
            <span class="badge-set">ESERCIZIO</span> <strong>${escapeHtml(ex.name)}</strong> <span class="${ex.type === 'BA' ? 'badge-ba' : 'badge-sa'}">${escapeHtml(ex.type)}</span>
            <div class="plan-item-sub">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)} · proposto da ${escapeHtml(author)}</div>
          </div>
          <div class="form-row-2">
            <button type="button" class="btn-primary btn-md" data-approve-ex="${escapeHtml(ex.id)}">✓ Approva per tutti</button>
            <button type="button" class="btn-ghost-md" data-reject-ex="${escapeHtml(ex.id)}">✕ Resta privato</button>
          </div>
        </div>`;
      })
      .join('');
    const comboHtml = state.pendingCombos
      .map((cb) => {
        const author = state.allProfiles.find((p) => p.id === cb.created_by)?.display_name || 'Atleta';
        const isCirc = cb.kind === 'circuit';
        const stepsTxt = (cb.steps || []).map(formatComboStep).join(isCirc ? ' · ' : ' → ');
        return `<div class="pending-ex-card">
          <div>
            <span class="badge-sa">${isCirc ? 'CIRCUITO' : 'COMBO'}</span> <strong>${escapeHtml(cb.name)}</strong>
            <div class="plan-item-sub">${escapeHtml(stepsTxt)} · proposta da ${escapeHtml(author)}</div>
          </div>
          <div class="form-row-2">
            <button type="button" class="btn-primary btn-md" data-approve-combo="${escapeHtml(cb.id)}">✓ Approva nel DB</button>
            <button type="button" class="btn-ghost-md" data-reject-combo="${escapeHtml(cb.id)}">✕ Resta privata</button>
          </div>
        </div>`;
      })
      .join('');
    pendEl.innerHTML = exHtml + comboHtml;
  }

  openModal('coachModal');
}

// ==================== PERSONAL PRs PROFILE (v16 — 3 CATEGORIES + FREESTYLE) ====================
const FULL_SKILL_PRS = [
  { key: 'full_planche', label: 'Full Planche', unit: 's' },
  { key: 'full_front_lever', label: 'Full Front Lever', unit: 's' },
  { key: 'front_lever_touch', label: 'Front Lever Touch', unit: 's' },
  { key: 'back_lever', label: 'Back Lever', unit: 's' },
  { key: 'human_flag', label: 'Human Flag', unit: 's' },
  { key: 'maltese', label: 'Maltese', unit: 's' },
  { key: 'victorian', label: 'Victorian', unit: 's' },
  { key: 'iron_cross', label: 'Iron Cross', unit: 's' },
  { key: 'handstand', label: 'Freestanding Handstand', unit: 's' },
  { key: 'hspu_90', label: '90° HSPU', unit: 'reps' },
  { key: 'oap', label: 'One-Arm Pull-Up (OAP)', unit: 'reps' },
  { key: 'oahs', label: 'One-Arm Handstand (OAHS)', unit: 's' },
];

const FREESTYLE_SKILL_PRS = [
  { key: 'fs_180', label: '180' },
  { key: 'fs_360', label: '360' },
  { key: 'fs_540', label: '540' },
  { key: 'fs_720', label: '720' },
  { key: 'fs_900', label: '900' },
  { key: 'fs_swing_360', label: 'Swing 360' },
  { key: 'fs_xgrip_360', label: 'X-Grip 360' },
  { key: 'fs_dragon_360', label: 'Dragon 360' },
  { key: 'fs_tornado_360', label: 'Tornado 360' },
  { key: 'fs_switchblade', label: 'Switchblade' },
  { key: 'fs_bar_hop', label: 'Bar Hop' },
  { key: 'fs_dyn_mu', label: 'Dynamic Muscle-Up' },
  { key: 'fs_180_mu', label: '180 Muscle-Up' },
  { key: 'fs_360_mu', label: '360 Muscle-Up' },
  { key: 'fs_clap_mu', label: 'Clap Muscle-Up' },
  { key: 'fs_shrimp_flip', label: 'Shrimp Flip' },
  { key: 'fs_alley_oop', label: 'Alley-Oop' },
  { key: 'fs_geinger', label: 'Geinger' },
  { key: 'fs_front_flip_regrab', label: 'Front Flip Regrab' },
  { key: 'fs_back_flip_regrab', label: 'Back Flip Regrab' },
  { key: 'fs_front_roll', label: 'Front Roll' },
  { key: 'fs_back_roll', label: 'Back Roll' },
  { key: 'fs_giant', label: 'Giant' },
  { key: 'fs_deathspin', label: 'Deathspin' },
];

const STREET_BW_PRS = [
  { key: 'w_pull', label: 'Weighted Pull-Up (1RM)', unit: 'kg', prefix: '+' },
  { key: 'w_dip', label: 'Weighted Dip (1RM)', unit: 'kg', prefix: '+' },
  { key: 'w_mu', label: 'Weighted Muscle-Up (1RM)', unit: 'kg', prefix: '+' },
  { key: 'bw_pull', label: 'Bodyweight Pull-Up (Max Reps)', unit: ' reps', prefix: '' },
  { key: 'bw_dip', label: 'Bodyweight Dip (Max Reps)', unit: ' reps', prefix: '' },
  { key: 'bw_mu', label: 'Bodyweight Muscle-Up (Max Reps)', unit: ' reps', prefix: '' },
];

function countUnlockedFreestyle(prs = {}) {
  const fs = prs.freestyle || {};
  return FREESTYLE_SKILL_PRS.filter((s) => Boolean(fs[s.key])).length;
}

function computeAthleteRank(prs = {}) {
  const skills = prs.skills || {};
  const unlockedCount = FULL_SKILL_PRS.filter((s) => skills[s.key] && skills[s.key].unlocked && Number(skills[s.key].value) > 0).length;
  const eliteUnlocked = ['full_planche', 'maltese', 'victorian', 'iron_cross', 'hspu_90', 'oahs'].filter(
    (k) => skills[k] && skills[k].unlocked && Number(skills[k].value) > 0
  ).length;
  const fsCount = countUnlockedFreestyle(prs);
  const wPull = Number(prs.w_pull) || 0;
  if (eliteUnlocked >= 3 || (eliteUnlocked >= 2 && wPull >= 55) || fsCount >= 18) return 'PRO';
  if (eliteUnlocked >= 1 || unlockedCount >= 5 || wPull >= 45 || fsCount >= 12) return 'ELITE';
  if (unlockedCount >= 3 || wPull >= 30 || fsCount >= 6) return 'AVANZATO';
  if (unlockedCount >= 1 || (Number(prs.bw_mu) || 0) >= 1 || wPull >= 15 || fsCount >= 2) return 'INTERMEDIO';
  return 'BASE';
}

function updateFreestyleCounterUI() {
  const unlocked = document.querySelectorAll('#prFreestyleList .pr-lock-toggle.unlocked').length;
  const el = document.getElementById('prFreestyleCounter');
  if (el) el.textContent = `${unlocked} / ${FREESTYLE_SKILL_PRS.length}`;
}

function renderPRModalCategory() {
  const cat = state.prCat || 'static';
  document.querySelectorAll('#prCatGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.prcat === cat));
  document.getElementById('prPanelStatic').classList.toggle('hidden', cat !== 'static');
  document.getElementById('prPanelFreestyle').classList.toggle('hidden', cat !== 'freestyle');
  document.getElementById('prPanelStreet').classList.toggle('hidden', cat !== 'street');

  if (cat === 'freestyle') {
    const doesFs = state.doesFreestyleDraft === true;
    document.getElementById('prFreestylePrompt').classList.toggle('hidden', doesFs);
    document.getElementById('prFreestyleActiveWrap').classList.toggle('hidden', !doesFs);
    document.getElementById('chkDoesFreestyle').checked = doesFs;
    updateFreestyleCounterUI();
  }
}

function openPRModal() {
  const prs = (state.profile && state.profile.prs) || {};
  const skills = prs.skills || {};
  const fsMap = prs.freestyle || {};
  state.prCat = 'static';
  state.doesFreestyleDraft = Boolean(prs.does_freestyle || countUnlockedFreestyle(prs) > 0);

  document.getElementById('prRankBadge').textContent = `${L('pr_level_prefix')} ${computeAthleteRank(prs)}`;

  document.getElementById('prSkillsList').innerHTML = FULL_SKILL_PRS.map((s) => {
    const cur = skills[s.key] || { unlocked: false, value: '' };
    const isUnlocked = Boolean(cur.unlocked);
    return `<div class="pr-row" data-pr-key="${s.key}">
      <div class="pr-row-left">
        <span class="pr-row-name">${escapeHtml(s.label)}</span>
        <span class="ex-item-meta">${s.unit === 's' ? L('unit_sec_full') : L('unit_reps_full')}</span>
      </div>
      <div class="pr-row-right">
        <button type="button" class="pr-lock-toggle ${isUnlocked ? 'unlocked' : 'locked'}" data-pr-toggle="${s.key}">
          ${isUnlocked ? L('unlocked') : L('locked')}
        </button>
        <input type="number" step="0.5" min="0" class="pr-val-input mono" data-pr-input="${s.key}" aria-label="${escapeHtml(s.label)} (${escapeHtml(s.unit)})" value="${isUnlocked && cur.value !== '' ? escapeHtml(cur.value) : ''}" placeholder="${s.unit}" ${isUnlocked ? '' : 'disabled'} />
      </div>
    </div>`;
  }).join('');

  document.getElementById('prFreestyleList').innerHTML = FREESTYLE_SKILL_PRS.map((s) => {
    const isUnlocked = Boolean(fsMap[s.key]);
    return `<div class="pr-row" data-fs-key="${s.key}">
      <div class="pr-row-left">
        <span class="pr-row-name">${escapeHtml(s.label)}</span>
      </div>
      <div class="pr-row-right">
        <button type="button" class="pr-lock-toggle ${isUnlocked ? 'unlocked' : 'locked'}" data-fs-toggle="${s.key}">
          ${isUnlocked ? L('unlocked') : L('locked')}
        </button>
      </div>
    </div>`;
  }).join('');

  document.getElementById('prBwMu').value = prs.bw_mu ?? '';
  document.getElementById('prBwPull').value = prs.bw_pull ?? '';
  document.getElementById('prBwDip').value = prs.bw_dip ?? '';
  document.getElementById('prWMu').value = prs.w_mu ?? '';
  document.getElementById('prWPull').value = prs.w_pull ?? '';
  document.getElementById('prWDip').value = prs.w_dip ?? '';

  renderPRModalCategory();
  openModal('prModal');
}

// ==================== COMBOS & ENDURANCE CIRCUITS (v8/v16) ====================
function addComboStepRow(exName = '', val = 2, metric = 'reps') {
  refreshExercisesDatalist();
  const container = document.getElementById('comboStepsContainer');
  const row = document.createElement('div');
  row.className = 'combo-step-row';
  const ph = currentLang() === 'en' ? 'Skill (e.g. 360, Full Planche...)' : 'Esercizio (es. 360, Full Planche...)';
  const isMax = metric === 'max';
  row.innerHTML = `
    <input type="text" list="allExercisesDatalist" class="text-input cs-ex" aria-label="${escapeHtml(ph)}" placeholder="${ph}" value="${escapeHtml(exName)}" required />
    <input type="number" step="0.5" min="1" class="text-input mono cs-val" aria-label="${currentLang() === 'en' ? 'Step value' : 'Valore step'}" value="${isMax ? '' : escapeHtml(val)}" placeholder="${isMax ? 'MAX' : ''}" ${isMax ? 'disabled' : 'required'} />
    <select class="text-input cs-metric" aria-label="${currentLang() === 'en' ? 'Step unit' : 'Unità step'}">
      <option value="reps" ${metric === 'reps' ? 'selected' : ''}>reps</option>
      <option value="sec" ${metric === 'sec' ? 'selected' : ''}>sec</option>
      <option value="max" ${isMax ? 'selected' : ''}>MAX</option>
    </select>
    <button type="button" class="plan-act-btn cs-del" title="${escapeHtml(L('a11y_del_item'))}" aria-label="${escapeHtml(L('a11y_del_item'))} step"><span aria-hidden="true">✕</span></button>
  `;
  container.appendChild(row);
}

async function addComboToCurrentPlan(item, reps = 1) {
  const prefix = item.kind === 'combo' ? '[COMBO]' : '[CIRCUITO]';
  const stepsTxt = (item.steps || [])
    .map(formatComboStep)
    .join(item.kind === 'combo' ? ' → ' : ' · ');
  const count = Math.max(1, Number(reps) || 1);
  const targetUserId = state.viewingUserId || state.user.id;
  const entry = {
    id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: targetUserId,
    date: state.planDate,
    sessionName: document.getElementById('planSessionName').value.trim(),
    sessionType: document.getElementById('planSessionType').value || 'SA',
    order: getPlanForDate(state.planDate).length + 1,
    exercise: `${prefix} ${item.name}`,
    targetSets: item.kind === 'circuit' ? count : 4,
    metricType: 'reps',
    targetValue: item.kind === 'circuit' ? '1' : String(count),
    load: item.kind === 'circuit' ? `Rec int. ${item.rest_between_sec || 0}s` : 'Combo',
    restSec: item.kind === 'circuit' ? Math.max(90, Number(item.rest_between_sec) || 120) : 180,
    notes: [stepsTxt, item.notes].filter(Boolean).join(' · '),
    completed: false,
    assignedByCoach: isViewingOther(),
  };
  state.plans.push(entry);
  await upsertPlanDB(entry);
  renderPlannerTab();
  renderDayDetailModal();
  renderTodayPlanRunner();
  const unitTxt = item.kind === 'circuit' ? (currentLang() === 'en' ? 'rds' : 'giri') : 'rep';
  showToast(`${prefix} "${item.name}" (${count} ${unitTxt}) → ${state.planDate} ✓`);
}

function renderComboModal() {
  const tab = state.comboTab;
  const isPlanTarget = state.comboModalTarget === 'plan';
  document.querySelectorAll('#comboTabGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.ctab === tab));
  const listEl = document.getElementById('comboListPanel');
  const formEl = document.getElementById('comboCreateForm');

  const submitBtn = formEl.querySelector('button[type="submit"]');
  if (submitBtn) {
    submitBtn.textContent = isPlanTarget ? 'SALVA & AGGIUNGI AL PIANO' : 'SALVA & USA IN ALLENA';
  }

  if (tab === 'create') {
    listEl.classList.add('hidden');
    formEl.classList.remove('hidden');
    if (document.getElementById('comboStepsContainer').children.length === 0) {
      addComboStepRow('Planche Push-Up', 2, 'reps');
      addComboStepRow('Planche Press', 1, 'reps');
    }
    return;
  }

  formEl.classList.add('hidden');
  listEl.classList.remove('hidden');
  const items = state.combos.filter((c) => c.kind === tab);
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun elemento ancora. Vai su <strong>+ Crea</strong> per creare la prima ${tab === 'combo' ? 'combo di skill' : 'routine di endurance'}!</div>`;
    return;
  }
  const btnLabel = isPlanTarget ? L('combo_use_plan') : L('combo_use_workout');
  const pins = new Set(getPinnedExerciseNames().map((p) => p.toLowerCase()));
  listEl.innerHTML = items
    .map((c) => {
      const stepsStr = (c.steps || []).map(formatComboStep).join(tab === 'combo' ? ' → ' : ' · ');
      const extra = tab === 'circuit' ? ` · ${c.rounds || 1} rounds · Rec ${c.rest_between_sec || 0}s` : '';
      const badge = c.is_global ? '<span class="badge-sa">GLOBAL</span>' : c.status === 'pending' ? '<span class="status-badge status-wip">PENDING</span>' : '<span class="badge-set">PRIVATE</span>';
      const canDelete = Boolean(state.user && (c.created_by === state.user.id || isCoach()));
      const defaultReps = tab === 'circuit' ? Math.max(1, Number(c.rounds) || 1) : 1;
      const unitLabel = tab === 'circuit' ? (currentLang() === 'en' ? 'rds' : 'giri') : 'rep';
      const pinName = `${c.kind === 'combo' ? '[COMBO]' : '[CIRCUITO]'} ${c.name}`;
      const isPinned = pins.has(pinName.toLowerCase());
      return `<div class="combo-card">
        <div class="social-card-top">
          <strong>${escapeHtml(c.name)}</strong>
          ${badge}
        </div>
        <div class="combo-steps-preview mono">${escapeHtml(stepsStr + extra)}</div>
        ${c.notes ? `<div class="muted-text">"${escapeHtml(c.notes)}"</div>` : ''}
        <div class="combo-actions-row">
          <div class="combo-rep-stepper">
            <button type="button" class="combo-step-btn" data-combo-dec="${escapeHtml(c.id)}" aria-label="${escapeHtml(L('a11y_decrease'))} ${escapeHtml(c.name)}"><span aria-hidden="true">−</span></button>
            <input type="number" class="combo-rep-input mono" aria-label="${escapeHtml(c.name)} ${escapeHtml(unitLabel)}" value="${escapeHtml(defaultReps)}" min="1" max="99" inputmode="numeric" />
            <span class="combo-rep-unit">${escapeHtml(unitLabel)}</span>
            <button type="button" class="combo-step-btn" data-combo-inc="${escapeHtml(c.id)}" aria-label="${escapeHtml(L('a11y_increase'))} ${escapeHtml(c.name)}"><span aria-hidden="true">+</span></button>
          </div>
          <button type="button" class="btn-primary btn-md" style="flex:1;" data-use-combo="${escapeHtml(c.id)}">${escapeHtml(btnLabel)}</button>
          <button type="button" class="pin-btn ${isPinned ? 'pinned' : ''}" data-pin-combo="${escapeHtml(pinName)}" aria-pressed="${isPinned ? 'true' : 'false'}" aria-label="${escapeHtml(L('a11y_pin_ex'))} ${escapeHtml(c.name)}" title="${escapeHtml(L('a11y_pin_ex'))}"><span aria-hidden="true">★</span></button>
          ${canDelete ? `<button type="button" class="combo-del-btn" data-del-combo="${escapeHtml(c.id)}" aria-label="${escapeHtml(L('a11y_del_item'))} ${escapeHtml(c.name)}" title="${escapeHtml(L('a11y_del_item'))}"><span aria-hidden="true">✕</span></button>` : ''}
        </div>
      </div>`;
    })
    .join('');
}

// ==================== AUTO-PR DETECTOR (v15) ====================
const SKILL_NAME_TO_PR_KEY = {
  'full planche': { key: 'full_planche', label: 'Full Planche', unit: 's', metric: 'sec' },
  'full front lever': { key: 'full_front_lever', label: 'Full Front Lever', unit: 's', metric: 'sec' },
  'front lever touch': { key: 'front_lever_touch', label: 'Front Lever Touch', unit: 's', metric: 'sec' },
  'back lever': { key: 'back_lever', label: 'Back Lever', unit: 's', metric: 'sec' },
  'full back lever': { key: 'back_lever', label: 'Back Lever', unit: 's', metric: 'sec' },
  'human flag': { key: 'human_flag', label: 'Human Flag', unit: 's', metric: 'sec' },
  'full maltese': { key: 'maltese', label: 'Maltese', unit: 's', metric: 'sec' },
  'maltese': { key: 'maltese', label: 'Maltese', unit: 's', metric: 'sec' },
  'victorian': { key: 'victorian', label: 'Victorian', unit: 's', metric: 'sec' },
  'full victorian': { key: 'victorian', label: 'Victorian', unit: 's', metric: 'sec' },
  'iron cross': { key: 'iron_cross', label: 'Iron Cross', unit: 's', metric: 'sec' },
  'freestanding handstand': { key: 'handstand', label: 'Freestanding Handstand', unit: 's', metric: 'sec' },
  '90 degree hspu': { key: 'hspu_90', label: '90° HSPU', unit: 'reps', metric: 'reps' },
  'one-arm pull-up (oap)': { key: 'oap', label: 'One-Arm Pull-Up (OAP)', unit: 'reps', metric: 'reps' },
  'one-arm handstand (oahs)': { key: 'oahs', label: 'One-Arm Handstand (OAHS)', unit: 's', metric: 'sec' },
};

function checkAndPromptNewPR(entry) {
  if (!state.profile || isViewingOther() || isAssistedLoad(entry.load)) return;
  const prs = state.profile.prs || {};
  const skills = prs.skills || {};
  const exLower = String(entry.exercise || '').trim().toLowerCase();
  let hit = null;

  // 1. Check 12 Full skills (strictly unassisted)
  const sk = SKILL_NAME_TO_PR_KEY[exLower];
  if (sk && entry.metricType === sk.metric) {
    const prevObj = skills[sk.key];
    const prevVal = prevObj && prevObj.unlocked ? Number(prevObj.value) || 0 : 0;
    if (Number(entry.value) > prevVal) {
      hit = { type: 'skill', key: sk.key, label: sk.label, newVal: Number(entry.value), prevVal, unit: sk.unit };
    }
  }

  // 2. Check Weighted 1RM (+kg)
  const kg = parseLoadKg(entry.load);
  if (!hit && kg !== null && kg > 0) {
    if (/muscle-up/i.test(exLower) && kg > (Number(prs.w_mu) || 0)) {
      hit = { type: 'field', key: 'w_mu', label: 'Weighted Muscle-Up', newVal: kg, prevVal: Number(prs.w_mu) || 0, unit: 'kg', prefix: '+' };
    } else if (/pull-up/i.test(exLower) && !/one-arm|oap/i.test(exLower) && kg > (Number(prs.w_pull) || 0)) {
      hit = { type: 'field', key: 'w_pull', label: 'Weighted Pull-Up', newVal: kg, prevVal: Number(prs.w_pull) || 0, unit: 'kg', prefix: '+' };
    } else if (/dip/i.test(exLower) && kg > (Number(prs.w_dip) || 0)) {
      hit = { type: 'field', key: 'w_dip', label: 'Weighted Dip', newVal: kg, prevVal: Number(prs.w_dip) || 0, unit: 'kg', prefix: '+' };
    }
  }

  // 3. Check Bodyweight Max Reps (no +kg, no band)
  if (!hit && kg === null && entry.metricType === 'reps') {
    if (/^(bar |ring )?muscle-up$/i.test(exLower) && Number(entry.value) > (Number(prs.bw_mu) || 0)) {
      hit = { type: 'field', key: 'bw_mu', label: 'Muscle-Up Max Reps', newVal: Number(entry.value), prevVal: Number(prs.bw_mu) || 0, unit: ' reps' };
    } else if (/^pull-ups/i.test(exLower) && Number(entry.value) > (Number(prs.bw_pull) || 0)) {
      hit = { type: 'field', key: 'bw_pull', label: 'Pull-Up Max Reps', newVal: Number(entry.value), prevVal: Number(prs.bw_pull) || 0, unit: ' reps' };
    } else if (/^(straight bar |ring )?dips$/i.test(exLower) && Number(entry.value) > (Number(prs.bw_dip) || 0)) {
      hit = { type: 'field', key: 'bw_dip', label: 'Dip Max Reps', newVal: Number(entry.value), prevVal: Number(prs.bw_dip) || 0, unit: ' reps' };
    }
  }

  // 4. Check Freestyle Skill First Unlock (v24)
  if (!hit) {
    const fsMatch = FREESTYLE_SKILL_PRS.find((f) => f.label.toLowerCase() === exLower);
    const fsMap = prs.freestyle || {};
    if (fsMatch && !fsMap[fsMatch.key]) {
      hit = { type: 'freestyle', key: fsMatch.key, label: fsMatch.label, newVal: 1, prevVal: 0, unit: '' };
    }
  }

  if (!hit) return;
  state.pendingPR = hit;
  const pref = hit.prefix || '';
  const txt = hit.type === 'freestyle'
    ? `${hit.label} — Freestyle ${L('unlocked')}!`
    : `${hit.label}: ${pref}${hit.newVal}${hit.unit}${hit.prevVal > 0 ? ` (prev. ${pref}${hit.prevVal}${hit.unit})` : ''}`;
  document.getElementById('newPrText').textContent = txt;
  document.getElementById('newPrBanner').classList.remove('hidden');
  playBeep(1180, 0.1, 2);
}

async function applyPendingPR() {
  const hit = state.pendingPR;
  if (!hit || !state.profile) return;
  const prs = JSON.parse(JSON.stringify(state.profile.prs || {}));
  if (!prs.skills) prs.skills = {};
  if (hit.type === 'skill') {
    prs.skills[hit.key] = { unlocked: true, value: String(hit.newVal) };
  } else if (hit.type === 'freestyle') {
    if (!prs.freestyle) prs.freestyle = {};
    prs.freestyle[hit.key] = true;
    prs.does_freestyle = true;
  } else {
    prs[hit.key] = hit.newVal;
  }
  const { error } = await sb.from('profiles').update({ prs, prs_completed: true }).eq('id', state.user.id);
  if (checkSbError(error)) return;
  state.profile.prs = prs;
  state.profile.prs_completed = true;
  state.pendingPR = null;
  document.getElementById('newPrBanner').classList.add('hidden');
  applyRoleAndProfileUI();
  showToast(`${L('pr_level_prefix')} ${computeAthleteRank(prs)} ✓`);
}

// ==================== STORY 9:16 STUDIO (FOTO + OVERLAY PNG) ====================
function openStoryModal(dateStr) {
  state.storyDate = dateStr || state.activeDate;
  document.getElementById('stShowPr').checked = Boolean(state.pendingPR);
  openModal('storyModal');
  renderStoryCanvas(false);
}

function renderStoryCanvas(forceTransparent = false) {
  const canvas = document.getElementById('storyCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = 1080, H = 1920;
  ctx.clearRect(0, 0, W, H);

  const dateStr = state.storyDate || state.activeDate;
  const sets = getRealWorkouts().filter((w) => w.date === dateStr);
  const completedPlanItems = sets.length === 0
    ? getPlanForDate(dateStr).filter((p) => p.completed || isWorkoutLocked(dateStr))
    : [];
  const totalSetsCount = sets.length > 0
    ? sets.length
    : completedPlanItems.reduce((sum, p) => sum + (Number(p.targetSets) || 1), 0);
  const showDate = document.getElementById('stShowDate').checked;
  const showEx = document.getElementById('stShowExercises').checked;
  const showSets = document.getElementById('stShowSets').checked;
  const showStreak = document.getElementById('stShowStreak').checked;
  const showPr = document.getElementById('stShowPr').checked;

  // 1. Background (Transparent, Uploaded Photo, or OLED Dark)
  if (!forceTransparent) {
    if (state.storyPhotoImg) {
      const img = state.storyPhotoImg;
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      // Dark dim + top/bottom editorial scrim for crisp readability
      const dimAlpha = (Number(state.storyDim) || 45) / 100;
      ctx.fillStyle = `rgba(6, 6, 6, ${dimAlpha})`;
      ctx.fillRect(0, 0, W, H);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(6,6,6,0.55)');
      grad.addColorStop(0.35, 'rgba(6,6,6,0.12)');
      grad.addColorStop(0.68, 'rgba(6,6,6,0.28)');
      grad.addColorStop(1, 'rgba(6,6,6,0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#060606';
      ctx.fillRect(0, 0, W, H);
      const rg = ctx.createRadialGradient(W * 0.5, H * 0.16, 40, W * 0.5, H * 0.16, 820);
      rg.addColorStop(0, 'rgba(220, 38, 38, 0.22)');
      rg.addColorStop(1, 'rgba(6, 6, 6, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // Helper: subtle text shadow for transparent PNG legibility on any IG photo
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;

  // 2. Top Brand Header + Date
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(80, 120, 92, 9);

  ctx.font = '700 44px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillStyle = '#F4F4F5';
  ctx.fillText('SW', 80, 192);
  ctx.fillStyle = '#DC2626';
  ctx.fillText('TRACKER', 164, 192);

  if (showDate) {
    ctx.font = '600 32px "JetBrains Mono", monospace';
    ctx.fillStyle = '#A1A1AA';
    const sessionType = sets[0]?.sessionType || completedPlanItems[0]?.sessionType || state.sessionType || 'SA';
    ctx.fillText(`${formatDateIt(dateStr).toUpperCase()}  ·  ${sessionType}`, 80, 250);
  }

  if (showPr) {
    ctx.fillStyle = '#DC2626';
    const prText = L('story_canvas_pr');
    ctx.fillRect(80, 290, prText.length > 16 ? 340 : 280, 56);
    ctx.shadowBlur = 0;
    ctx.font = '800 26px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(prText, 100, 327);
    ctx.shadowBlur = 18;
  }

  // 3. Bottom Block: Top Exercises + KPI Row + Watermark
  // Group sets by exercise and pick best set per exercise (top 4)
  const byEx = new Map();
  for (const s of sets) {
    if (!byEx.has(s.exercise)) byEx.set(s.exercise, []);
    byEx.get(s.exercise).push(s);
  }
  const exEntries = sets.length > 0
    ? [...byEx.entries()].slice(0, 4)
    : completedPlanItems.slice(0, 4).map((p) => [
        p.exercise,
        [{
          value: p.targetValue || 'MAX',
          metricType: p.metricType || 'sec',
          load: p.load || '',
          count: Number(p.targetSets) || 1,
          isPlan: true,
        }],
      ]);

  let yCursor = H - 220;

  // Bottom Stats Strip (Sets + Streak)
  if (showSets || showStreak) {
    const st = computeStreakStats();
    let xPos = 80;
    if (showSets) {
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText(L('story_canvas_sets'), xPos, yCursor - 76);
      ctx.font = '700 76px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F4F4F5';
      ctx.fillText(String(totalSetsCount), xPos, yCursor);
      xPos += 330;
    }
    if (showStreak) {
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText(L('story_canvas_streak'), xPos, yCursor - 76);
      ctx.font = '700 76px "JetBrains Mono", monospace';
      ctx.fillStyle = '#DC2626';
      ctx.fillText(`${st.current}${L('story_canvas_day_unit')}`, xPos, yCursor);
    }
    yCursor -= 175;
  }

  // Top Exercises List
  if (showEx && exEntries.length > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(80, yCursor - 24, W - 160, 2);
    yCursor -= 70;

    for (let i = exEntries.length - 1; i >= 0; i--) {
      const [exName, exSets] = exEntries[i];
      const isPlanEntry = Boolean(exSets[0]?.isPlan);
      const best = isPlanEntry
        ? exSets[0]
        : exSets.reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a), exSets[0]);
      const unit = best.metricType === 'sec' ? 's' : best.metricType === 'reps' ? ' reps' : '';
      const valStr = `${best.value}${unit}${best.load ? ' · ' + best.load : ''}`;
      const setCount = isPlanEntry ? (exSets[0].count || 1) : exSets.length;

      ctx.font = '700 38px "Space Grotesk", sans-serif';
      ctx.fillStyle = '#F4F4F5';
      ctx.fillText(exName.length > 26 ? exName.slice(0, 25) + '…' : exName, 80, yCursor - 40);

      ctx.font = '600 32px "JetBrains Mono", monospace';
      ctx.fillStyle = '#DC2626';
      ctx.fillText(isPlanEntry ? `${setCount}x  ·  ${valStr}` : `${setCount}x  ·  Best ${valStr}`, 80, yCursor + 2);
      yCursor -= 118;
    }
  }

  // Footer Signature
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(244, 244, 245, 0.65)';
  const userName = (getViewedProfile() && getViewedProfile().display_name) || 'SW Athlete';
  ctx.fillText(`${userName.toUpperCase()}  ·  CALISTHENICS TRACKER`, 80, H - 86);
  ctx.shadowBlur = 0;
}

async function exportStoryImage(forceTransparent = false) {
  renderStoryCanvas(forceTransparent);
  const canvas = document.getElementById('storyCanvas');
  canvas.toBlob(async (blob) => {
    if (!blob) return;
    const filename = `sw-tracker-${state.storyDate || todayISO()}${forceTransparent ? '-overlay' : ''}.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Calisthenics Tracker Story' });
        if (forceTransparent) renderStoryCanvas(false);
        return;
      } catch {}
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (forceTransparent) renderStoryCanvas(false);
    showToast(forceTransparent ? 'Overlay PNG trasparente salvato ✓' : 'Story 9:16 salvata ✓');
  }, 'image/png');
}

// ==================== FRIENDS TAB & LEADERBOARD (v15) ====================
function computeStreakFromDates(workoutDates = [], restDates = []) {
  const MAX_CONSEC_REST = 2;
  const today = todayISO();
  const workoutSet = new Set();
  const restSet = new Set();
  for (const d of workoutDates || []) if (d && d <= today) workoutSet.add(d);
  for (const d of restDates || []) if (d && d <= today && !workoutSet.has(d)) restSet.add(d);
  let current = 0;
  let consecRest = 0;
  let hasRealWorkout = false;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!workoutSet.has(toISO(cursor)) && !restSet.has(toISO(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (true) {
    const iso = toISO(cursor);
    if (workoutSet.has(iso)) {
      current++;
      consecRest = 0;
      hasRealWorkout = true;
    } else if (restSet.has(iso) && consecRest < MAX_CONSEC_REST) {
      current++;
      consecRest++;
    } else {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return hasRealWorkout ? current : 0;
}

async function renderFriendsTab() {
  const sub = state.friendsSubTab;
  document.querySelectorAll('#friendsSubGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.fsub === sub));
  document.getElementById('friendsSubPanel').classList.toggle('hidden', sub !== 'friends');
  document.getElementById('leaderboardSubPanel').classList.toggle('hidden', sub !== 'leaderboard');

  if (sub === 'leaderboard') {
    await renderLeaderboard();
    return;
  }

  const myId = state.user.id;
  const incoming = state.friendships.filter((f) => f.addressee_id === myId && f.status === 'pending');
  const accepted = state.friendships.filter((f) => f.status === 'accepted' && (f.requester_id === myId || f.addressee_id === myId));

  const [pplRes, lbRes] = await Promise.all([
    sb.rpc('search_athletes', { p_query: '' }),
    sb.rpc('get_friends_leaderboard'),
  ]);
  const people = pplRes.data || [];
  const peopleMap = new Map(people.map((p) => [p.id, { ...p }]));
  for (const row of lbRes.data || []) {
    const existing = peopleMap.get(row.id) || { id: row.id, display_name: row.display_name, avatar_url: row.avatar_url };
    existing.prs = row.prs || {};
    peopleMap.set(row.id, existing);
  }

  const reqWrap = document.getElementById('friendRequestsWrap');
  if (incoming.length > 0) {
    reqWrap.classList.remove('hidden');
    document.getElementById('friendRequestsList').innerHTML = incoming
      .map((f) => {
        const u = peopleMap.get(f.requester_id) || { display_name: 'Atleta' };
        return `<div class="athlete-row">
          <div><strong>${escapeHtml(u.display_name)}</strong><div class="plan-item-sub">Vuole aggiungerti agli amici</div></div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-primary-sm" data-fr-accept="${escapeHtml(f.id)}" aria-label="${escapeHtml(L('a11y_accept_req'))} ${escapeHtml(u.display_name)}"><span aria-hidden="true">✓</span></button>
            <button type="button" class="chip-sm danger" data-fr-decline="${escapeHtml(f.id)}" aria-label="${escapeHtml(L('a11y_decline_req'))} ${escapeHtml(u.display_name)}"><span aria-hidden="true">✕</span></button>
          </div>
        </div>`;
      })
      .join('');
  } else {
    reqWrap.classList.add('hidden');
  }

  const listEl = document.getElementById('friendsList');
  if (accepted.length === 0) {
    listEl.innerHTML = `<div class="empty-state">${escapeHtml(L('friends_empty'))}</div>`;
  } else {
    listEl.innerHTML = accepted
      .map((f) => {
        const otherId = f.requester_id === myId ? f.addressee_id : f.requester_id;
        const u = peopleMap.get(otherId) || { display_name: 'Athlete', prs: {} };
        const rank = computeAthleteRank(u.prs || {});
        const unread = Number((state.unreadBySender || {})[otherId]) || 0;
        return `<div class="athlete-row">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${avatarHtml(u.avatar_url, u.display_name, 'avatar-xs')}
            <div style="min-width:0;"><strong>${escapeHtml(u.display_name)}</strong> <span class="badge-sa">${rank}</span></div>
          </div>
          <div class="friend-row-actions">
            <button type="button" class="btn-primary-sm" data-chat-friend="${escapeHtml(otherId)}" data-chat-name="${escapeHtml(u.display_name)}" data-chat-rank="${escapeHtml(rank)}">
              ${escapeHtml(L('chat_btn'))}${unread > 0 ? ` (${unread})` : ''}
            </button>
            <button type="button" class="btn-ghost-sm" data-view-friend="${escapeHtml(otherId)}">${escapeHtml(L('view_pr_btn'))}</button>
          </div>
        </div>`;
      })
      .join('');
  }

  renderFriendSearchResults(people || []);
}

function populateLeaderboardSkills() {
  const cat = state.lbCat || 'general';
  document.querySelectorAll('#lbCatPills .pill').forEach((p) => p.classList.toggle('active', p.dataset.lbCat === cat));
  const wrap = document.getElementById('lbSkillSelectWrap');
  const sel = document.getElementById('lbSkillSelect');
  const fsHint = document.getElementById('lbFreestyleHint');

  if (cat === 'general') {
    wrap.classList.add('hidden');
    fsHint.classList.add('hidden');
    state.lbMetric = 'streak';
    return;
  }
  if (cat === 'freestyle') {
    wrap.classList.add('hidden');
    fsHint.classList.remove('hidden');
    state.lbMetric = 'freestyle_total';
    return;
  }

  fsHint.classList.add('hidden');
  wrap.classList.remove('hidden');
  const options = cat === 'static' ? FULL_SKILL_PRS : STREET_BW_PRS;
  sel.innerHTML = options.map((o) => `<option value="${o.key}">${escapeHtml(o.label)}</option>`).join('');
  if (!options.some((o) => o.key === state.lbMetric)) {
    state.lbMetric = options[0].key;
  }
  sel.value = state.lbMetric;
}

async function renderLeaderboard() {
  populateLeaderboardSkills();
  const { data } = await sb.rpc('get_friends_leaderboard');
  state.lbData = data || [];
  const metric = state.lbMetric;
  const staticSkill = FULL_SKILL_PRS.find((s) => s.key === metric);
  const streetSkill = STREET_BW_PRS.find((s) => s.key === metric);

  const getScore = (row) => {
    const prs = row.prs || {};
    const skills = prs.skills || {};
    if (metric === 'streak') return computeStreakFromDates(row.workout_dates, row.rest_dates);
    if (metric === 'freestyle_total') return countUnlockedFreestyle(prs);
    if (staticSkill) return skills[metric]?.unlocked ? Number(skills[metric].value) || 0 : 0;
    if (streetSkill) return Number(prs[metric]) || 0;
    return 0;
  };

  const fmtScore = (val) => {
    if (val <= 0) return '—';
    if (metric === 'streak') return `${val}${currentLang() === 'en' ? 'd' : 'g'}`;
    if (metric === 'freestyle_total') return `${val}/${FREESTYLE_SKILL_PRS.length}`;
    if (staticSkill) return `${val}${staticSkill.unit}`;
    if (streetSkill) return `${streetSkill.prefix}${val}${streetSkill.unit}`;
    return String(val);
  };

  const ranked = state.lbData
    .map((r) => ({ ...r, score: getScore(r) }))
    .sort((a, b) => b.score - a.score);

  const el = document.getElementById('leaderboardList');
  if (ranked.length === 0) {
    el.innerHTML = `<div class="empty-state">${escapeHtml(L('lb_empty'))}</div>`;
    return;
  }

  el.innerHTML = ranked
    .map((r, i) => {
      const pos = i + 1;
      const isMe = r.id === state.user.id;
      const rankCls = pos === 1 ? 'r1' : pos === 2 ? 'r2' : pos === 3 ? 'r3' : '';
      let sub = `${computeAthleteRank(r.prs || {})} · ${(r.workout_dates || []).length} ${L('lb_workouts')}`;
      if (metric === 'freestyle_total') {
        const unlockedNames = FREESTYLE_SKILL_PRS.filter((s) => r.prs && r.prs.freestyle && r.prs.freestyle[s.key])
          .slice(0, 4)
          .map((s) => s.label)
          .join(', ');
        sub = unlockedNames ? `${unlockedNames}${r.score > 4 ? '…' : ''}` : `${computeAthleteRank(r.prs || {})} · 0 ${L('lb_unlocked')}`;
      }
      return `<button type="button" class="lb-row btn-reset-card ${isMe ? 'me' : ''}" data-view-friend="${escapeHtml(r.id)}">
        <div class="lb-left">
          <span class="lb-rank mono ${rankCls}">#${pos}</span>
          ${avatarHtml(r.avatar_url, r.display_name, 'avatar-xs')}
          <div style="min-width:0;">
            <div class="plan-item-title">${escapeHtml(r.display_name)} ${isMe ? `<span class="badge-set">${escapeHtml(L('lb_you'))}</span>` : ''}</div>
            <div class="plan-item-sub">${escapeHtml(sub)}</div>
          </div>
        </div>
        <span class="lb-val mono ${pos === 1 && r.score > 0 ? 'accent' : ''}">${fmtScore(r.score)}</span>
      </button>`;
    })
    .join('');
}

function renderFriendSearchResults(people) {
  const q = document.getElementById('friendSearchInput').value.trim().toLowerCase();
  const myId = state.user.id;
  const el = document.getElementById('friendSearchResults');
  if (q.length > 0 && q.length < 2) {
    el.innerHTML = `<div class="muted-text">${escapeHtml(currentLang() === 'en' ? 'Type at least 2 characters to search athletes' : 'Inserisci almeno 2 caratteri per cercare atleti')}</div>`;
    return;
  }
  const blocked = getBlockedSet();
  const matches = people.filter((p) => !blocked.has(p.id) && (!q || p.display_name.toLowerCase().includes(q)));
  if (matches.length === 0) {
    el.innerHTML = `<div class="muted-text">${escapeHtml(L('no_users_found'))}</div>`;
    return;
  }
  el.innerHTML = matches
    .map((p) => {
      const rel = state.friendships.find(
        (f) => (f.requester_id === myId && f.addressee_id === p.id) || (f.addressee_id === myId && f.requester_id === p.id)
      );
      let actionHtml = `<button type="button" class="btn-primary-sm" data-fr-add="${escapeHtml(p.id)}">${escapeHtml(L('add_friend_btn'))}</button>`;
      if (rel && rel.status === 'accepted') actionHtml = `<span class="status-badge status-pub">${escapeHtml(L('friends_badge'))}</span>`;
      else if (rel && rel.status === 'pending' && rel.addressee_id === myId) actionHtml = `<button type="button" class="btn-primary-sm" data-fr-accept="${escapeHtml(rel.id)}">${escapeHtml(L('accept_btn'))}</button>`;
      else if (rel && rel.status === 'pending') actionHtml = `<span class="status-badge status-wip">${escapeHtml(L('pending_badge'))}</span>`;
      return `<div class="athlete-row">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          ${avatarHtml(p.avatar_url, p.display_name, 'avatar-xs')}
          <div><strong>${escapeHtml(p.display_name)}</strong></div>
        </div>
        ${actionHtml}
      </div>`;
    })
    .join('');
}

function getInitials(name) {
  const parts = String(name || 'A').trim().split(/\s+/);
  return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : String(name || 'A').slice(0, 2).toUpperCase();
}

function renderAvatarSlot(imgEl, initEl, url, name) {
  if (!imgEl || !initEl) return;
  const safeUrl = sanitizeAvatarUrl(url);
  if (safeUrl) {
    imgEl.src = safeUrl;
    imgEl.classList.remove('hidden');
    initEl.classList.add('hidden');
  } else {
    imgEl.src = '';
    imgEl.classList.add('hidden');
    initEl.textContent = getInitials(name);
    initEl.classList.remove('hidden');
  }
}

function avatarHtml(url, name, sizeCls = 'avatar-xs') {
  const safeUrl = sanitizeAvatarUrl(url);
  if (safeUrl) {
    return `<span class="avatar-ring ${escapeHtml(sizeCls)}"><img class="avatar-img" src="${escapeHtml(safeUrl)}" alt="" loading="lazy" /></span>`;
  }
  return `<span class="avatar-ring ${escapeHtml(sizeCls)}"><span class="avatar-initials" aria-hidden="true">${escapeHtml(getInitials(name))}</span></span>`;
}

function formatTrainingDuration(startIso) {
  if (!startIso || !/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return '';
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const now = new Date();
  if (start > now) return '';
  let totalMonths = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) totalMonths--;
  if (totalMonths < 0) totalMonths = 0;
  const yrs = Math.floor(totalMonths / 12);
  const mos = totalMonths % 12;
  const en = currentLang() === 'en';
  if (yrs === 0 && mos === 0) return en ? '< 1 month' : '< 1 mese';
  const yLbl = yrs === 1 ? (en ? '1 yr' : '1 anno') : `${yrs} ${en ? 'yrs' : 'anni'}`;
  const mLbl = mos === 1 ? (en ? '1 mo' : '1 mese') : `${mos} ${en ? 'mos' : 'mesi'}`;
  if (yrs > 0 && mos > 0) return en ? `${yLbl} ${mLbl}` : `${yLbl} e ${mLbl}`;
  return yrs > 0 ? yLbl : mLbl;
}

function compressAvatarBlob(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('img'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size / img.width, size / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('blob'))), 'image/jpeg', 0.82);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function openFriendPublicProfile(targetId) {
  const { data, error } = await sb.rpc('get_friend_profile', { p_target_id: targetId });
  if (error || !data) {
    showToast('Error loading profile');
    return;
  }
  const prs = data.prs || {};
  const isSelf = state.user && targetId === state.user.id;
  const name = data.display_name || 'Athlete';
  state.viewingProfileData = data;

  document.getElementById('fpRankBadge').textContent = `${L('pr_level_prefix')} ${computeAthleteRank(prs)}`;
  document.getElementById('fpName').textContent = name;
  renderAvatarSlot(document.getElementById('fpAvatarImg'), document.getElementById('fpAvatarInitials'), data.avatar_url, name);
  document.getElementById('fpSelfActions').classList.toggle('hidden', !isSelf);

  const pills = [];
  const hNum = Number(data.height_cm);
  if (Number.isFinite(hNum) && hNum > 0) pills.push(`<span class="profile-body-pill">${escapeHtml(L('fp_height'))}: <strong class="mono">${escapeHtml(String(hNum))} cm</strong></span>`);
  const wNum = Number(data.weight_kg);
  if (data.weight_kg !== null && data.weight_kg !== undefined && Number.isFinite(wNum) && wNum > 0) {
    pills.push(`<span class="profile-body-pill">${escapeHtml(L('fp_weight'))}: <strong class="mono">${escapeHtml(String(wNum))} kg</strong></span>`);
  }
  const dur = formatTrainingDuration(data.training_start);
  if (dur) pills.push(`<span class="profile-body-pill">${escapeHtml(L('fp_exp'))}: <strong>${escapeHtml(dur)}</strong></span>`);
  document.getElementById('fpBodyPills').innerHTML = pills.join('');

  const streak = computeStreakFromDates(data.workout_dates || [], data.rest_dates || []);
  const unit = currentLang() === 'en' ? 'd' : 'g';
  const lastShort = data.last_workout_date ? String(data.last_workout_date).slice(5) : '—';
  const wDays = Number(data.workout_days) || 0;
  document.getElementById('fpStatsRow').innerHTML = `
    <div class="card kpi-card"><span class="kpi-label">${escapeHtml(L('fp_streak'))}</span><span class="kpi-val mono">${escapeHtml(String(streak))}${escapeHtml(unit)}</span></div>
    <div class="card kpi-card"><span class="kpi-label">${escapeHtml(L('fp_days'))}</span><span class="kpi-val mono">${escapeHtml(String(wDays))}</span></div>
    <div class="card kpi-card"><span class="kpi-label">${escapeHtml(L('fp_last'))}</span><span class="kpi-val mono" style="font-size:16px;">${escapeHtml(lastShort)}</span></div>
  `;
  const fmtPr = (v, prefix, suffix) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? `${prefix}${escapeHtml(String(n))}${suffix}` : '—';
  };
  document.getElementById('fpWeightedGrid').innerHTML = `
    <div class="f-stat"><span class="f-platform">Muscle-Up</span><span class="f-bw mono">BW: ${fmtPr(prs.bw_mu, '', ' rep')}</span><span class="f-delta mono">1RM: ${fmtPr(prs.w_mu, '+', ' kg')}</span></div>
    <div class="f-stat"><span class="f-platform">Pull-Up</span><span class="f-bw mono">BW: ${fmtPr(prs.bw_pull, '', ' rep')}</span><span class="f-delta mono">1RM: ${fmtPr(prs.w_pull, '+', ' kg')}</span></div>
    <div class="f-stat"><span class="f-platform">Dip</span><span class="f-bw mono">BW: ${fmtPr(prs.bw_dip, '', ' rep')}</span><span class="f-delta mono">1RM: ${fmtPr(prs.w_dip, '+', ' kg')}</span></div>
  `;
  const skills = prs.skills || {};
  const unlocked = FULL_SKILL_PRS.filter((s) => skills[s.key] && skills[s.key].unlocked);
  document.getElementById('fpSkillsList').innerHTML = unlocked.length
    ? unlocked.map((s) => `<div class="pr-row"><span class="pr-row-name">${escapeHtml(s.label)}</span><span class="badge-sa mono">${escapeHtml(skills[s.key].value || '✓')}${s.unit}</span></div>`).join('')
    : `<div class="empty-state">${escapeHtml(L('fp_no_static'))}</div>`;

  const fsMap = prs.freestyle || {};
  const unlockedFs = FREESTYLE_SKILL_PRS.filter((s) => Boolean(fsMap[s.key]));
  const fsWrap = document.getElementById('fpFreestyleWrap');
  if (unlockedFs.length > 0 || prs.does_freestyle) {
    fsWrap.classList.remove('hidden');
    document.getElementById('fpFreestyleList').innerHTML = unlockedFs.length
      ? unlockedFs.map((s) => `<span class="fp-fr-chip">${escapeHtml(s.label)}</span>`).join('')
      : `<div class="muted-text">${escapeHtml(L('fp_no_freestyle'))}</div>`;
  } else {
    fsWrap.classList.add('hidden');
  }
  openModal('friendProfileModal');
}

function openEditProfileModal() {
  const p = state.profile || {};
  renderAvatarSlot(document.getElementById('epAvatarImg'), document.getElementById('epAvatarInitials'), p.avatar_url, p.display_name);
  document.getElementById('btnRemoveAvatar').classList.toggle('hidden', !p.avatar_url);
  document.getElementById('epDisplayName').value = p.display_name || '';
  document.getElementById('epHeightCm').value = p.height_cm ?? '';
  document.getElementById('epWeightKg').value = p.weight_kg ?? '';
  document.getElementById('epTrainingStart').value = p.training_start || '';
  document.getElementById('epHideWeight').checked = p.hide_weight !== false;
  openModal('editProfileModal');
}

// ==================== SHARE ATHLETE PROFILE PNG + FRIEND INVITE LINK (v26) ====================
function getFriendInviteUrl(uid) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?add_friend=${encodeURIComponent(uid)}`;
}

async function processPendingFriendInvite() {
  const targetId = localStorage.getItem(PENDING_ADD_FRIEND_KEY);
  localStorage.removeItem(PENDING_ADD_FRIEND_KEY);
  if (!targetId || !state.user || !UUID_RE.test(targetId) || targetId === state.user.id) {
    return;
  }
  const exists = state.friendships.find(
    (f) =>
      (f.requester_id === state.user.id && f.addressee_id === targetId) ||
      (f.addressee_id === state.user.id && f.requester_id === targetId)
  );
  if (exists) {
    switchTab('friends');
    return;
  }
  state.pendingConfirmFriendId = targetId;
  const known = state.peopleMap && state.peopleMap.get(targetId);
  const en = currentLang() === 'en';
  const titleEl = document.getElementById('friendInviteConfirmTitle');
  const textEl = document.getElementById('friendInviteConfirmText');
  const btnCancel = document.getElementById('btnCancelFriendInvite');
  const btnConfirm = document.getElementById('btnConfirmFriendInvite');
  if (titleEl) titleEl.textContent = en ? 'Friend Request' : 'Richiesta di amicizia';
  if (textEl) {
    const label = known && known.display_name ? known.display_name : `ID ${targetId.slice(0, 8)}…`;
    textEl.textContent = en
      ? `Do you want to send a friend request to ${label}?`
      : `Vuoi inviare una richiesta di amicizia a ${label}?`;
  }
  if (btnCancel) btnCancel.textContent = en ? 'Cancel' : 'Annulla';
  if (btnConfirm) btnConfirm.textContent = en ? 'Send Request' : 'Invia richiesta';
  openModal('friendInviteConfirmModal');
}

function loadCorsImage(url) {
  return new Promise((resolve) => {
    const safeUrl = sanitizeAvatarUrl(url);
    if (!safeUrl) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = safeUrl;
  });
}

async function openShareProfileModal() {
  const data = state.viewingProfileData;
  if (!data) return;
  const prs = data.prs || {};
  const skills = prs.skills || {};

  // Pre-select up to 3 populated Streetlifting/BW PRs
  const availStreet = STREET_BW_PRS.filter((s) => Number(prs[s.key]) > 0);
  state.spSelectedStreet = new Set(availStreet.slice(0, 3).map((s) => s.key));
  const streetWrap = document.getElementById('spStreetWrap');
  const streetChips = document.getElementById('spStreetChips');
  if (availStreet.length > 0) {
    streetWrap.classList.remove('hidden');
    streetChips.innerHTML = availStreet
      .map((s) => {
        const active = state.spSelectedStreet.has(s.key) ? 'active' : '';
        const baseName = s.label.replace('Weighted ', '').replace('Bodyweight ', '').replace(' (1RM)', '').replace(' (Max Reps)', '');
        const tag = s.key.startsWith('w_') ? '1RM' : 'BW';
        const prVal = Number(prs[s.key]);
        const valStr = s.key.startsWith('w_') ? `+${escapeHtml(String(prVal))} kg` : `${escapeHtml(String(prVal))} rep`;
        return `<button type="button" class="pill ${active}" data-sp-street="${escapeHtml(s.key)}">${escapeHtml(baseName)} (${tag}): ${valStr}</button>`;
      })
      .join('');
  } else {
    streetWrap.classList.add('hidden');
    streetChips.innerHTML = '';
  }

  // Pre-select up to 5 unlocked Static Skills
  const availSkills = FULL_SKILL_PRS.filter((s) => skills[s.key] && skills[s.key].unlocked);
  state.spSelectedSkills = new Set(availSkills.slice(0, 5).map((s) => s.key));
  const skillsWrap = document.getElementById('spSkillsWrap');
  const skillsChips = document.getElementById('spSkillsChips');
  if (availSkills.length > 0) {
    skillsWrap.classList.remove('hidden');
    skillsChips.innerHTML = availSkills
      .map((s) => {
        const active = state.spSelectedSkills.has(s.key) ? 'active' : '';
        return `<button type="button" class="pill ${active}" data-sp-skill="${s.key}">${escapeHtml(s.label)} (${escapeHtml(skills[s.key].value || '✓')}${s.unit})</button>`;
      })
      .join('');
  } else {
    skillsWrap.classList.add('hidden');
    skillsChips.innerHTML = '';
  }

  openModal('shareProfileModal');
  await renderShareProfileCanvas(data);
}

async function renderShareProfileCanvas(data) {
  const canvas = document.getElementById('shareProfileCanvas');
  if (!canvas || !data) return;
  const ctx = canvas.getContext('2d');
  const W = 1080, H = 1920;
  ctx.clearRect(0, 0, W, H);

  const showAvatar = document.getElementById('spShowAvatar').checked;
  const showBody = document.getElementById('spShowBody').checked;
  const showStreak = document.getElementById('spShowStreak').checked;
  const showFreestyle = document.getElementById('spShowFreestyle').checked;

  // 1. Background (OLED + Crimson Top Glow)
  ctx.fillStyle = '#060606';
  ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(W * 0.5, 280, 40, W * 0.5, 280, 820);
  rg.addColorStop(0, 'rgba(220, 38, 38, 0.24)');
  rg.addColorStop(1, 'rgba(6, 6, 6, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  // 2. Brand Top
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(80, 100, 86, 8);
  ctx.font = '700 40px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#F4F4F5';
  ctx.fillText('SW', 80, 164);
  ctx.fillStyle = '#DC2626';
  ctx.fillText('TRACKER', 156, 164);

  const prs = data.prs || {};
  const rank = computeAthleteRank(prs);
  ctx.font = '700 26px "JetBrains Mono", monospace';
  const rankW = Math.max(130, ctx.measureText(rank).width + 52);
  const rankX = W - 80 - rankW;
  const rankY = 126;
  const rankH = 50;
  ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
  ctx.strokeStyle = 'rgba(220, 38, 38, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(rankX, rankY, rankW, rankH, 25);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FCA5A5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rank, rankX + rankW / 2, rankY + rankH / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  let y = 240;

  // 3. Avatar Circle (optional)
  if (showAvatar) {
    const cx = W / 2, cy = 370, r = 135;
    const avatarImg = await loadCorsImage(data.avatar_url);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (avatarImg) {
      const scale = Math.max((r * 2) / avatarImg.width, (r * 2) / avatarImg.height);
      const dw = avatarImg.width * scale;
      const dh = avatarImg.height * scale;
      ctx.drawImage(avatarImg, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = '#18181B';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.font = '700 96px "Space Grotesk", sans-serif';
      ctx.fillStyle = '#F4F4F5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getInitials(data.display_name), cx, cy + 4);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#DC2626';
    ctx.stroke();
    y = 585;
  }

  // 4. Athlete Name & Body/Experience Line
  ctx.textAlign = 'center';
  ctx.font = '700 64px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(data.display_name || 'Athlete').slice(0, 20), W / 2, y);
  y += 56;

  if (showBody) {
    const metaParts = [];
    if (data.height_cm) metaParts.push(`${data.height_cm} cm`);
    if (data.weight_kg !== null && data.weight_kg !== undefined) metaParts.push(`${data.weight_kg} kg`);
    const dur = formatTrainingDuration(data.training_start);
    if (dur) metaParts.push(dur);
    if (metaParts.length > 0) {
      ctx.font = '600 30px "JetBrains Mono", monospace';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText(metaParts.join('  ·  '), W / 2, y);
      y += 56;
    }
  }
  ctx.textAlign = 'left';
  y += 22;

  // 5. Streak & Days KPI Strip (optional)
  if (showStreak) {
    const streak = computeStreakFromDates(data.workout_dates || [], data.rest_dates || []);
    const unit = currentLang() === 'en' ? 'D' : 'G';
    const kpis = [
      { lbl: L('fp_streak'), val: `${streak}${unit}`, accent: true },
      { lbl: L('fp_days'), val: String(data.workout_days || 0), accent: false },
    ];
    const cardW = 445, gap = 30, startX = 80;
    kpis.forEach((k, idx) => {
      const x = startX + idx * (cardW + gap);
      ctx.fillStyle = '#111114';
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, 152, 22);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#71717A';
      ctx.fillText(k.lbl, x + 28, y + 48);
      ctx.font = '700 56px "JetBrains Mono", monospace';
      ctx.fillStyle = k.accent ? '#DC2626' : '#F4F4F5';
      ctx.fillText(k.val, x + 28, y + 122);
    });
    y += 205;
  }

  // 6. Selected Streetlifting & Bodyweight PRs
  const chosenStreet = STREET_BW_PRS.filter((s) => state.spSelectedStreet.has(s.key) && Number(prs[s.key]) > 0);
  if (chosenStreet.length > 0) {
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#DC2626';
    ctx.fillText(L('sp_canvas_street'), 80, y);
    y += 22;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(80, y, W - 160, 2);
    y += 52;

    for (const s of chosenStreet.slice(0, 4)) {
      const baseName = s.label.replace('Weighted ', '').replace('Bodyweight ', '').replace(' (1RM)', '').replace(' (Max Reps)', '');
      const valStr = s.key.startsWith('w_') ? `1RM: +${prs[s.key]} kg` : `BW: ${prs[s.key]} rep`;
      ctx.font = '700 34px "Space Grotesk", sans-serif';
      ctx.fillStyle = '#F4F4F5';
      ctx.fillText(baseName, 80, y);
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillStyle = s.key.startsWith('w_') ? '#22C55E' : '#FFFFFF';
      ctx.textAlign = 'right';
      ctx.fillText(valStr, W - 80, y);
      ctx.textAlign = 'left';
      y += 62;
    }
    y += 22;
  }

  // 7. Selected Static Skills + Freestyle
  const skills = prs.skills || {};
  const chosenSkills = FULL_SKILL_PRS.filter((s) => state.spSelectedSkills.has(s.key) && skills[s.key] && skills[s.key].unlocked);
  const fsCount = showFreestyle ? countUnlockedFreestyle(prs) : 0;

  if (chosenSkills.length > 0 || fsCount > 0) {
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#DC2626';
    ctx.fillText(L('sp_canvas_skills'), 80, y);
    y += 22;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(80, y, W - 160, 2);
    y += 52;

    for (const s of chosenSkills) {
      if (y > H - 270) break;
      ctx.font = '700 36px "Space Grotesk", sans-serif';
      ctx.fillStyle = '#F4F4F5';
      ctx.fillText(s.label, 80, y);
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillStyle = '#DC2626';
      ctx.textAlign = 'right';
      ctx.fillText(`${skills[s.key].value || '✓'}${s.unit}`, W - 80, y);
      ctx.textAlign = 'left';
      y += 64;
    }
    if (fsCount > 0 && y <= H - 235) {
      y += 8;
      ctx.font = '700 30px "JetBrains Mono", monospace';
      ctx.fillStyle = '#D8B4FE';
      ctx.fillText(`FREESTYLE: ${fsCount}/${FREESTYLE_SKILL_PRS.length} ${L('lb_unlocked').toUpperCase()}`, 80, y);
    }
  }
}

async function copyFriendInviteLink() {
  const uid = (state.viewingProfileData && state.viewingProfileData.id) || (state.user && state.user.id);
  if (!uid) return;
  const url = getFriendInviteUrl(uid);
  const fullMessage = `${L('sp_share_text')}\n\n${url}`;
  try {
    await navigator.clipboard.writeText(fullMessage);
    showToast(L('sp_link_copied'));
  } catch {
    showToast(url);
  }
}

async function exportShareProfilePng() {
  const data = state.viewingProfileData;
  const canvas = document.getElementById('shareProfileCanvas');
  if (!data || !canvas) return;
  const uid = data.id || (state.user && state.user.id);
  const inviteUrl = getFriendInviteUrl(uid);

  canvas.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], `sw-profile-${(data.display_name || 'athlete').replace(/\s+/g, '-').toLowerCase()}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `${data.display_name} · SW Tracker`,
          text: `${L('sp_share_text')}\n\n${inviteUrl}`,
        });
        return;
      } catch {}
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    await copyFriendInviteLink();
  }, 'image/png');
}

// ==================== 1-TO-1 FRIENDS CHAT & REALTIME NOTIFICATIONS (v17/v24) ====================
function subscribeChatRealtime() {
  if (!sb || !state.user || state.chatChannel) return;
  try {
    state.chatChannel = sb
      .channel(`user_rt_${state.user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'friend_messages', filter: `receiver_id=eq.${state.user.id}` },
        async (payload) => {
          const msg = payload.new;
          if (!msg) return;
          const senderObj = state.peopleMap.get(msg.sender_id);
          const senderName = (senderObj && senderObj.display_name) || 'Friend';
          const chatOpen =
            !document.getElementById('chatModal').classList.contains('hidden') &&
            state.chatFriend &&
            state.chatFriend.id === msg.sender_id;

          if (chatOpen) {
            if (!state.chatMessages.some((m) => m.id === msg.id)) {
              state.chatMessages.push(msg);
              renderChatMessages(true);
            }
            await sb.rpc('mark_chat_read', { p_sender_id: msg.sender_id });
          } else {
            state.unreadBySender[msg.sender_id] = (state.unreadBySender[msg.sender_id] || 0) + 1;
            applyRoleAndProfileUI();
            if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
            playBeep(940, 0.08, 1);
            showToast(`${L('chat_new_msg_from')} ${senderName}`);
            sendAppNotification(`${L('chat_new_msg_from')} ${senderName}`, msg.body || 'Shared item');
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'friendships', filter: `addressee_id=eq.${state.user.id}` },
        async (payload) => {
          const fr = payload.new;
          if (!fr) return;
          const { data } = await sb.from('friendships').select('*');
          state.friendships = data || [];
          applyRoleAndProfileUI();
          if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
          const senderObj = state.peopleMap.get(fr.requester_id);
          const senderName = (senderObj && senderObj.display_name) || '';
          playBeep(880, 0.09, 2);
          showToast(senderName ? `${L('notif_friend_req')} (${senderName})` : L('notif_friend_req'));
          sendAppNotification('SW Tracker', senderName ? `${L('notif_friend_req')} — ${senderName}` : L('notif_friend_req'));
        }
      )
      .subscribe();
  } catch {}
}

function formatChatTime(iso) {
  try {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

async function openFriendChat(friendId, friendName, friendRank = 'BASE') {
  const seq = ++chatLoadSeq;
  state.chatFriend = { id: friendId, name: friendName || 'Athlete', rank: friendRank || 'BASE' };
  state.chatMessages = [];
  document.getElementById('chatFriendName').textContent = state.chatFriend.name;
  document.getElementById('chatFriendRank').textContent = `${L('pr_level_prefix')} ${state.chatFriend.rank}`;
  document.getElementById('chatSharePanel').classList.add('hidden');
  document.getElementById('chatMessagesList').innerHTML = `<div class="muted-text" style="text-align:center;padding:24px 0;">...</div>`;
  openModal('chatModal');

  const myId = state.user.id;
  const { data } = await sb
    .from('friend_messages')
    .select('*')
    .or(`and(sender_id.eq.${myId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${myId})`)
    .order('created_at', { ascending: false })
    .limit(80);

  if (seq !== chatLoadSeq || !state.user || !state.chatFriend || state.chatFriend.id !== friendId) return;
  state.chatMessages = (data || []).reverse();
  renderChatMessages(true);

  // Mark incoming messages as read via safe RPC (v24)
  if ((state.unreadBySender || {})[friendId] || state.chatMessages.some((m) => m.sender_id === friendId && !m.read_at)) {
    await sb.rpc('mark_chat_read', { p_sender_id: friendId });
    if (seq !== chatLoadSeq || !state.user) return;
    delete state.unreadBySender[friendId];
    applyRoleAndProfileUI();
    if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
  }
}

function renderChatMessages(scrollBottom = false) {
  const listEl = document.getElementById('chatMessagesList');
  const myId = state.user.id;
  if (state.chatMessages.length === 0) {
    listEl.innerHTML = `<div class="empty-state">${escapeHtml(L('chat_empty'))}</div>`;
    return;
  }

  listEl.innerHTML = state.chatMessages
    .map((m, idx) => {
      const isMe = m.sender_id === myId;
      let inner = '';
      if (m.msg_type === 'combo' && m.payload) {
        const p = m.payload;
        const isCircuit = p.kind === 'circuit';
        const stepsStr = (p.steps || [])
          .map((s) => `${s.value}${s.metric === 'sec' ? 's' : ''} ${s.exercise}`)
          .join(isCircuit ? ' · ' : ' → ');
        const extra = isCircuit ? ` · ${p.rounds || 1} rounds · Rec ${p.rest_between_sec || 0}s` : '';
        inner = `<div class="chat-shared-card">
          <span class="${isCircuit ? 'badge-ba' : 'badge-sa'}">${escapeHtml(isCircuit ? L('chat_shared_circuit_tag') : L('chat_shared_combo_tag'))}</span>
          <div class="chat-shared-title">${escapeHtml(p.name || 'Combo')}</div>
          <div class="chat-shared-meta mono">${escapeHtml(stepsStr + extra)}</div>
          ${p.notes ? `<div class="chat-shared-meta">"${escapeHtml(p.notes)}"</div>` : ''}
          <div class="chat-shared-actions">
            <button type="button" class="btn-primary-sm" data-chat-act="use-combo" data-msg-idx="${idx}">${escapeHtml(L('chat_use_now'))}</button>
            <button type="button" class="btn-ghost-sm" data-chat-act="save-combo" data-msg-idx="${idx}">${escapeHtml(L('chat_save_combo'))}</button>
          </div>
        </div>`;
      } else if (m.msg_type === 'workout' && m.payload) {
        const p = m.payload;
        const itemsStr = (p.items || [])
          .map((it) => `${it.sets}×${formatPlanTargetVal(it.metricType, it.value, true)} ${it.exercise}${it.load ? ' (' + it.load + ')' : ''}`)
          .join('\n');
        inner = `<div class="chat-shared-card">
          <span class="badge-sa">${escapeHtml(L('chat_shared_workout_tag'))} · ${escapeHtml(p.sessionType || 'SA')}</span>
          <div class="chat-shared-title">${escapeHtml(p.title || p.date || 'Workout')}</div>
          <div class="chat-shared-meta mono" style="white-space:pre-line;">${escapeHtml(itemsStr)}</div>
          <div class="chat-shared-actions">
            <button type="button" class="btn-primary-sm" data-chat-act="copy-workout" data-msg-idx="${idx}">${escapeHtml(L('chat_copy_plan'))}</button>
          </div>
        </div>`;
      } else {
        inner = `<div>${escapeHtml(m.body)}</div>`;
      }
      return `<div class="chat-bubble ${isMe ? 'me' : 'them'}">
        ${inner}
        <div class="chat-bubble-foot">
          ${isMe ? `<button type="button" class="chat-del-btn" data-chat-del-id="${escapeHtml(m.id)}" title="${escapeHtml(L('a11y_del_msg'))}" aria-label="${escapeHtml(L('a11y_del_msg'))}"><span aria-hidden="true">✕</span></button>` : ''}
          <span class="chat-time mono">${formatChatTime(m.created_at)}</span>
        </div>
      </div>`;
    })
    .join('');

  if (scrollBottom) {
    requestAnimationFrame(() => {
      listEl.scrollTop = listEl.scrollHeight;
    });
  }
}

function getShareableWorkouts() {
  const list = [];
  // 1. Recent logged workouts grouped by date
  const byLogDate = new Map();
  for (const w of getRealWorkouts()) {
    if (!byLogDate.has(w.date)) byLogDate.set(w.date, []);
    byLogDate.get(w.date).push(w);
  }
  const logDates = [...byLogDate.keys()].sort().reverse().slice(0, 8);
  for (const d of logDates) {
    const rows = byLogDate.get(d);
    const byEx = new Map();
    for (const r of rows) {
      if (!byEx.has(r.exercise)) byEx.set(r.exercise, []);
      byEx.get(r.exercise).push(r);
    }
    const items = [...byEx.entries()].map(([ex, sets]) => {
      const best = sets.reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a), sets[0]);
      return {
        exercise: ex,
        sets: sets.length,
        metricType: best.metricType || 'sec',
        value: String(best.value || ''),
        load: best.load || '',
        restSec: Number(best.restSec) || 180,
        notes: best.notes || '',
      };
    });
    list.push({
      id: `log_${d}`,
      date: d,
      sessionType: rows[0]?.sessionType || 'SA',
      title: `Log ${d}`,
      items,
    });
  }

  // 2. Planned workouts grouped by date
  const byPlanDate = new Map();
  for (const p of state.plans) {
    if (p.sessionType === 'REST' || p.exercise === '__REST__' || isBreakRow(p)) continue;
    if (!byPlanDate.has(p.date)) byPlanDate.set(p.date, []);
    byPlanDate.get(p.date).push(p);
  }
  const planDates = [...byPlanDate.keys()].sort().reverse().slice(0, 8);
  for (const d of planDates) {
    const rows = byPlanDate.get(d).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    list.push({
      id: `plan_${d}`,
      date: d,
      sessionType: rows[0]?.sessionType || 'SA',
      title: rows[0]?.sessionName || `Piano ${d}`,
      items: rows.map((r) => ({
        exercise: r.exercise,
        sets: Number(r.targetSets) || 4,
        metricType: r.metricType || 'sec',
        value: String(r.targetValue || ''),
        load: r.load || '',
        restSec: Number(r.restSec) || 180,
        notes: r.notes || '',
      })),
    });
  }
  return list;
}

function renderChatShareList() {
  const tab = state.chatShareTab || 'combos';
  document.querySelectorAll('#chatShareTabGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cshare === tab));
  const listEl = document.getElementById('chatShareList');

  if (tab === 'combos') {
    if (state.combos.length === 0) {
      listEl.innerHTML = `<div class="muted-text" style="padding:8px;">${escapeHtml(L('chat_no_combos'))}</div>`;
      return;
    }
    listEl.innerHTML = state.combos
      .slice(0, 25)
      .map((c) => {
        const stepsTxt = (c.steps || []).map((s) => `${s.value}${s.metric === 'sec' ? 's' : ''} ${s.exercise}`).join(' → ');
        return `<button type="button" class="chat-share-item" data-send-combo="${escapeHtml(c.id)}">
          <div style="min-width:0;">
            <div class="ex-item-name">${escapeHtml(c.name)}</div>
            <div class="ex-item-meta">${escapeHtml(stepsTxt)}</div>
          </div>
          <span class="badge-sa">${c.kind === 'circuit' ? 'CIRC' : 'COMBO'}</span>
        </button>`;
      })
      .join('');
    return;
  }

  const workouts = getShareableWorkouts();
  if (workouts.length === 0) {
    listEl.innerHTML = `<div class="muted-text" style="padding:8px;">${escapeHtml(L('chat_no_workouts'))}</div>`;
    return;
  }
  listEl.innerHTML = workouts
    .map((w) => {
      const exStr = w.items.map((it) => it.exercise).slice(0, 3).join(', ');
      return `<button type="button" class="chat-share-item" data-send-workout="${escapeHtml(w.id)}">
        <div style="min-width:0;">
          <div class="ex-item-name">${escapeHtml(w.title)}</div>
          <div class="ex-item-meta">${escapeHtml(exStr)}${w.items.length > 3 ? '…' : ''}</div>
        </div>
        <span class="badge-set mono">${w.items.length} ex</span>
      </button>`;
    })
    .join('');
}

async function sendChatMessage(msgType = 'text', body = '', payload = null) {
  if (!state.chatFriend || !state.user) return;
  const trimmed = String(body || '').trim();
  if (msgType === 'text' && !trimmed) return;
  if (trimmed.length > 1000) {
    showToast(currentLang() === 'en' ? 'Message too long (max 1000 chars)' : 'Messaggio troppo lungo (max 1000 caratteri)');
    return;
  }
  const row = {
    sender_id: state.user.id,
    receiver_id: state.chatFriend.id,
    body: trimmed,
    msg_type: msgType,
    payload,
  };
  const { data, error } = await sb.from('friend_messages').insert(row).select().single();
  if (error || !data) {
    showToast('Error sending message');
    return;
  }
  state.chatMessages.push(data);
  renderChatMessages(true);
  document.getElementById('chatSharePanel').classList.add('hidden');
}

async function handleChatSharedAction(act, msgIdx) {
  const m = state.chatMessages[msgIdx];
  if (!m || !m.payload) return;
  const p = m.payload;

  if (act === 'use-combo') {
    const prefix = p.kind === 'circuit' ? '[CIRCUITO]' : '[COMBO]';
    const stepsTxt = (p.steps || []).map((s) => `${s.value}${s.metric === 'sec' ? 's' : ''} ${s.exercise}`).join(p.kind === 'circuit' ? ' · ' : ' → ');
    selectExercise(`${prefix} ${p.name}`, {
      metricType: 'reps',
      load: p.kind === 'circuit' ? `${p.rounds || 1} rounds · Rec ${p.rest_between_sec || 0}s` : 'Combo',
      notes: stepsTxt,
    });
    document.getElementById('repsInput').value = String(p.kind === 'circuit' ? p.rounds || 1 : 1);
    closeModal('chatModal');
    switchTab('workouts');
    showToast(`${prefix} ${p.name} ✓`);
    return;
  }

  if (act === 'save-combo') {
    const row = {
      kind: p.kind || 'combo',
      name: p.name || 'Combo',
      steps: p.steps || [],
      rest_between_sec: Number(p.rest_between_sec) || 0,
      rounds: Number(p.rounds) || 1,
      notes: p.notes || '',
      is_global: false,
      status: isCoach() ? 'approved' : 'pending',
      created_by: state.user.id,
    };
    const { data, error } = await sb.from('combos_circuits').insert(row).select().single();
    if (checkSbError(error)) return;
    if (data) {
      state.combos.unshift(data);
      showToast(L('chat_combo_saved'));
    }
    return;
  }

  if (act === 'copy-workout') {
    state.pendingCopyWorkout = p;
    document.getElementById('copyWorkoutPreviewName').textContent = `${p.title || 'Workout'} (${(p.items || []).length} ex)`;
    document.getElementById('copyWorkoutDateInput').value = offsetDateISO(1);
    openModal('copyWorkoutDateModal');
  }
}

async function executeCopySharedWorkout(cleanDate) {
  const p = state.pendingCopyWorkout;
  if (!p || !cleanDate) return;
  const existingCount = getPlanForDate(cleanDate).length;
  const items = p.items || [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const entry = {
      id: `plan_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      userId: state.user.id,
      date: cleanDate,
      sessionName: p.title || `Shared ${p.sessionType || 'SA'}`,
      sessionType: p.sessionType || 'SA',
      order: existingCount + i + 1,
      exercise: it.exercise,
      targetSets: Number(it.sets) || 4,
      metricType: it.metricType || 'sec',
      targetValue: String(it.value || ''),
      load: it.load || '',
      restSec: Number(it.restSec) || 180,
      notes: it.notes || '',
      completed: false,
      assignedByCoach: false,
    };
    state.plans.push(entry);
    await upsertPlanDB(entry);
  }
  state.pendingCopyWorkout = null;
  closeModal('copyWorkoutDateModal');
  renderPlannerTab();
  renderTodayPlanRunner();
  showToast(`${L('chat_workout_copied')} (${cleanDate})`);
}

// ==================== SOCIAL TAB (COACH ONLY) ====================
function renderSocialTab() {
  if (!isCoach()) return;
  const valid = state.checkins.filter((c) => c.followersIG !== '' || c.followersTT !== '' || c.subsYT !== '');
  const latest = valid[valid.length - 1] || { followersIG: '', followersTT: '', subsYT: '' };
  const prev = valid.length > 1 ? valid[valid.length - 2] : null;

  document.getElementById('statIG').textContent = formatNum(latest.followersIG);
  document.getElementById('statTT').textContent = formatNum(latest.followersTT);
  document.getElementById('statYT').textContent = formatNum(latest.subsYT);

  const fmtDelta = (curr, old) => (!old || curr === '' || old === '' ? 'Baseline' : Number(curr) - Number(old) >= 0 ? `+${Number(curr) - Number(old)}` : `${Number(curr) - Number(old)}`);
  document.getElementById('deltaIG').textContent = fmtDelta(latest.followersIG, prev && prev.followersIG);
  document.getElementById('deltaTT').textContent = fmtDelta(latest.followersTT, prev && prev.followersTT);
  document.getElementById('deltaYT').textContent = fmtDelta(latest.subsYT, prev && prev.subsYT);

  const topPlatform = Math.max(Number(latest.followersIG) || 0, Number(latest.followersTT) || 0);
  const pct = Math.min(100, (topPlatform / 10000) * 100);
  document.getElementById('goalPct').textContent = `${pct.toFixed(1)}%`;
  document.getElementById('goalFill').style.width = `${pct}%`;

  const listEl = document.getElementById('socialList');
  const filtered = state.social.filter((item) => state.socialFilter === 'ALL' || String(item.status || '').toLowerCase().includes(state.socialFilter.toLowerCase()));
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun contenuto. Premi "+ Nuovo Reel" per aggiungerlo.</div>`;
    return;
  }
  listEl.innerHTML = filtered
    .map((item) => {
      const stLower = String(item.status || '').toLowerCase();
      const statusCls = stLower.includes('pubblic') ? 'status-pub' : stLower.includes('mont') || stLower.includes('gir') ? 'status-wip' : 'status-plan';
      const totalViews = (Number(item.viewsIG) || 0) + (Number(item.viewsTT) || 0) + (Number(item.viewsYT) || 0);
      return `<button type="button" class="social-card btn-reset-card" data-social-id="${escapeHtml(item.id)}">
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
        </div>
      </button>`;
    })
    .join('');
}

function openSocialEditor(id = null) {
  document.getElementById('socialForm').reset();
  const it = id ? state.social.find((s) => s.id === id) : null;
  if (it) {
    document.getElementById('socialModalTitle').textContent = 'Modifica Reel / Video';
    document.getElementById('socId').value = it.id;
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
    document.getElementById('socId').value = '';
    document.getElementById('socDate').value = todayISO();
  }
  openModal('socialModal');
}

// ==================== DASHBOARD & PERSONALIZED CHARTS ====================
function renderDashboard() {
  const realSets = getRealWorkouts();
  const fullPlancheSets = realSets.filter(isStrictFullPlanche);
  document.getElementById('kpiPlanche').textContent = fullPlancheSets.length ? `${Math.max(...fullPlancheSets.map((w) => Number(w.value) || 0)).toFixed(1)}s` : '—';
  document.getElementById('kpiPlancheSub').textContent = fullPlancheSets.length ? `${fullPlancheSets.length} tentativi Full liberi` : 'Solo Full libero (no elastico)';

  const fullFLSets = realSets.filter(isStrictFullFrontLever);
  document.getElementById('kpiFL').textContent = fullFLSets.length ? `${Math.max(...fullFLSets.map((w) => Number(w.value) || 0)).toFixed(1)}s` : '—';
  document.getElementById('kpiFLSub').textContent = fullFLSets.length ? `${fullFLSets.length} tentativi Full liberi` : 'Solo Full libero (no elastico)';

  const weightedVals = realSets.filter((w) => /pull|muscle-up|mu/i.test(w.exercise)).map((w) => parseLoadKg(w.load)).filter((v) => v !== null);
  document.getElementById('kpiWeighted').textContent = weightedVals.length ? `+${Math.max(...weightedVals)}kg` : '—';
  document.getElementById('kpiWeightedSub').textContent = weightedVals.length ? 'PR dal log' : 'Nessun carico loggato';

  if (isCoach() && !isViewingOther()) {
    document.getElementById('kpiFourthLabel').textContent = 'TOTALE FOLLOWER';
    const latestChk = state.checkins[state.checkins.length - 1] || { followersIG: 0, followersTT: 0, subsYT: 0 };
    const totFol = (Number(latestChk.followersIG) || 0) + (Number(latestChk.followersTT) || 0) + (Number(latestChk.subsYT) || 0);
    document.getElementById('kpiFollowers').textContent = formatNum(totFol);
    document.getElementById('kpiFollowersSub').textContent = 'IG + TT + YT';
  } else {
    const st = computeStreakStats();
    document.getElementById('kpiFourthLabel').textContent = 'STREAK ATTIVA';
    document.getElementById('kpiFollowers').textContent = `${st.current}g`;
    document.getElementById('kpiFollowersSub').textContent = `Record: ${st.best} giorni`;
  }

  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const recent = realSets.filter((w) => w.date >= cutoff && w.latPain !== '');
  const avgLat = recent.length ? recent.reduce((acc, w) => acc + Number(w.latPain || 0), 0) / recent.length : 0;
  document.getElementById('healthLat').textContent = `${avgLat.toFixed(1)} / 10 — ${avgLat <= 1 ? 'Verde' : avgLat <= 2.5 ? 'Attenzione' : 'Stop Carico'}`;
  document.getElementById('healthSets').textContent = String(realSets.length);

  if (typeof window.Chart === 'undefined') return;
  renderIsoChart();
  renderWeightedChart();
  renderIntensityTrendChart();
  if (isCoach() && !isViewingOther()) renderSocialChart();
}

function renderIntensityTrendChart() {
  const ctx = document.getElementById('intensityTrendChart');
  if (!ctx) return;
  const byDate = new Map();
  for (const w of getRealWorkouts()) {
    if (!w.date) continue;
    if (!byDate.has(w.date)) byDate.set(w.date, []);
    byDate.get(w.date).push(w);
  }
  const points = [];
  for (const d of [...byDate.keys()].sort()) {
    const info = computeSessionIntensity(byDate.get(d));
    if (info) points.push({ date: d, pct: info.pct });
  }
  const recent = points.slice(-20);
  const labels = recent.length ? recent.map((p) => p.date.slice(5)) : ['—'];
  const data = recent.length ? recent.map((p) => p.pct) : [0];
  const pointColors = recent.length
    ? recent.map((p) => (p.pct >= 85 ? '#D91E2A' : p.pct >= 75 ? '#F59E0B' : p.pct >= 60 ? '#38BDF8' : '#10B981'))
    : ['#71717A'];

  if (state.charts.intensity) state.charts.intensity.destroy();
  state.charts.intensity = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: currentLang() === 'en' ? 'Intensity (%)' : 'Intensità (%)',
          data,
          borderColor: '#38BDF8',
          backgroundColor: 'rgba(56, 189, 248, 0.14)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: pointColors,
          pointBorderColor: pointColors,
        },
      ],
    },
    options: {
      ...CHART_COMMON,
      scales: {
        ...CHART_COMMON.scales,
        y: { ...CHART_COMMON.scales.y, min: 0, max: 100 },
      },
    },
  });
}

const CHART_COMMON = {
  responsive: true,
  maintainAspectRatio: false,
  animation: prefersReducedMotion() ? false : { duration: 220 },
  plugins: { legend: { labels: { color: '#A3A3A3', boxWidth: 10, font: { size: 11 } } } },
  scales: {
    x: { ticks: { color: '#9A9AA6', font: { size: 10 } }, grid: { color: '#1B1B1B' } },
    y: { ticks: { color: '#9A9AA6', font: { size: 10 } }, grid: { color: '#1B1B1B' }, beginAtZero: true },
  },
};

function renderIsoChart() {
  const skill = document.getElementById('isoChartSkill').value;
  const byDate = new Map();
  for (const w of getRealWorkouts()) {
    if (w.metricType !== 'sec' || isAssistedLoad(w.load)) continue;
    if (String(w.exercise || '').trim().toLowerCase() === skill.toLowerCase()) {
      const cur = byDate.get(w.date) || 0;
      if (Number(w.value) > cur) byDate.set(w.date, Number(w.value));
    }
  }
  const labels = [...byDate.keys()].sort();
  const data = labels.length ? labels.map((d) => byDate.get(d)) : [0];
  const finalLabels = labels.length ? labels.map((d) => d.slice(5)) : ['Nessun dato'];
  if (state.charts.iso) state.charts.iso.destroy();
  state.charts.iso = new Chart(document.getElementById('isoChart'), {
    type: 'line',
    data: { labels: finalLabels, datasets: [{ label: `${skill} (max s)`, data, borderColor: '#DC2626', backgroundColor: 'rgba(185, 28, 28, 0.14)', fill: true, tension: 0.3, pointRadius: 4, pointBackgroundColor: '#DC2626' }] },
    options: CHART_COMMON,
  });
}

function renderWeightedChart() {
  const pullMap = new Map(), muMap = new Map();
  for (const w of getRealWorkouts()) {
    const kg = parseLoadKg(w.load);
    if (kg === null) continue;
    if (/muscle-up|mu\b/i.test(w.exercise)) muMap.set(w.date, Math.max(muMap.get(w.date) || 0, kg));
    else if (/pull/i.test(w.exercise)) pullMap.set(w.date, Math.max(pullMap.get(w.date) || 0, kg));
  }
  const dates = [...new Set([...pullMap.keys(), ...muMap.keys()])].sort();
  const labels = dates.length ? dates.map((d) => d.slice(5)) : ['—'];
  if (state.charts.weighted) state.charts.weighted.destroy();
  state.charts.weighted = new Chart(document.getElementById('weightedChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Weighted Pull-Up (+kg)', data: dates.length ? dates.map((d) => pullMap.get(d) ?? null) : [0], backgroundColor: '#B91C1C', borderRadius: 6 },
        { label: 'Weighted MU (+kg)', data: dates.length ? dates.map((d) => muMap.get(d) ?? null) : [0], backgroundColor: '#71717A', borderRadius: 6 },
      ],
    },
    options: CHART_COMMON,
  });
}

function renderSocialChart() {
  if (state.charts.social) state.charts.social.destroy();
  const ctx = document.getElementById('socialChart');
  if (state.socialChartMode === 'followers') {
    const valid = state.checkins.filter((c) => c.followersIG !== '' || c.followersTT !== '' || c.subsYT !== '');
    state.charts.social = new Chart(ctx, {
      type: 'line',
      data: {
        labels: valid.map((c) => (c.date ? c.date.slice(5) : c.week)),
        datasets: [
          { label: 'Instagram', data: valid.map((c) => Number(c.followersIG) || null), borderColor: '#FFFFFF', tension: 0.3, pointRadius: 4 },
          { label: 'TikTok', data: valid.map((c) => Number(c.followersTT) || null), borderColor: '#A1A1AA', tension: 0.3, pointRadius: 4 },
          { label: 'YouTube', data: valid.map((c) => Number(c.subsYT) || null), borderColor: '#71717A', tension: 0.3, pointRadius: 3 },
        ],
      },
      options: CHART_COMMON,
    });
  } else {
    const items = state.social.slice(0, 8).reverse();
    state.charts.social = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: items.map((s) => (s.title || 'Reel').slice(0, 14) + '…'),
        datasets: [{ label: 'Total Views', data: items.map((s) => (Number(s.viewsIG) || 0) + (Number(s.viewsTT) || 0) + (Number(s.viewsYT) || 0)), backgroundColor: '#FFFFFF', borderRadius: 6 }],
      },
      options: CHART_COMMON,
    });
  }
}

// ==================== MODALS, FOCUS TRAP, BACK HISTORY & SWIPE-TO-DISMISS ====================
const _overlayStack = [];
let _closingViaPopstate = false;
let _ignoreNextPopstate = 0;

function getFocusableIn(container) {
  if (!container) return [];
  return [
    ...container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ),
  ].filter((el) => !el.closest('.hidden') && el.offsetParent !== null);
}

function pushOverlayFocus(id, onClose) {
  const el = document.getElementById(id);
  if (!el) return;
  const existingIdx = _overlayStack.findIndex((o) => o.id === id);
  let alreadyHadHistory = false;
  if (existingIdx !== -1) {
    alreadyHadHistory = Boolean(_overlayStack[existingIdx].hasHistory);
    _overlayStack.splice(existingIdx, 1);
  }
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let hasHistory = alreadyHadHistory;
  if (!alreadyHadHistory) {
    try {
      window.history.pushState({ busaswOverlay: id, ts: Date.now() }, '');
      hasHistory = true;
    } catch {}
  }
  _overlayStack.push({ id, prevFocus, onClose, hasHistory });
  const shell = document.getElementById('appShell');
  if (shell) shell.inert = true;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  requestAnimationFrame(() => {
    const focusables = getFocusableIn(el);
    (focusables[0] || el).focus({ preventScroll: true });
  });
}

function popOverlayFocus(id) {
  const idx = _overlayStack.findIndex((o) => o.id === id);
  let popped = null;
  if (idx !== -1) popped = _overlayStack.splice(idx, 1)[0];
  if (_overlayStack.length === 0) {
    const shell = document.getElementById('appShell');
    if (shell) shell.inert = false;
  }
  if (popped && popped.hasHistory && !_closingViaPopstate) {
    _ignoreNextPopstate++;
    try { window.history.back(); } catch { _ignoreNextPopstate = Math.max(0, _ignoreNextPopstate - 1); }
  }
  if (popped && popped.prevFocus && document.contains(popped.prevFocus)) {
    try { popped.prevFocus.focus({ preventScroll: true }); } catch {}
  }
}

window.addEventListener('popstate', () => {
  if (_ignoreNextPopstate > 0) {
    _ignoreNextPopstate--;
    return;
  }
  if (_overlayStack.length > 0) {
    const top = _overlayStack[_overlayStack.length - 1];
    _closingViaPopstate = true;
    try {
      if (top && typeof top.onClose === 'function') top.onClose();
    } finally {
      _closingViaPopstate = false;
    }
  }
});

function initSwipeToDismiss() {
  // 1. Vertical downward swipe-to-dismiss on modal sheets (only from header/drag-handle or scrollTop === 0)
  document.querySelectorAll('.modal').forEach((modal) => {
    const sheet = modal.querySelector('.modal-sheet');
    if (!sheet) return;
    let startY = 0;
    let startX = 0;
    let startTime = 0;
    let eligible = false;
    let dragging = false;
    let currentDy = 0;

    sheet.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const rect = sheet.getBoundingClientRect();
      const inHandleOrHead = (t.clientY - rect.top) <= 44 || Boolean(e.target.closest('.modal-head'));
      eligible = inHandleOrHead || sheet.scrollTop <= 0;
      dragging = false;
      currentDy = 0;
      startY = t.clientY;
      startX = t.clientX;
      startTime = Date.now();
    }, { passive: true });

    sheet.addEventListener('touchmove', (e) => {
      if (!eligible || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dy = t.clientY - startY;
      const dx = t.clientX - startX;
      if (!dragging) {
        if (dy < 8 || Math.abs(dx) > Math.abs(dy) * 0.85) {
          if (dy < -4) eligible = false;
          return;
        }
        if (sheet.scrollTop > 0 && !e.target.closest('.modal-head') && (startY - sheet.getBoundingClientRect().top) > 44) {
          eligible = false;
          return;
        }
        dragging = true;
        sheet.classList.add('is-dragging');
      }
      if (dragging) {
        currentDy = Math.max(0, dy);
        if (!prefersReducedMotion()) {
          sheet.style.transform = `translateY(${currentDy}px)`;
        }
        e.preventDefault();
      }
    }, { passive: false });

    const finishDrag = () => {
      if (!dragging) return;
      sheet.classList.remove('is-dragging');
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = currentDy / elapsed;
      dragging = false;
      eligible = false;
      if (currentDy > 95 || (currentDy > 45 && velocity > 0.55)) {
        sheet.style.transform = '';
        closeModal(modal.id);
      } else {
        sheet.style.transform = '';
      }
      currentDy = 0;
    };
    sheet.addEventListener('touchend', finishDrag, { passive: true });
    sheet.addEventListener('touchcancel', finishDrag, { passive: true });
  });

  // 2. Horizontal rightward swipe-to-dismiss on the right-anchored side drawer
  const drawerBackdrop = document.getElementById('sideDrawerBackdrop');
  const drawer = drawerBackdrop?.querySelector('.side-drawer');
  if (drawerBackdrop && drawer) {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let dragging = false;
    let currentDx = 0;

    drawer.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      dragging = false;
      currentDx = 0;
    }, { passive: true });

    drawer.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          dragging = true;
          drawer.classList.add('is-dragging');
        } else {
          return;
        }
      }
      if (dragging) {
        currentDx = Math.max(0, dx);
        if (!prefersReducedMotion()) {
          drawer.style.transform = `translateX(${currentDx}px)`;
        }
        e.preventDefault();
      }
    }, { passive: false });

    const finishDrawerDrag = () => {
      if (!dragging) return;
      drawer.classList.remove('is-dragging');
      const velocity = currentDx / Math.max(1, Date.now() - startTime);
      dragging = false;
      if (currentDx > 85 || (currentDx > 40 && velocity > 0.5)) {
        drawer.style.transform = '';
        drawerBackdrop.classList.add('hidden');
        popOverlayFocus('sideDrawerBackdrop');
      } else {
        drawer.style.transform = '';
      }
      currentDx = 0;
    };
    drawer.addEventListener('touchend', finishDrawerDrag, { passive: true });
    drawer.addEventListener('touchcancel', finishDrawerDrag, { passive: true });
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const sug = document.getElementById('planExSuggestions');
    if (sug && !sug.classList.contains('hidden')) {
      sug.classList.add('hidden');
      document.getElementById('planExName')?.setAttribute('aria-expanded', 'false');
      return;
    }
    const sharePanel = document.getElementById('chatSharePanel');
    if (sharePanel && !sharePanel.classList.contains('hidden')) {
      sharePanel.classList.add('hidden');
      return;
    }
    if (_overlayStack.length > 0) {
      e.preventDefault();
      const top = _overlayStack[_overlayStack.length - 1];
      if (top && typeof top.onClose === 'function') top.onClose();
    }
    return;
  }
  if (e.key === 'Tab' && _overlayStack.length > 0) {
    const top = _overlayStack[_overlayStack.length - 1];
    const el = top && document.getElementById(top.id);
    if (!el || el.classList.contains('hidden')) return;
    const focusables = getFocusableIn(el);
    if (focusables.length === 0) {
      e.preventDefault();
      el.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }
});

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  pushOverlayFocus(id, () => closeModal(id));
  if (id === 'settingsModal' && typeof syncPushToggleUI === 'function') {
    syncPushToggleUI();
  }
}
function closeModal(id) {
  if (id === 'dayDetailModal') saveDaySessionMeta();
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
  popOverlayFocus(id);
}

function renderExerciseSearchResults() {
  const raw = document.getElementById('exerciseSearchInput').value.trim();
  const q = raw.toLowerCase();
  const listEl = document.getElementById('exerciseResultsList');
  const prevScroll = listEl.scrollTop;
  const pinNames = getPinnedExerciseNames();
  const pins = new Set(pinNames.map((p) => p.toLowerCase()));

  if (state.exerciseTypeFilter === 'STARRED') {
    const starredMatches = pinNames
      .filter((name) => !q || name.toLowerCase().includes(q))
      .map((name) => {
        const dbEx = state.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
        const meta = inferExerciseMeta(name);
        return {
          name,
          category: dbEx ? dbEx.category : (name.startsWith('[COMBO]') ? 'Combo' : name.startsWith('[CIRCUITO]') ? 'Circuito' : '1-Tap'),
          level: dbEx ? dbEx.level : 'Preferito',
          type: dbEx ? dbEx.type : meta.type,
        };
      });

    if (starredMatches.length === 0) {
      listEl.innerHTML = `<div class="empty-state">${raw ? `Nessun preferito trovato per "${escapeHtml(raw)}".` : 'Nessun esercizio o combo nei preferiti. Tocca ★ per aggiungerne!'}</div>`;
      return;
    }

    listEl.innerHTML = starredMatches
      .map((ex) => `<div class="ex-item-wrap">
        <button type="button" class="ex-item" data-pick-ex="${escapeHtml(ex.name)}">
          <div><div class="ex-item-name">${escapeHtml(ex.name)}</div><div class="ex-item-meta">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)}</div></div>
          <span class="${getBadgeClass(ex.type)}">${escapeHtml(ex.type || 'SA')}</span>
        </button>
        <button type="button" class="pin-btn pinned" data-pin-ex="${escapeHtml(ex.name)}" aria-pressed="true" aria-label="${escapeHtml(L('a11y_pin_ex'))} ${escapeHtml(ex.name)}" title="Rimuovi dai 1-Tap"><span aria-hidden="true">★</span></button>
      </div>`)
      .join('');
    return;
  }

  const matches = state.exercises
    .filter((ex) => (state.exerciseTypeFilter === 'ALL' || ex.type === state.exerciseTypeFilter) && (!q || ex.name.toLowerCase().includes(q) || (ex.category || '').toLowerCase().includes(q)))
    .slice(0, 60);

  if (matches.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun esercizio trovato per "${escapeHtml(raw)}".
      ${raw ? `<div style="margin-top:10px;"><button type="button" class="ac-create" data-db-create="${escapeHtml(raw)}">+ Aggiungi "${escapeHtml(raw)}" al Database</button></div>` : ''}
    </div>`;
    return;
  }

  listEl.innerHTML = matches
    .map((ex) => {
      const isPinned = pins.has(ex.name.toLowerCase());
      return `<div class="ex-item-wrap">
        <button type="button" class="ex-item" data-pick-ex="${escapeHtml(ex.name)}">
          <div><div class="ex-item-name">${escapeHtml(ex.name)}</div><div class="ex-item-meta">${escapeHtml(ex.category)} · ${escapeHtml(ex.level)}</div></div>
          <span class="${getBadgeClass(ex.type)}">${escapeHtml(ex.type || 'SA')}</span>
        </button>
        <button type="button" class="pin-btn ${isPinned ? 'pinned' : ''}" data-pin-ex="${escapeHtml(ex.name)}" aria-pressed="${isPinned ? 'true' : 'false'}" aria-label="${escapeHtml(L('a11y_pin_ex'))} ${escapeHtml(ex.name)}" title="${escapeHtml(L('a11y_pin_ex'))}"><span aria-hidden="true">★</span></button>
      </div>`;
    })
    .join('');
  listEl.scrollTop = prevScroll;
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

// ==================== AUTH HANDLERS ====================
function showAuthScreen() {
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('appShell').classList.add('hidden');
}

function showAppShell() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
}

let _authFailCount = 0;
let _authCooldownUntil = 0;

async function handleAuthSubmit(e) {
  e.preventDefault();
  const errEl = document.getElementById('authError');
  const emailInp = document.getElementById('authEmail');
  const pwdInp = document.getElementById('authPassword');
  errEl.classList.add('hidden');
  [emailInp, pwdInp].forEach((inp) => {
    inp?.removeAttribute('aria-invalid');
    inp?.removeAttribute('aria-describedby');
  });
  const now = Date.now();
  if (now < _authCooldownUntil) {
    const waitSec = Math.ceil((_authCooldownUntil - now) / 1000);
    errEl.textContent = currentLang() === 'en'
      ? `Too many attempts. Please wait ${waitSec}s.`
      : `Troppi tentativi. Attendi ${waitSec}s.`;
    errEl.classList.remove('hidden');
    return;
  }
  const email = emailInp.value.trim();
  const password = pwdInp.value;
  const btn = document.getElementById('btnAuthSubmit');
  btn.disabled = true;

  try {
    if (state.authMode === 'login') {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      state.user = data.user;
    } else {
      const termsChk = document.getElementById('authConsentTerms');
      if (termsChk && !termsChk.checked) {
        throw new Error(L('auth_consent_terms_err'));
      }
      const healthConsent = Boolean(document.getElementById('authConsentHealth')?.checked);
      const displayName = document.getElementById('authName').value.trim() || email.split('@')[0];
      const inviteCode = document.getElementById('authInvite').value.trim().toUpperCase();
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName, invite_code: inviteCode, health_consent: healthConsent } },
      });
      if (error) throw error;
      state.prefs.healthConsent = healthConsent;
      saveJSON(PREFS_KEY, state.prefs);
      if (!data.session) {
        const signInRes = await sb.auth.signInWithPassword({ email, password });
        if (signInRes.error) throw signInRes.error;
        state.user = signInRes.data.user;
      } else {
        state.user = data.user;
      }
    }
    state.viewingUserId = state.user.id;
    _authFailCount = 0;
    _authCooldownUntil = 0;
    applyHealthConsentUI();
    showAppShell();
    await loadUserData(true);
    showToast('Benvenuto su Calisthenics Tracker!');
    if (state.profile && !state.profile.prs_completed) {
      openPRModal();
    }
  } catch (err) {
    _authFailCount = Math.min(_authFailCount + 1, 5);
    const cooldownMs = Math.min(30000, 2000 * Math.pow(2, _authFailCount - 1));
    _authCooldownUntil = Date.now() + cooldownMs;
    const msg = String(err.message || err);
    errEl.textContent = msg.includes('Codice invito')
      ? 'Codice invito non valido. Chiedilo a @busa.sw!'
      : msg.includes('Invalid login')
        ? 'Email o password errati.'
        : msg;
    errEl.classList.remove('hidden');
    [emailInp, pwdInp].forEach((inp) => {
      inp?.setAttribute('aria-invalid', 'true');
      inp?.setAttribute('aria-describedby', 'authError');
    });
  } finally {
    btn.disabled = false;
  }
}

// ==================== EVENT WIRING ====================
function initEvents() {
  // Auth mode toggle
  document.querySelectorAll('#authModeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.authMode = btn.dataset.authMode;
      document.querySelectorAll('#authModeGroup .seg-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      const isReg = state.authMode === 'register';
      document.getElementById('authNameWrap').classList.toggle('hidden', !isReg);
      document.getElementById('authInviteWrap').classList.toggle('hidden', !isReg);
      const submitBtn = document.getElementById('btnAuthSubmit');
      submitBtn.dataset.i18n = isReg ? 'auth_submit_reg' : 'auth_submit_login';
      submitBtn.textContent = isReg ? L('auth_submit_reg') : L('auth_submit_login');
      const pwdInp = document.getElementById('authPassword');
      if (pwdInp) {
        pwdInp.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
        if (isReg) pwdInp.setAttribute('minlength', '8');
        else pwdInp.removeAttribute('minlength');
        const phKey = isReg ? 'auth_pwd_ph' : 'auth_pwd_login_ph';
        pwdInp.dataset.i18nPh = phKey;
        pwdInp.placeholder = L(phKey);
      }
      document.getElementById('authError').classList.add('hidden');
    });
  });
  document.getElementById('authForm').addEventListener('submit', handleAuthSubmit);

  // Bottom nav
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Mobile horizontal swipe between tabs (smart-filtered to ignore sliders, strips & modals)
  const mainEl = document.querySelector('.main-content');
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeValid = false;

  mainEl.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) { swipeValid = false; return; }
      const target = e.target;
      if (
        target.closest('input, textarea, select, .preset-strip, .quick-pills.scroll-x, .repeat-chips, .modal, .drawer-backdrop, .fs-timer')
      ) {
        swipeValid = false;
        return;
      }
      if (document.querySelector('.modal:not(.hidden), .drawer-backdrop:not(.hidden), .fs-timer:not(.hidden)')) {
        swipeValid = false;
        return;
      }
      swipeStartX = e.touches[0].clientX;
      swipeStartY = e.touches[0].clientY;
      swipeValid = true;
    },
    { passive: true }
  );

  mainEl.addEventListener(
    'touchend',
    (e) => {
      if (!swipeValid || e.changedTouches.length !== 1) return;
      swipeValid = false;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const dy = e.changedTouches[0].clientY - swipeStartY;
      if (Math.abs(dx) < 68 || Math.abs(dy) > Math.abs(dx) * 0.6) return;

      const tabs = isCoach() ? ['workouts', 'plan', 'friends', 'social', 'dashboard'] : ['workouts', 'plan', 'friends', 'dashboard'];
      const activeBtn = document.querySelector('.nav-btn.active');
      const current = activeBtn ? activeBtn.dataset.tab : 'workouts';
      const idx = tabs.indexOf(current);
      if (idx === -1) return;

      if (dx < 0 && idx < tabs.length - 1) {
        switchTab(tabs[idx + 1]);
      } else if (dx > 0 && idx > 0) {
        switchTab(tabs[idx - 1]);
      }
    },
    { passive: true }
  );

  // Coach Bar & Panel
  document.getElementById('coachAthleteSelect').addEventListener('change', async (e) => {
    state.viewingUserId = e.target.value;
    await loadViewedUserRecords();
    applyRoleAndProfileUI();
    renderAll();
  });
  document.getElementById('btnBackToSelf').addEventListener('click', async () => {
    state.viewingUserId = state.user.id;
    await loadViewedUserRecords();
    applyRoleAndProfileUI();
    renderAll();
  });
  document.getElementById('btnOpenCoachModal').addEventListener('click', openCoachPanel);

  document.getElementById('coachAthletesList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-coach-open-uid]');
    if (!btn) return;
    state.viewingUserId = btn.dataset.coachOpenUid;
    closeModal('coachModal');
    await loadViewedUserRecords();
    applyRoleAndProfileUI();
    renderAll();
  });

  document.getElementById('coachPendingExList').addEventListener('click', async (e) => {
    const appBtn = e.target.closest('[data-approve-ex]');
    if (appBtn) {
      await withBusy(appBtn, async () => {
        const { error } = await sb.from('exercises').update({ is_global: true, status: 'approved' }).eq('id', Number(appBtn.dataset.approveEx));
        if (checkSbError(error)) return;
        showToast('Esercizio approvato per tutti ✓');
        await loadUserData(true);
        await openCoachPanel();
      });
      return;
    }
    const rejBtn = e.target.closest('[data-reject-ex]');
    if (rejBtn) {
      await withBusy(rejBtn, async () => {
        const { error } = await sb.from('exercises').update({ is_global: false, status: 'rejected' }).eq('id', Number(rejBtn.dataset.rejectEx));
        if (checkSbError(error)) return;
        showToast('Esercizio lasciato privato');
        await loadUserData(true);
        await openCoachPanel();
      });
      return;
    }
    const appCombo = e.target.closest('[data-approve-combo]');
    if (appCombo) {
      await withBusy(appCombo, async () => {
        const { error } = await sb.from('combos_circuits').update({ is_global: true, status: 'approved' }).eq('id', Number(appCombo.dataset.approveCombo));
        if (checkSbError(error)) return;
        showToast('Approvato nel DB globale ✓');
        await loadUserData(true);
        await openCoachPanel();
      });
      return;
    }
    const rejCombo = e.target.closest('[data-reject-combo]');
    if (rejCombo) {
      await withBusy(rejCombo, async () => {
        const { error } = await sb.from('combos_circuits').update({ is_global: false, status: 'rejected' }).eq('id', Number(rejCombo.dataset.rejectCombo));
        if (checkSbError(error)) return;
        showToast('Lasciato privato');
        await loadUserData(true);
        await openCoachPanel();
      });
    }
  });

  // Side Menu Drawer
  const closeDrawer = () => {
    document.getElementById('sideDrawerBackdrop').classList.add('hidden');
    popOverlayFocus('sideDrawerBackdrop');
  };
  document.getElementById('btnOpenDrawer').addEventListener('click', () => {
    applyRoleAndProfileUI();
    document.getElementById('sideDrawerBackdrop').classList.remove('hidden');
    pushOverlayFocus('sideDrawerBackdrop', closeDrawer);
  });
  document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
  document.getElementById('sideDrawerBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'sideDrawerBackdrop') closeDrawer();
  });
  document.getElementById('btnDrawerCoach').addEventListener('click', () => {
    closeDrawer();
    openCoachPanel();
  });
  const openOwnProfile = () => {
    closeDrawer();
    if (state.user) openFriendPublicProfile(state.user.id);
  };
  document.getElementById('btnOpenMyProfile').addEventListener('click', openOwnProfile);
  document.getElementById('btnDrawerProfileHeader').addEventListener('click', openOwnProfile);
  document.getElementById('btnOpenEditProfile').addEventListener('click', () => {
    closeModal('friendProfileModal');
    openEditProfileModal();
  });
  document.getElementById('btnOpenPrsFromProfile').addEventListener('click', () => {
    closeModal('friendProfileModal');
    openPRModal();
  });
  document.getElementById('btnShareProfileCard').addEventListener('click', openShareProfileModal);
  document.getElementById('btnShareProfileExport').addEventListener('click', exportShareProfilePng);
  document.getElementById('btnCopyFriendLink').addEventListener('click', copyFriendInviteLink);
  ['spShowAvatar', 'spShowBody', 'spShowStreak', 'spShowFreestyle'].forEach((id) => {
    document.getElementById(id).addEventListener('change', () => renderShareProfileCanvas(state.viewingProfileData));
  });
  document.getElementById('spStreetChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sp-street]');
    if (!btn) return;
    const key = btn.dataset.spStreet;
    if (state.spSelectedStreet.has(key)) state.spSelectedStreet.delete(key);
    else state.spSelectedStreet.add(key);
    btn.classList.toggle('active', state.spSelectedStreet.has(key));
    renderShareProfileCanvas(state.viewingProfileData);
  });
  document.getElementById('spSkillsChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sp-skill]');
    if (!btn) return;
    const key = btn.dataset.spSkill;
    if (state.spSelectedSkills.has(key)) state.spSelectedSkills.delete(key);
    else state.spSelectedSkills.add(key);
    btn.classList.toggle('active', state.spSelectedSkills.has(key));
    renderShareProfileCanvas(state.viewingProfileData);
  });
  document.getElementById('epAvatarInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !state.user) return;
    try {
      const blob = await compressAvatarBlob(file);
      const path = `${state.user.id}/avatar.jpg`;
      const { error: upErr } = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (upErr) throw upErr;
      const { data: urlData } = sb.storage.from('avatars').getPublicUrl(path);
      const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;
      const { error: dbErr } = await sb.from('profiles').update({ avatar_url: avatarUrl }).eq('id', state.user.id);
      if (dbErr) throw dbErr;
      state.profile.avatar_url = avatarUrl;
      renderAvatarSlot(document.getElementById('epAvatarImg'), document.getElementById('epAvatarInitials'), avatarUrl, state.profile.display_name);
      document.getElementById('btnRemoveAvatar').classList.remove('hidden');
      applyRoleAndProfileUI();
      showToast(L('ep_photo_uploaded'));
    } catch (err) {
      console.error('Avatar upload error:', err?.code || err?.message || 'unknown');
      showToast(L('ep_photo_err'));
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnRemoveAvatar').addEventListener('click', async () => {
    if (!state.user) return;
    await sb.storage.from('avatars').remove([`${state.user.id}/avatar.jpg`]);
    const { error } = await sb.from('profiles').update({ avatar_url: null }).eq('id', state.user.id);
    if (checkSbError(error)) return;
    state.profile.avatar_url = null;
    renderAvatarSlot(document.getElementById('epAvatarImg'), document.getElementById('epAvatarInitials'), null, state.profile.display_name);
    document.getElementById('btnRemoveAvatar').classList.add('hidden');
    applyRoleAndProfileUI();
  });
  document.getElementById('editProfileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = document.getElementById('epDisplayName').value.trim();
    const hRaw = document.getElementById('epHeightCm').value;
    const wRaw = document.getElementById('epWeightKg').value;
    const heightCm = hRaw === '' ? null : Number(hRaw);
    const weightKg = wRaw === '' ? null : Number(wRaw);
    const trainingStart = document.getElementById('epTrainingStart').value || null;
    const hideWeight = document.getElementById('epHideWeight').checked;
    const { error } = await sb
      .from('profiles')
      .update({
        display_name: displayName,
        height_cm: heightCm,
        weight_kg: weightKg,
        training_start: trainingStart,
        hide_weight: hideWeight,
      })
      .eq('id', state.user.id);
    if (checkSbError(error)) return;
    state.profile.display_name = displayName;
    state.profile.height_cm = heightCm;
    state.profile.weight_kg = weightKg;
    state.profile.training_start = trainingStart;
    state.profile.hide_weight = hideWeight;
    closeModal('editProfileModal');
    applyRoleAndProfileUI();
    showToast(L('ep_saved_toast'));
    openFriendPublicProfile(state.user.id);
  });

  // PR Profile Modal Events (v16 — 3 Categories + Freestyle Opt-in)
  document.getElementById('btnOpenPRs').addEventListener('click', () => {
    closeDrawer();
    openPRModal();
  });
  document.querySelectorAll('#prCatGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prCat = btn.dataset.prcat;
      renderPRModalCategory();
    });
  });
  document.getElementById('btnFreestyleYes').addEventListener('click', () => {
    state.doesFreestyleDraft = true;
    renderPRModalCategory();
  });
  document.getElementById('btnFreestyleNo').addEventListener('click', () => {
    state.doesFreestyleDraft = false;
    state.prCat = 'street';
    renderPRModalCategory();
  });
  document.getElementById('chkDoesFreestyle').addEventListener('change', (e) => {
    state.doesFreestyleDraft = e.target.checked;
    renderPRModalCategory();
  });
  document.getElementById('prSkillsList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pr-toggle]');
    if (!btn) return;
    const key = btn.dataset.prToggle;
    const input = document.querySelector(`[data-pr-input="${key}"]`);
    const nowUnlocked = btn.classList.contains('locked');
    btn.classList.toggle('unlocked', nowUnlocked);
    btn.classList.toggle('locked', !nowUnlocked);
    btn.textContent = nowUnlocked ? L('unlocked') : L('locked');
    input.disabled = !nowUnlocked;
    if (!nowUnlocked) input.value = '';
    else input.focus();
  });
  document.getElementById('prFreestyleList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fs-toggle]');
    if (!btn) return;
    const nowUnlocked = btn.classList.contains('locked');
    btn.classList.toggle('unlocked', nowUnlocked);
    btn.classList.toggle('locked', !nowUnlocked);
    btn.textContent = nowUnlocked ? L('unlocked') : L('locked');
    updateFreestyleCounterUI();
  });
  document.getElementById('prForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const skills = {};
    FULL_SKILL_PRS.forEach((s) => {
      const btn = document.querySelector(`[data-pr-toggle="${s.key}"]`);
      const inp = document.querySelector(`[data-pr-input="${s.key}"]`);
      const unlocked = btn && btn.classList.contains('unlocked');
      skills[s.key] = { unlocked, value: unlocked ? inp.value.trim() : '' };
    });
    const freestyle = {};
    if (state.doesFreestyleDraft) {
      FREESTYLE_SKILL_PRS.forEach((s) => {
        const btn = document.querySelector(`[data-fs-toggle="${s.key}"]`);
        if (btn && btn.classList.contains('unlocked')) freestyle[s.key] = true;
      });
    }
    const prs = {
      skills,
      does_freestyle: Boolean(state.doesFreestyleDraft),
      freestyle,
      bw_mu: document.getElementById('prBwMu').value === '' ? '' : Number(document.getElementById('prBwMu').value),
      bw_pull: document.getElementById('prBwPull').value === '' ? '' : Number(document.getElementById('prBwPull').value),
      bw_dip: document.getElementById('prBwDip').value === '' ? '' : Number(document.getElementById('prBwDip').value),
      w_mu: document.getElementById('prWMu').value === '' ? '' : Number(document.getElementById('prWMu').value),
      w_pull: document.getElementById('prWPull').value === '' ? '' : Number(document.getElementById('prWPull').value),
      w_dip: document.getElementById('prWDip').value === '' ? '' : Number(document.getElementById('prWDip').value),
    };
    await sb.from('profiles').update({ prs, prs_completed: true }).eq('id', state.user.id);
    state.profile.prs = prs;
    state.profile.prs_completed = true;
    closeModal('prModal');
    applyRoleAndProfileUI();
    showToast(`${L('pr_level_prefix')} ${computeAthleteRank(prs)} ✓`);
  });

  // Combos & Endurance Circuits Events
  const openComboForWorkout = () => {
    document.getElementById('sideDrawerBackdrop').classList.add('hidden');
    state.comboModalTarget = 'workout';
    state.comboTab = 'combo';
    renderComboModal();
    openModal('comboModal');
  };
  document.getElementById('btnOpenComboModal').addEventListener('click', openComboForWorkout);
  document.getElementById('btnOpenComboTop').addEventListener('click', openComboForWorkout);
  document.getElementById('btnAddPlanCombo').addEventListener('click', () => {
    state.comboModalTarget = 'plan';
    state.comboTab = 'combo';
    renderComboModal();
    openModal('comboModal');
  });
  document.querySelectorAll('#comboTabGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.comboTab = btn.dataset.ctab;
      renderComboModal();
    });
  });
  document.getElementById('comboKind').addEventListener('change', (e) => {
    document.getElementById('circuitExtraFields').classList.toggle('hidden', e.target.value !== 'circuit');
  });
  document.getElementById('btnAddComboStep').addEventListener('click', () => addComboStepRow('', 5, 'reps'));
  document.getElementById('comboStepsContainer').addEventListener('click', (e) => {
    const del = e.target.closest('.cs-del');
    if (del) del.closest('.combo-step-row').remove();
  });
  document.getElementById('comboStepsContainer').addEventListener('change', (e) => {
    const sel = e.target.closest('.cs-metric');
    if (!sel) return;
    const row = sel.closest('.combo-step-row');
    const valInp = row && row.querySelector('.cs-val');
    if (!valInp) return;
    const isMax = sel.value === 'max';
    valInp.disabled = isMax;
    valInp.required = !isMax;
    valInp.placeholder = isMax ? 'MAX' : '';
    if (isMax) valInp.value = '';
    else if (!valInp.value) valInp.value = '2';
  });
  document.getElementById('comboListPanel').addEventListener('click', async (e) => {
    const pinComboBtn = e.target.closest('[data-pin-combo]');
    if (pinComboBtn) {
      await togglePinExercise(pinComboBtn.dataset.pinCombo);
      return;
    }
    const delBtn = e.target.closest('[data-del-combo]');
    if (delBtn) {
      const id = Number(delBtn.dataset.delCombo);
      const item = state.combos.find((c) => Number(c.id) === id);
      const msg = currentLang() === 'en' ? `Delete "${item ? item.name : 'Combo'}"?` : `Eliminare "${item ? item.name : 'Combo'}"?`;
      if (!window.confirm(msg)) return;
      const { error } = await sb.from('combos_circuits').delete().eq('id', id);
      if (error) {
        showToast(currentLang() === 'en' ? 'Cannot delete combo' : 'Impossibile eliminare');
        return;
      }
      state.combos = state.combos.filter((c) => Number(c.id) !== id);
      state.pendingCombos = state.pendingCombos.filter((c) => Number(c.id) !== id);
      renderComboModal();
      showToast(currentLang() === 'en' ? 'Deleted ✓' : 'Eliminata ✓');
      return;
    }
    const stepDec = e.target.closest('[data-combo-dec]');
    const stepInc = e.target.closest('[data-combo-inc]');
    if (stepDec || stepInc) {
      const card = (stepDec || stepInc).closest('.combo-card');
      const inp = card && card.querySelector('.combo-rep-input');
      if (inp) {
        const cur = Math.max(1, Number(inp.value) || 1);
        inp.value = String(stepInc ? Math.min(99, cur + 1) : Math.max(1, cur - 1));
      }
      return;
    }
    const btn = e.target.closest('[data-use-combo]');
    if (!btn) return;
    const item = state.combos.find((c) => String(c.id) === btn.dataset.useCombo);
    if (!item) return;
    const card = btn.closest('.combo-card');
    const repsVal = Math.max(1, Math.min(99, Number(card && card.querySelector('.combo-rep-input')?.value) || (item.kind === 'circuit' ? Number(item.rounds) || 1 : 1)));
    if (state.comboModalTarget === 'plan') {
      await addComboToCurrentPlan(item, repsVal);
      closeModal('comboModal');
      return;
    }
    const prefix = item.kind === 'combo' ? '[COMBO]' : '[CIRCUITO]';
    const stepsTxt = (item.steps || []).map(formatComboStep).join(item.kind === 'combo' ? ' → ' : ' · ');
    selectExercise(`${prefix} ${item.name}`, {
      metricType: 'reps',
      load: item.kind === 'circuit' ? `${repsVal} giri · Rec ${item.rest_between_sec || 0}s` : 'Combo',
      notes: stepsTxt,
    });
    document.getElementById('repsInput').value = String(repsVal);
    closeModal('comboModal');
    const unitTxt = item.kind === 'circuit' ? (currentLang() === 'en' ? 'rds' : 'giri') : 'rep';
    showToast(`Caricato ${prefix} ${item.name} (${repsVal} ${unitTxt})`);
  });
  document.getElementById('comboCreateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const kind = document.getElementById('comboKind').value;
      const name = document.getElementById('comboName').value.trim();
      const steps = [...document.querySelectorAll('#comboStepsContainer .combo-step-row')]
        .map((r) => {
          const metric = r.querySelector('.cs-metric').value;
          return {
            exercise: r.querySelector('.cs-ex').value.trim(),
            value: metric === 'max' ? 'MAX' : Number(r.querySelector('.cs-val').value) || 1,
            metric,
          };
        })
        .filter((s) => s.exercise);
      if (!name || steps.length === 0) return;

      const coach = isCoach();
      const row = {
        kind,
        name,
        steps,
        rest_between_sec: kind === 'circuit' ? Number(document.getElementById('circuitRestSec').value) || 0 : 0,
        rounds: kind === 'circuit' ? Number(document.getElementById('circuitRounds').value) || 1 : 1,
        notes: document.getElementById('comboNotes').value.trim(),
        is_global: coach,
        status: coach ? 'approved' : 'pending',
        created_by: state.user.id,
      };
      const { data, error } = await sb.from('combos_circuits').insert(row).select().single();
      if (!error && data) {
        state.combos.unshift(data);
        document.getElementById('comboCreateForm').reset();
        document.getElementById('comboStepsContainer').innerHTML = '';
        closeModal('comboModal');
        if (state.comboModalTarget === 'plan') {
          await addComboToCurrentPlan(data);
        } else {
          const prefix = kind === 'combo' ? '[COMBO]' : '[CIRCUITO]';
          selectExercise(`${prefix} ${name}`, { metricType: 'reps', notes: steps.map(formatComboStep).join(' → ') });
          showToast(!coach ? 'Salvato (in attesa approvazione Coach) ✓' : 'Salvato e caricato in Allena ✓');
        }
      } else {
        checkSbError(error) || showToast('Errore salvataggio');
      }
    });
  });

  // Auto-PR Banner Events
  document.getElementById('btnAcceptNewPr').addEventListener('click', applyPendingPR);
  document.getElementById('btnDismissNewPr').addEventListener('click', () => {
    state.pendingPR = null;
    document.getElementById('newPrBanner').classList.add('hidden');
  });

  // Story 9:16 Studio Events
  document.getElementById('btnStoryFromLocked').addEventListener('click', () => openStoryModal(state.activeDate));
  document.getElementById('btnStoryFromWorkout').addEventListener('click', () => openStoryModal(state.activeDate));
  document.getElementById('btnStoryFromDayModal').addEventListener('click', () => {
    closeModal('dayDetailModal');
    openStoryModal(state.planDate);
  });
  document.getElementById('storyPhotoInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        state.storyPhotoImg = img;
        document.getElementById('storyDimRow').classList.remove('hidden');
        renderStoryCanvas(false);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('btnStoryClearPhoto').addEventListener('click', () => {
    state.storyPhotoImg = null;
    document.getElementById('storyPhotoInput').value = '';
    document.getElementById('storyDimRow').classList.add('hidden');
    renderStoryCanvas(false);
  });
  document.getElementById('storyDimSlider').addEventListener('input', (e) => {
    state.storyDim = Number(e.target.value);
    document.getElementById('storyDimVal').textContent = `${state.storyDim}%`;
    renderStoryCanvas(false);
  });
  ['stShowDate', 'stShowExercises', 'stShowSets', 'stShowStreak', 'stShowPr'].forEach((id) => {
    document.getElementById(id).addEventListener('change', () => renderStoryCanvas(false));
  });
  document.getElementById('btnStoryShare').addEventListener('click', () => exportStoryImage(false));
  document.getElementById('btnStoryPngAlpha').addEventListener('click', () => exportStoryImage(true));

  // Friends & Leaderboard Tab Events
  document.getElementById('btnOpenFriends').addEventListener('click', () => {
    document.getElementById('sideDrawerBackdrop').classList.add('hidden');
    switchTab('friends');
  });
  document.querySelectorAll('#friendsSubGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.friendsSubTab = btn.dataset.fsub;
      renderFriendsTab();
    });
  });
  document.getElementById('lbCatPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-lb-cat]');
    if (!p) return;
    state.lbCat = p.dataset.lbCat;
    renderLeaderboard();
  });
  document.getElementById('lbSkillSelect').addEventListener('change', (e) => {
    state.lbMetric = e.target.value;
    renderLeaderboard();
  });
  document.getElementById('friendSearchInput').addEventListener('input', () => {
    clearTimeout(friendSearchTimer);
    const q = document.getElementById('friendSearchInput').value.trim();
    if (q.length < 2) {
      friendSearchSeq++;
      renderFriendSearchResults([]);
      return;
    }
    const seq = ++friendSearchSeq;
    friendSearchTimer = setTimeout(async () => {
      const { data } = await sb.rpc('search_athletes', { p_query: q });
      if (seq !== friendSearchSeq) return;
      renderFriendSearchResults(data || []);
    }, 300);
  });
  document.getElementById('btnConfirmFriendInvite')?.addEventListener('click', async (e) => {
    await withBusy(e.currentTarget, async () => {
      const targetId = state.pendingConfirmFriendId;
      state.pendingConfirmFriendId = null;
      closeModal('friendInviteConfirmModal');
      if (!targetId || !state.user || !UUID_RE.test(targetId) || targetId === state.user.id) return;
      const { error } = await sb
        .from('friendships')
        .insert({ requester_id: state.user.id, addressee_id: targetId, status: 'pending' });
      if (checkSbError(error)) return;
      const { data } = await sb.from('friendships').select('*');
      state.friendships = data || [];
      applyRoleAndProfileUI();
      switchTab('friends');
      showToast(L('sp_friend_auto_sent'));
    });
  });
  document.getElementById('tab-friends').addEventListener('click', async (e) => {
    const addBtn = e.target.closest('[data-fr-add]');
    if (addBtn) {
      await withBusy(addBtn, async () => {
        const { error } = await sb.from('friendships').insert({ requester_id: state.user.id, addressee_id: addBtn.dataset.frAdd, status: 'pending' });
        if (checkSbError(error)) return;
        const { data } = await sb.from('friendships').select('*');
        state.friendships = data || [];
        showToast('Richiesta di amicizia inviata ✓');
        await renderFriendsTab();
      });
      return;
    }
    const accBtn = e.target.closest('[data-fr-accept]');
    if (accBtn) {
      await withBusy(accBtn, async () => {
        const { error } = await sb.from('friendships').update({ status: 'accepted' }).eq('id', accBtn.dataset.frAccept);
        if (checkSbError(error)) return;
        const { data } = await sb.from('friendships').select('*');
        state.friendships = data || [];
        applyRoleAndProfileUI();
        showToast('Amicizia accettata ✓');
        await renderFriendsTab();
      });
      return;
    }
    const decBtn = e.target.closest('[data-fr-decline]');
    if (decBtn) {
      await withBusy(decBtn, async () => {
        const { error } = await sb.from('friendships').delete().eq('id', decBtn.dataset.frDecline);
        if (checkSbError(error)) return;
        const { data } = await sb.from('friendships').select('*');
        state.friendships = data || [];
        applyRoleAndProfileUI();
        await renderFriendsTab();
      });
      return;
    }
    const chatBtn = e.target.closest('[data-chat-friend]');
    if (chatBtn) {
      await openFriendChat(chatBtn.dataset.chatFriend, chatBtn.dataset.chatName, chatBtn.dataset.chatRank);
      return;
    }
    const viewBtn = e.target.closest('[data-view-friend]');
    if (viewBtn) {
      await openFriendPublicProfile(viewBtn.dataset.viewFriend);
    }
  });

  // 1-to-1 Chat Modal Events (v17)
  document.getElementById('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const inp = document.getElementById('chatInput');
      const txt = inp.value.trim();
      if (!txt) return;
      inp.value = '';
      await sendChatMessage('text', txt, null);
    });
  });
  document.getElementById('btnToggleChatShare').addEventListener('click', () => {
    const panel = document.getElementById('chatSharePanel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) renderChatShareList();
  });
  document.getElementById('btnCloseChatShare').addEventListener('click', () => {
    document.getElementById('chatSharePanel').classList.add('hidden');
  });
  document.querySelectorAll('#chatShareTabGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chatShareTab = btn.dataset.cshare;
      renderChatShareList();
    });
  });
  document.getElementById('chatShareList').addEventListener('click', async (e) => {
    const cBtn = e.target.closest('[data-send-combo]');
    if (cBtn) {
      await withBusy(cBtn, async () => {
        const c = state.combos.find((x) => String(x.id) === cBtn.dataset.sendCombo);
        if (!c) return;
        await sendChatMessage('combo', c.name, {
          kind: c.kind,
          name: c.name,
          steps: c.steps || [],
          rounds: c.rounds || 1,
          rest_between_sec: c.rest_between_sec || 0,
          notes: c.notes || '',
        });
      });
      return;
    }
    const wBtn = e.target.closest('[data-send-workout]');
    if (wBtn) {
      await withBusy(wBtn, async () => {
        const w = getShareableWorkouts().find((x) => x.id === wBtn.dataset.sendWorkout);
        if (!w) return;
        await sendChatMessage('workout', w.title, {
          date: w.date,
          sessionType: w.sessionType,
          title: w.title,
          items: w.items,
        });
      });
    }
  });
  document.getElementById('chatMessagesList').addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-chat-del-id]');
    if (delBtn) {
      await withBusy(delBtn, async () => {
        const msgId = Number(delBtn.dataset.chatDelId);
        const { error } = await sb.from('friend_messages').delete().eq('id', msgId);
        if (checkSbError(error)) return;
        state.chatMessages = state.chatMessages.filter((m) => Number(m.id) !== msgId);
        renderChatMessages(false);
      });
      return;
    }
    const actBtn = e.target.closest('[data-chat-act]');
    if (!actBtn) return;
    await withBusy(actBtn, () => handleChatSharedAction(actBtn.dataset.chatAct, Number(actBtn.dataset.msgIdx)));
  });
  document.getElementById('copyWorkoutDateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const dt = document.getElementById('copyWorkoutDateInput').value;
      if (dt) await executeCopySharedWorkout(dt);
    });
  });

  document.getElementById('btnSaveInviteCode').addEventListener('click', async () => {
    const code = document.getElementById('coachInviteCodeInput').value.trim().toUpperCase();
    if (!code) return;
    await sb.from('app_config').upsert({ key: 'invite_code', value: code, updated_at: new Date().toISOString() });
    state.inviteCode = code;
    showToast(`Codice invito aggiornato: ${code} ✓`);
  });

  // Coach Feedback buttons
  document.getElementById('btnSaveCoachFeedback').addEventListener('click', () => {
    saveCoachFeedback(state.activeDate, document.getElementById('coachFeedbackInput').value);
  });
  document.getElementById('btnSaveDayCoachFeedback').addEventListener('click', () => {
    saveCoachFeedback(state.planDate, document.getElementById('dayCoachFeedbackInput').value);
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

  document.getElementById('headerStreakPill').addEventListener('click', () => switchTab('plan'));
  document.getElementById('btnToggleTodayPlan').addEventListener('click', () => {
    state.todayPlanOpen = !state.todayPlanOpen;
    renderTodayPlanRunner();
  });
  document.getElementById('btnEditTodayPlan').addEventListener('click', () => {
    switchTab('plan');
    openDayDetailModal(state.activeDate);
  });
  document.getElementById('todayPlanList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-run-plan-id]');
    if (!btn) return;
    const it = state.plans.find((p) => p.id === btn.dataset.runPlanId);
    if (it) {
      state.todayPlanOpen = false;
      selectExercise(it.exercise, { metricType: it.metricType, targetValue: it.targetValue, load: it.load, restSec: it.restSec, notes: it.notes });
      if (it.metricType === 'max') {
        showToast(currentLang() === 'en' ? 'MAX loaded — perform set & log actual sec or reps!' : 'MAX caricato — svolgi la serie e segna sec o reps effettive!');
      }
    }
  });

  document.getElementById('presetStrip').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-preset]');
    if (chip) selectExercise(chip.dataset.preset);
  });
  document.getElementById('presetStrip').addEventListener('scroll', () => {
    const strip = document.getElementById('presetStrip');
    const dots = document.querySelectorAll('#presetDots .preset-dot');
    if (!strip || dots.length === 0 || !strip.clientWidth) return;
    const pageIdx = Math.round(strip.scrollLeft / strip.clientWidth);
    dots.forEach((d, idx) => d.classList.toggle('active', idx === pageIdx));
  });
  document.getElementById('presetDots')?.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-preset-page]');
    const strip = document.getElementById('presetStrip');
    if (!dot || !strip) return;
    const idx = Number(dot.dataset.presetPage) || 0;
    strip.scrollTo({ left: idx * strip.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });

  document.querySelectorAll('#metricTypeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMetricType(btn.dataset.metric));
  });

  // Stopwatch + Manual Edit + Fullscreen
  const isoInput = document.getElementById('isoManualInput');
  isoInput.addEventListener('input', () => {
    if (state.isoRunning) stopStopwatch();
    const val = parseFloat(String(isoInput.value || '0').replace(',', '.'));
    state.isoElapsedMs = !Number.isNaN(val) && val >= 0 ? Math.round(val * 1000) : 0;
  });
  isoInput.addEventListener('focus', () => isoInput.select());

  document.getElementById('btnIsoStartStop').addEventListener('click', toggleStopwatch);
  document.getElementById('btnIsoSave').addEventListener('click', saveCurrentSet);
  document.getElementById('btnConfirmSaveSet').addEventListener('click', commitCurrentSet);
  document.getElementById('btnIsoReset').addEventListener('click', resetStopwatch);
  document.querySelectorAll('[data-iso-nudge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isoRunning) stopStopwatch();
      state.isoElapsedMs = Math.max(0, state.isoElapsedMs + parseFloat(btn.dataset.isoNudge) * 1000);
      isoInput.value = (state.isoElapsedMs / 1000).toFixed(1);
      syncFullscreenIsoUI();
    });
  });

  const chkPrep = document.getElementById('chkPrep3s');
  const isoPrepInp = document.getElementById('isoPrepInput');
  syncPrepConfigUI();
  chkPrep.addEventListener('change', () => {
    setPrepSeconds(chkPrep.checked ? (getPrepSeconds() || 3) : 0);
  });
  document.getElementById('btnIsoPrepMinus')?.addEventListener('click', () => setPrepSeconds(getPrepSeconds() - 1));
  document.getElementById('btnIsoPrepPlus')?.addEventListener('click', () => setPrepSeconds(getPrepSeconds() + 1));
  isoPrepInp?.addEventListener('input', () => {
    const n = Number(isoPrepInp.value);
    if (!Number.isNaN(n) && n >= 0) setPrepSeconds(n);
  });
  isoPrepInp?.addEventListener('blur', syncPrepConfigUI);

  // Fullscreen Custom Prep Time Controls (v18)
  document.getElementById('fsPrepPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-fs-prep]');
    if (!p) return;
    setPrepSeconds(Number(p.dataset.fsPrep));
  });
  document.getElementById('btnFsPrepMinus').addEventListener('click', () => {
    setPrepSeconds(getPrepSeconds() - 1);
  });
  document.getElementById('btnFsPrepPlus').addEventListener('click', () => {
    setPrepSeconds(getPrepSeconds() + 1);
  });

  document.getElementById('btnTogglePrepTray')?.addEventListener('click', () => {
    const tray = document.getElementById('prepTray');
    const cue = document.getElementById('cueTray');
    const btn = document.getElementById('btnTogglePrepTray');
    const cueBtn = document.getElementById('btnToggleCueTray');
    if (cue) cue.classList.add('hidden');
    if (cueBtn) { cueBtn.classList.remove('active'); cueBtn.setAttribute('aria-expanded', 'false'); }
    if (tray) {
      const open = tray.classList.toggle('hidden') === false;
      btn?.classList.toggle('active', open);
      btn?.setAttribute('aria-expanded', String(open));
    }
  });
  document.getElementById('btnToggleCueTray')?.addEventListener('click', () => {
    const tray = document.getElementById('cueTray');
    const prep = document.getElementById('prepTray');
    const btn = document.getElementById('btnToggleCueTray');
    const prepBtn = document.getElementById('btnTogglePrepTray');
    if (prep) prep.classList.add('hidden');
    if (prepBtn) { prepBtn.classList.remove('active'); prepBtn.setAttribute('aria-expanded', 'false'); }
    if (tray) {
      const open = tray.classList.toggle('hidden') === false;
      btn?.classList.toggle('active', open);
      btn?.setAttribute('aria-expanded', String(open));
    }
  });
  document.getElementById('btnToggleHistory')?.addEventListener('click', () => {
    const det = document.getElementById('recentHistoryDetails');
    const btn = document.getElementById('btnToggleHistory');
    if (det) {
      det.open = !det.open;
      btn?.classList.toggle('active', det.open);
    }
  });

  // Target Cue / Auto-Stop Controls (v34)
  syncIsoCueUI();
  ['isoCueBar', 'fsCueConfig'].forEach((cid) => {
    const el = document.getElementById(cid);
    if (!el) return;
    el.addEventListener('click', (e) => {
      const mBtn = e.target.closest('[data-cue-mode]');
      if (mBtn) { setIsoCueMode(mBtn.dataset.cueMode); return; }
      const dBtn = e.target.closest('[data-cue-delta]');
      if (dBtn) { setIsoCueSec(state.isoCueSec + Number(dBtn.dataset.cueDelta)); }
    });
  });
  ['isoCueSecInput', 'fsCueSecInput'].forEach((id) => {
    const inp = document.getElementById(id);
    if (!inp) return;
    inp.addEventListener('input', () => {
      const n = Number(inp.value);
      if (n >= 1) {
        state.isoCueSec = Math.min(300, Math.round(n));
        state.isoCueLastMark = 0;
        const otherId = id === 'isoCueSecInput' ? 'fsCueSecInput' : 'isoCueSecInput';
        const other = document.getElementById(otherId);
        if (other) other.value = String(state.isoCueSec);
      }
    });
    inp.addEventListener('blur', syncIsoCueUI);
  });

  // Reps
  const repsInput = document.getElementById('repsInput');
  document.getElementById('btnRepMinus').addEventListener('click', () => (repsInput.value = String(Math.max(0, (Number(repsInput.value) || 0) - 1))));
  document.getElementById('btnRepPlus').addEventListener('click', () => (repsInput.value = String((Number(repsInput.value) || 0) + 1)));
  document.getElementById('quickRepsPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-rep]');
    if (p) repsInput.value = p.dataset.rep;
  });
  document.getElementById('btnRepsSave').addEventListener('click', saveCurrentSet);

  document.getElementById('loadChips').addEventListener('click', (e) => {
    const p = e.target.closest('[data-load]');
    if (p) document.getElementById('loadInput').value = p.dataset.load;
  });

  // Sliders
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
    saveJSON(PREFS_KEY, state.prefs);
  });
  document.querySelectorAll('.mini-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slider = document.getElementById(btn.dataset.slider);
      slider.value = String(Math.min(Number(slider.max), Math.max(Number(slider.min), Number(slider.value) + Number(btn.dataset.delta))));
      slider.dispatchEvent(new Event('input'));
    });
  });

  // Rest & Fullscreen
  document.getElementById('btnManualRest').addEventListener('click', () => startRestTimer(Number(document.getElementById('restPresetSelect').value) || 180));
  document.getElementById('btnRestToggle').addEventListener('click', toggleRestPause);
  document.getElementById('btnRestStop').addEventListener('click', () => stopRestTimer(true));
  document.querySelector('[data-rest-add="30"]').addEventListener('click', () => {
    state.restTotalSec += 30;
    state.restRemainingSec += 30;
    state.restEndTs += 30000;
    updateRestUI();
  });

  // Combo Flow Runner (v37)
  document.getElementById('btnOpenComboFlow').addEventListener('click', openComboFlow);
  document.getElementById('btnCloseComboFlow').addEventListener('click', closeComboFlow);
  document.getElementById('btnCfStartStop').addEventListener('click', toggleComboFlow);
  document.getElementById('btnCfReset').addEventListener('click', resetComboFlow);
  document.getElementById('btnCfSaveSet').addEventListener('click', saveFromComboFlow);
  document.getElementById('cfTapStage').addEventListener('click', () => {
    if (!cf.running || cf.prepping) return;
    const step = cf.item && cf.item.steps[cf.stepIdx];
    if (!step) return;
    if (cf.mode === 'tap' || step.metric === 'max' || step.metric !== 'sec') {
      playBeep(880, 0.09, 1);
      advanceComboFlowStep();
    }
  });
  document.getElementById('cfModeGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cf-mode]');
    if (!b) return;
    cf.mode = b.dataset.cfMode === 'auto' ? 'auto' : 'tap';
    renderComboFlowUI();
  });
  document.getElementById('btnCfSecMinus').addEventListener('click', () => { cf.secPerRep = Math.max(1, cf.secPerRep - 1); renderComboFlowUI(); });
  document.getElementById('btnCfSecPlus').addEventListener('click', () => { cf.secPerRep = Math.min(10, cf.secPerRep + 1); renderComboFlowUI(); });
  document.getElementById('btnCfRoundMinus').addEventListener('click', () => { cf.rounds = Math.max(1, cf.rounds - 1); renderComboFlowUI(); });
  document.getElementById('btnCfRoundPlus').addEventListener('click', () => { cf.rounds = Math.min(20, cf.rounds + 1); renderComboFlowUI(); });
  document.getElementById('btnCfPrepMinus').addEventListener('click', () => { setPrepSeconds(getPrepSeconds() - 1); });
  document.getElementById('btnCfPrepPlus').addEventListener('click', () => { setPrepSeconds(getPrepSeconds() + 1); });
  document.getElementById('chkCfVoice').addEventListener('change', (e) => {
    cf.voice = e.target.checked;
    if (!cf.voice && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  });

  document.getElementById('btnIsoFullscreen').addEventListener('click', () => openFullscreenTimer('iso'));
  document.getElementById('btnRestFullscreen').addEventListener('click', () => openFullscreenTimer('rest'));
  document.getElementById('btnCloseFullscreen').addEventListener('click', closeFullscreenTimer);
  document.getElementById('btnFsIsoStartStop').addEventListener('click', toggleStopwatch);
  document.getElementById('btnFsIsoReset').addEventListener('click', resetStopwatch);
  document.getElementById('btnFsIsoSave').addEventListener('click', saveCurrentSet);
  document.getElementById('btnFsRestToggle').addEventListener('click', toggleRestPause);
  document.getElementById('btnFsRestStop').addEventListener('click', () => stopRestTimer(true));
  document.getElementById('btnFsRestAdd30').addEventListener('click', () => {
    state.restTotalSec += 30;
    state.restRemainingSec += 30;
    state.restEndTs += 30000;
    updateRestUI();
  });

  // Edit, Delete, Finish & Unlock Workout (v24)
  document.getElementById('todayLogList').addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-del-set]');
    if (delBtn) { deleteSet(delBtn.dataset.delSet); return; }
    const editRow = e.target.closest('[data-edit-set]');
    if (editRow) openEditSetModal(editRow.dataset.editSet);
  });
  document.getElementById('editSetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isViewingOther() || isWorkoutLocked(state.activeDate)) return;
    await withBusy(e.currentTarget, async () => {
      const id = document.getElementById('editSetId').value;
      const val = parseFloat(String(document.getElementById('editSetValue').value || '').replace(',', '.'));
      const load = document.getElementById('editSetLoad').value.trim();
      const notes = document.getElementById('editSetNotes').value.trim();
      if (!Number.isFinite(val) || val <= 0 || val > 100000) return;
      const s = state.workouts.find((w) => w.id === id);
      if (!s) return;
      const patch = { value: val, load, notes };
      const applyLocalUpdate = () => {
        s.value = val;
        s.load = load;
        s.notes = notes;
        closeModal('editSetModal');
        renderTodayLog();
        renderRecentHistory();
      };
      if (!navigator.onLine) {
        await enqueueOfflineWorkoutOp({ op: 'update', id, payload: patch });
        applyLocalUpdate();
        showToast(L('pwa_saved_offline'));
        return;
      }
      try {
        const { error } = await sb.from('workouts').update(patch).eq('id', id);
        if (error) {
          if (isNetworkError(error)) {
            await enqueueOfflineWorkoutOp({ op: 'update', id, payload: patch });
            applyLocalUpdate();
            showToast(L('pwa_saved_offline'));
            return;
          }
          if (checkSbError(error)) return;
        }
        applyLocalUpdate();
        showToast(L('set_updated'));
      } catch (err) {
        if (isNetworkError(err)) {
          await enqueueOfflineWorkoutOp({ op: 'update', id, payload: patch });
          applyLocalUpdate();
          showToast(L('pwa_saved_offline'));
        } else {
          checkSbError(err);
        }
      }
    });
  });
  document.getElementById('btnFinishWorkout').addEventListener('click', openConfirmFinishModal);
  document.getElementById('btnConfirmFinishFinal').addEventListener('click', confirmAndLockWorkout);
  document.getElementById('btnUnlockSession').addEventListener('click', unlockSession);
  document.getElementById('recentHistoryList')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-open-history-date]');
    if (card) openDayDetailModal(card.dataset.openHistoryDate);
  });
  document.getElementById('btnQuickCompletePlan')?.addEventListener('click', quickCompleteTodayPlan);

  // New User Tutorial (v42)
  document.getElementById('btnOpenTutorial')?.addEventListener('click', () => {
    document.getElementById('sideDrawerBackdrop').classList.add('hidden');
    openTutorialModal(0);
  });
  document.getElementById('btnSkipTutorial')?.addEventListener('click', closeTutorialModal);
  document.getElementById('btnTutPrev')?.addEventListener('click', () => {
    if (tutIndex > 0) { tutIndex--; renderTutorialSlide(); }
  });
  document.getElementById('btnTutNext')?.addEventListener('click', () => {
    const slides = getTutorialSlides();
    if (tutIndex < slides.length - 1) { tutIndex++; renderTutorialSlide(); }
    else closeTutorialModal();
  });

  // Calendar & Planner
  document.getElementById('btnStartBreak')?.addEventListener('click', (e) =>
    withBusy('startBreak', e.currentTarget, () => startStreakBreak()),
  );
  document.getElementById('btnDismissCoachHint')?.addEventListener('click', () => {
    const banner = document.getElementById('smartCoachHintBanner');
    if (banner) {
      try { if (banner.dataset.hintId) sessionStorage.setItem('busasw_hint_dismissed', banner.dataset.hintId); } catch {}
      banner.classList.add('hidden');
    }
  });
  document.getElementById('btnCalPrev').addEventListener('click', () => {
    state.calMonth--;
    if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
    renderCalendar();
  });
  document.getElementById('btnCalNext').addEventListener('click', () => {
    state.calMonth++;
    if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
    renderCalendar();
  });
  document.getElementById('calGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-cal-date]');
    if (!cell) return;
    if (state.copySourceDate) pasteCopiedSessionTo(cell.dataset.calDate);
    else openDayDetailModal(cell.dataset.calDate);
  });
  document.getElementById('btnExitCopyMode').addEventListener('click', () => {
    state.copySourceDate = null;
    renderCalendar();
  });
  document.getElementById('btnToggleRestDay').addEventListener('click', () => setRestDay(state.planDate, true));
  document.getElementById('btnRemoveRestDay').addEventListener('click', () => setRestDay(state.planDate, false));
  document.getElementById('btnAddPlanEx').addEventListener('click', () => openPlanItemEditor(null));
  document.getElementById('btnDuplicatePlan').addEventListener('click', () => {
    if (getPlanForDate(state.planDate).length === 0 && !isRestDay(state.planDate)) {
      showToast('Nessun esercizio da duplicare');
      return;
    }
    state.copySourceDate = state.planDate;
    closeModal('dayDetailModal');
    renderCalendar();
    showToast('Modalità copia attiva: tocca i giorni sul calendario!');
  });
  document.getElementById('btnStartPlannedWorkout').addEventListener('click', () => {
    state.activeDate = state.planDate;
    document.getElementById('workoutDate').value = state.activeDate;
    const items = getPlanForDate(state.activeDate);
    if (items.length > 0) {
      state.sessionType = items[0].sessionType || 'SA';
      selectExercise(items[0].exercise, { metricType: items[0].metricType, targetValue: items[0].targetValue, load: items[0].load, restSec: items[0].restSec, notes: items[0].notes });
    }
    closeModal('dayDetailModal');
    switchTab('workouts');
    renderTodayLog();
  });

  document.getElementById('planDayList').addEventListener('click', (e) => {
    const moveBtn = e.target.closest('[data-plan-move]');
    if (moveBtn) { movePlanItem(moveBtn.dataset.planId, Number(moveBtn.dataset.planMove)); return; }
    const editBtn = e.target.closest('[data-plan-edit]');
    if (editBtn) { openPlanItemEditor(editBtn.dataset.planEdit); return; }
    const delBtn = e.target.closest('[data-plan-del]');
    if (delBtn) deletePlanItem(delBtn.dataset.planDel);
  });
  document.getElementById('planSessionName').addEventListener('change', saveDaySessionMeta);
  document.getElementById('planSessionName').addEventListener('blur', saveDaySessionMeta);
  document.getElementById('planSessionType').addEventListener('change', saveDaySessionMeta);
  document.getElementById('upcomingPlansList').addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-plan-date]');
    if (openBtn) {
      openDayDetailModal(openBtn.dataset.openPlanDate);
      return;
    }
    const tog = e.target.closest('[data-toggle-plan-card]');
    if (tog) {
      const body = document.querySelector(`[data-plan-card-body="${CSS.escape(tog.dataset.togglePlanCard || '')}"]`);
      if (body) body.classList.toggle('hidden');
    }
  });

  document.getElementById('planPresetChips').addEventListener('click', (e) => {
    const p = e.target.closest('[data-plan-preset]');
    if (!p) return;
    document.getElementById('planExName').value = p.dataset.planPreset;
    document.getElementById('planExSuggestions').classList.add('hidden');
    const meta = inferExerciseMeta(p.dataset.planPreset);
    document.getElementById('planMetricType').value = meta.metric;
    document.getElementById('planRest').value = String(meta.rest);
  });
  document.getElementById('planExName').addEventListener('input', renderPlanExSuggestions);
  document.getElementById('planExName').addEventListener('focus', renderPlanExSuggestions);
  document.getElementById('planExName').addEventListener('keydown', (e) => {
    const box = document.getElementById('planExSuggestions');
    if (!box || box.classList.contains('hidden')) return;
    const items = [...box.querySelectorAll('button')];
    if (items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[items.length - 1].focus();
    }
  });
  document.getElementById('planExSuggestions').addEventListener('keydown', (e) => {
    const box = document.getElementById('planExSuggestions');
    const items = [...box.querySelectorAll('button')];
    const idx = items.indexOf(document.activeElement);
    if (idx === -1) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length].focus();
    }
  });
  document.getElementById('planExSuggestions').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-ac-pick]');
    if (pick) {
      document.getElementById('planExName').value = pick.dataset.acPick;
      document.getElementById('planExSuggestions').classList.add('hidden');
      const meta = inferExerciseMeta(pick.dataset.acPick);
      document.getElementById('planMetricType').value = meta.metric;
      document.getElementById('planRest').value = String(meta.rest);
      return;
    }
    const cr = e.target.closest('[data-ac-create]');
    if (cr) openNewExerciseModal(cr.dataset.acCreate, 'plan');
  });

  document.getElementById('planMetricType').addEventListener('change', syncPlanTargetField);
  document.getElementById('planItemForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const existingId = document.getElementById('planItemId').value;
      const existing = existingId ? state.plans.find((p) => p.id === existingId) : null;
      const targetUserId = state.viewingUserId || state.user.id;
      const metricType = document.getElementById('planMetricType').value || 'sec';
      const entry = {
        id: existing ? existing.id : `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: targetUserId,
        date: state.planDate,
        sessionName: document.getElementById('planSessionName').value.trim(),
        sessionType: document.getElementById('planSessionType').value || 'SA',
        order: existing ? existing.order : getPlanForDate(state.planDate).length + 1,
        exercise: document.getElementById('planExName').value.trim(),
        targetSets: Number(document.getElementById('planTargetSets').value) || 4,
        metricType,
        targetValue: metricType === 'max' ? 'MAX' : document.getElementById('planTargetVal').value.trim(),
        load: document.getElementById('planLoad').value.trim(),
        restSec: Number(document.getElementById('planRest').value) || 180,
        notes: document.getElementById('planNotes').value.trim(),
        completed: existing ? existing.completed : false,
        assignedByCoach: existing ? existing.assignedByCoach : isViewingOther(),
      };
      const { error } = await upsertPlanDB(entry);
      if (checkSbError(error)) return;
      if (existing) state.plans[state.plans.findIndex((p) => p.id === existing.id)] = entry;
      else state.plans.push(entry);
      closeModal('planItemModal');
      renderPlannerTab();
      renderDayDetailModal();
      renderTodayPlanRunner();
      showToast('Esercizio salvato nel piano ✓');
    });
  });

  // New Custom Exercise (with Coach moderation!)
  document.getElementById('newExerciseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const name = document.getElementById('newExName').value.trim();
      if (!name) return;
      const coach = isCoach();
      const row = {
        name,
        category: document.getElementById('newExCategory').value,
        type: document.getElementById('newExType').value,
        level: document.getElementById('newExLevel').value,
        is_global: coach,
        status: coach ? 'approved' : 'pending',
        created_by: state.user.id,
      };
      const { data, error } = await sb.from('exercises').insert(row).select().single();
      if (checkSbError(error)) return;
      if (data) {
        state.exercises.unshift({ id: data.id, name: data.name, category: data.category, type: data.type, level: data.level, isGlobal: data.is_global, status: data.status });
        document.getElementById('dbCount').textContent = String(state.exercises.length);
      }
      closeModal('newExerciseModal');
      if (state.newExerciseTarget === 'plan') {
        document.getElementById('planExName').value = name;
        document.getElementById('planExSuggestions').classList.add('hidden');
        document.getElementById('planMetricType').value = row.type === 'SA' ? 'sec' : 'reps';
      } else {
        selectExercise(name);
        closeModal('exerciseModal');
      }
      showToast(coach ? `"${name}" aggiunto al DB globale ✓` : `"${name}" salvato (in attesa di approvazione Coach) ✓`);
    });
  });

  // Exercise Search Modal + Pin ★
  document.getElementById('btnOpenExerciseModal').addEventListener('click', () => {
    state.exerciseModalTarget = 'workout';
    document.getElementById('exerciseSearchInput').value = '';
    renderExerciseSearchResults();
    openModal('exerciseModal');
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
    const pinBtn = e.target.closest('[data-pin-ex]');
    if (pinBtn) { togglePinExercise(pinBtn.dataset.pinEx); return; }
    const cr = e.target.closest('[data-db-create]');
    if (cr) { openNewExerciseModal(cr.dataset.dbCreate, state.exerciseModalTarget); return; }
    const btn = e.target.closest('[data-pick-ex]');
    if (!btn) return;
    selectExercise(btn.dataset.pickEx);
    closeModal('exerciseModal');
  });

  // Social Tab (Coach only)
  document.getElementById('socialFilterPills').addEventListener('click', (e) => {
    const p = e.target.closest('[data-filter]');
    if (!p) return;
    state.socialFilter = p.dataset.filter;
    document.querySelectorAll('#socialFilterPills .pill').forEach((x) => x.classList.toggle('active', x === p));
    renderSocialTab();
  });
  document.getElementById('btnNewSocial').addEventListener('click', () => openSocialEditor(null));
  document.getElementById('socialList').addEventListener('click', (e) => {
    const card = e.target.closest('[data-social-id]');
    if (card) openSocialEditor(card.dataset.socialId);
  });
  document.getElementById('socialForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const id = document.getElementById('socId').value || `soc_${Date.now()}`;
      const row = {
        id,
        week: 'Sett. corrente',
        format: document.getElementById('socFormat').value,
        pillar: document.getElementById('socPillar').value,
        title: document.getElementById('socTitle').value.trim(),
        status: document.getElementById('socStatus').value,
        views_ig: document.getElementById('socViewsIG').value === '' ? null : Number(document.getElementById('socViewsIG').value),
        views_tt: document.getElementById('socViewsTT').value === '' ? null : Number(document.getElementById('socViewsTT').value),
        views_yt: document.getElementById('socViewsYT').value === '' ? null : Number(document.getElementById('socViewsYT').value),
        notes: document.getElementById('socNotes').value.trim(),
        publish_date: document.getElementById('socDate').value,
        watch_time: document.getElementById('socWatchTime').value.trim(),
        likes_saves: document.getElementById('socLikesSaves').value.trim(),
      };
      const { error } = await sb.from('social_posts').upsert(row, { onConflict: 'id' });
      if (checkSbError(error)) return;
      const mapped = mapSocialFromDB(row);
      const idx = state.social.findIndex((s) => s.id === id);
      if (idx !== -1) state.social[idx] = mapped;
      else state.social.unshift(mapped);
      closeModal('socialModal');
      renderSocialTab();
      showToast('Reel salvato ✓');
    });
  });

  document.getElementById('btnOpenFollowerModal').addEventListener('click', () => {
    const latest = state.checkins[state.checkins.length - 1] || {};
    document.getElementById('chkDate').value = todayISO();
    document.getElementById('chkWeight').value = latest.weight || 85;
    document.getElementById('chkIG').value = latest.followersIG || '';
    document.getElementById('chkTT').value = latest.followersTT || '';
    document.getElementById('chkYT').value = latest.subsYT || '';
    document.getElementById('chkWeek').value = `Sett. ${state.checkins.length}`;
    document.getElementById('chkNotes').value = '';
    openModal('followerModal');
  });
  document.getElementById('followerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.currentTarget, async () => {
      const row = {
        id: `chk_${Date.now()}`,
        week: document.getElementById('chkWeek').value.trim() || 'Snapshot',
        date: document.getElementById('chkDate').value || todayISO(),
        weight: document.getElementById('chkWeight').value === '' ? null : Number(document.getElementById('chkWeight').value),
        followers_ig: document.getElementById('chkIG').value === '' ? null : Number(document.getElementById('chkIG').value),
        followers_tt: document.getElementById('chkTT').value === '' ? null : Number(document.getElementById('chkTT').value),
        subs_yt: document.getElementById('chkYT').value === '' ? null : Number(document.getElementById('chkYT').value),
        notes: document.getElementById('chkNotes').value.trim(),
      };
      const { error } = await sb.from('checkins').upsert(row, { onConflict: 'id' });
      if (checkSbError(error)) return;
      state.checkins.push(mapCheckInFromDB(row));
      closeModal('followerModal');
      renderSocialTab();
      renderDashboard();
      showToast('Snapshot salvato ✓');
    });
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
  document.getElementById('btnSync').addEventListener('click', () => loadUserData(false));
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang, true));
  });
  document.getElementById('btnChatUnfriend')?.addEventListener('click', async (e) => {
    if (!state.chatFriend || !state.user) return;
    if (!window.confirm(L('chat_unfriend_confirm'))) return;
    await withBusy(e.currentTarget, async () => {
      const friendId = state.chatFriend.id;
      const myId = state.user.id;
      const rel = state.friendships.find(
        (f) => (f.requester_id === myId && f.addressee_id === friendId) || (f.addressee_id === myId && f.requester_id === friendId)
      );
      if (rel) {
        const { error } = await sb.from('friendships').delete().eq('id', rel.id);
        if (checkSbError(error)) return;
      }
      const { data } = await sb.from('friendships').select('*');
      state.friendships = data || [];
      closeModal('chatModal');
      applyRoleAndProfileUI();
      if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
      showToast(L('chat_unfriended_toast'));
    });
  });

  document.getElementById('btnChatBlock')?.addEventListener('click', async (e) => {
    if (!state.chatFriend || !state.user) return;
    if (!window.confirm(L('chat_block_confirm'))) return;
    await withBusy(e.currentTarget, async () => {
      const friendId = state.chatFriend.id;
      const myId = state.user.id;
      const rel = state.friendships.find(
        (f) => (f.requester_id === myId && f.addressee_id === friendId) || (f.addressee_id === myId && f.requester_id === friendId)
      );
      if (rel) {
        const { error } = await sb.from('friendships').delete().eq('id', rel.id);
        if (checkSbError(error)) return;
      }
      const list = Array.isArray(state.prefs.blockedUsers) ? state.prefs.blockedUsers : [];
      if (!list.includes(friendId)) list.push(friendId);
      state.prefs.blockedUsers = list;
      saveJSON(PREFS_KEY, state.prefs);
      const { data } = await sb.from('friendships').select('*');
      state.friendships = data || [];
      closeModal('chatModal');
      applyRoleAndProfileUI();
      if (document.getElementById('tab-friends').classList.contains('active')) renderFriendsTab();
      showToast(L('chat_blocked_toast'));
    });
  });

  document.getElementById('btnSettings').addEventListener('click', () => {
    closeDrawer();
    const p = state.profile || {};
    const labels = Array.isArray(p.pain_labels) && p.pain_labels.length >= 2 ? p.pain_labels : ['Fastidio / Dolore', 'Spalla / Gomito'];
    document.getElementById('settingsAccountInfo').textContent = `${p.email || ''} (${p.role === 'coach' ? 'Coach' : L('role_athlete')})`;
    document.getElementById('setDisplayName').value = p.display_name || '';
    document.getElementById('setPain1').value = labels[0];
    document.getElementById('setPain2').value = labels[1];
    document.querySelectorAll('[data-lang]').forEach((b) => {
      const active = b.dataset.lang === currentLang();
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const vol = getTimerVolume();
    const volInp = document.getElementById('setTimerVolume');
    const volLbl = document.getElementById('setTimerVolVal');
    if (volInp) volInp.value = String(vol);
    if (volLbl) volLbl.textContent = `${vol}%`;
    document.querySelectorAll('#audioModeGroup [data-audio-mode]').forEach((b) => {
      const active = b.dataset.audioMode === getAudioSessionMode();
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('setReminderTime').value = state.prefs.reminderTime || '17:00';
    applyHealthConsentUI();
    updateNotifButtonUI();
    openModal('settingsModal');
  });

  document.getElementById('setHealthConsent')?.addEventListener('change', (e) => {
    state.prefs.healthConsent = Boolean(e.target.checked);
    saveJSON(PREFS_KEY, state.prefs);
    applyHealthConsentUI();
  });

  document.getElementById('btnClearHealthData')?.addEventListener('click', async (e) => {
    if (!state.user) return;
    if (!window.confirm(L('health_clear_confirm'))) return;
    await withBusy(e.currentTarget, async () => {
      const uid = state.user.id;
      const [wRes, pRes] = await Promise.all([
        sb.from('workouts').update({ pain_1: null, pain_2: null, sleep: null }).eq('user_id', uid),
        sb.from('profiles').update({ height_cm: null, weight_kg: null }).eq('id', uid),
      ]);
      if (checkSbError(wRes.error) || checkSbError(pRes.error)) return;
      state.prefs.healthConsent = false;
      saveJSON(PREFS_KEY, state.prefs);
      applyHealthConsentUI();
      if (state.profile) {
        state.profile.height_cm = null;
        state.profile.weight_kg = null;
      }
      state.workouts.forEach((w) => {
        if (w.userId === uid) {
          w.latPain = '';
          w.bicepPain = '';
          w.sleep = '';
        }
      });
      renderAll();
      showToast(L('health_cleared_toast'));
    });
  });

  document.getElementById('btnOpenDeleteAccount')?.addEventListener('click', () => {
    closeModal('settingsModal');
    const inp = document.getElementById('deleteAccountConfirmInput');
    const err = document.getElementById('deleteAccountError');
    if (inp) inp.value = '';
    if (err) err.classList.add('hidden');
    openModal('deleteAccountModal');
  });

  document.getElementById('deleteAccountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return;
    const inp = document.getElementById('deleteAccountConfirmInput');
    const errEl = document.getElementById('deleteAccountError');
    if (errEl) errEl.classList.add('hidden');
    const word = String(inp?.value || '').trim().toUpperCase();
    if (word !== 'DELETE' && word !== 'ELIMINA') {
      if (errEl) {
        errEl.textContent = L('delete_account_wrong_word');
        errEl.classList.remove('hidden');
      }
      return;
    }
    await withBusy(e.currentTarget, async () => {
      try {
        const { data, error } = await sb.functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
        if (error || !data?.ok) {
          if (errEl) {
            errEl.textContent = L('delete_account_not_deployed');
            errEl.classList.remove('hidden');
          }
          return;
        }
        try {
          localStorage.removeItem(PREFS_KEY);
          localStorage.removeItem(PENDING_ADD_FRIEND_KEY);
          localStorage.removeItem(TUTORIAL_DONE_KEY);
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
        } catch {}
        try { await sb.auth.signOut(); } catch {}
        showToast(L('delete_account_done'));
        window.location.reload();
      } catch {
        if (errEl) {
          errEl.textContent = L('delete_account_not_deployed');
          errEl.classList.remove('hidden');
        }
      }
    });
  });

  const timerVolInp = document.getElementById('setTimerVolume');
  if (timerVolInp) {
    timerVolInp.addEventListener('input', () => {
      const v = Math.max(0, Math.min(100, Number(timerVolInp.value) || 0));
      state.prefs.timerVolume = v;
      const lbl = document.getElementById('setTimerVolVal');
      if (lbl) lbl.textContent = `${v}%`;
      saveJSON(PREFS_KEY, state.prefs);
    });
    timerVolInp.addEventListener('change', () => {
      if (getTimerVolume() > 0) playBeep(880, 0.1, 1);
    });
  }
  document.getElementById('audioModeGroup')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-audio-mode]');
    if (!btn) return;
    state.prefs.audioMode = btn.dataset.audioMode === 'ambient' ? 'ambient' : 'playback';
    saveJSON(PREFS_KEY, state.prefs);
    document.querySelectorAll('#audioModeGroup [data-audio-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.audioMode === state.prefs.audioMode);
    });
    ensureAudioSession();
    resetAudioContext();
    playBeep(880, 0.1, 1);
  });

  // Notifications & Reminder Controls (v24)
  document.getElementById('btnEnableNotifs').addEventListener('click', async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    updateNotifButtonUI();
    if (res === 'granted') {
      showToast(L('notif_enabled'));
      sendAppNotification('SW Tracker', L('notif_enabled'));
    } else if (res === 'denied') {
      showToast(L('notif_denied'));
    }
  });
  document.getElementById('btnTestNotif').addEventListener('click', async () => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') {
      const res = await Notification.requestPermission();
      updateNotifButtonUI();
      if (res !== 'granted') { showToast(L('notif_denied')); return; }
    }
    sendAppNotification('SW Tracker', L('notif_workout_rem_body'));
    showToast('✓');
  });
  document.getElementById('setReminderTime').addEventListener('change', (e) => {
    state.prefs.reminderTime = e.target.value || '17:00';
    state.prefs.lastReminderDate = '';
    saveJSON(PREFS_KEY, state.prefs);
    checkDailyWorkoutReminder();
  });

  // Background Resume Resync (Rest Timer + Workout Reminder)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (state.restRunning && state.restEndTs) {
      const rem = Math.max(0, (state.restEndTs - Date.now()) / 1000);
      state.restRemainingSec = rem;
      updateRestUI();
      if (rem <= 0) {
        stopRestTimer(true);
        playBeep(980, 0.14, 3);
        showToast(L('notif_rest_done'));
        sendAppNotification('SW Tracker', L('notif_rest_done'));
      }
    }
    if (state.user) checkDailyWorkoutReminder();
  });

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = document.getElementById('setDisplayName').value.trim();
    const pain1 = document.getElementById('setPain1').value.trim() || 'Fastidio / Dolore';
    const pain2 = document.getElementById('setPain2').value.trim() || 'Spalla / Gomito';
    await sb.from('profiles').update({ display_name: displayName, pain_labels: [pain1, pain2] }).eq('id', state.user.id);
    state.profile.display_name = displayName;
    state.profile.pain_labels = [pain1, pain2];
    closeModal('settingsModal');
    applyRoleAndProfileUI();
    renderAll();
    showToast('Preferenze salvate ✓');
  });

  document.getElementById('btnBackupToSheet')?.addEventListener('click', (e) =>
    withBusy('backupToSheet', e.currentTarget, () => backupToGoogleSheet()),
  );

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

  document.getElementById('btnExportBackup').addEventListener('click', async (e) => {
    if (!state.user) return;
    await withBusy(e.currentTarget, async () => {
      const uid = state.user.id;
      const queries = [
        sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
        sb.from('workouts').select('*').eq('user_id', uid).order('timestamp', { ascending: true }),
        sb.from('plans').select('*').eq('user_id', uid).order('date', { ascending: true }),
        sb.from('coach_feedback').select('*').eq('athlete_id', uid),
        sb.from('exercises').select('*').eq('created_by', uid),
        sb.from('combos_circuits').select('*').eq('created_by', uid),
        sb.from('friendships').select('*').or(`requester_id.eq.${uid},addressee_id.eq.${uid}`),
        sb.from('friend_messages').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order('created_at', { ascending: true }),
      ];
      if (isCoach()) {
        queries.push(
          sb.from('social_posts').select('*').order('created_at', { ascending: false }),
          sb.from('checkins').select('*').order('date', { ascending: true })
        );
      }
      const res = await Promise.all(queries);
      const exportPayload = {
        exported_at: new Date().toISOString(),
        user_id: uid,
        profile: res[0].data || null,
        workouts: res[1].data || [],
        plans: res[2].data || [],
        coach_feedback: res[3].data || [],
        exercises: res[4].data || [],
        combos_circuits: res[5].data || [],
        friendships: res[6].data || [],
        friend_messages: res[7].data || [],
      };
      if (isCoach()) {
        exportPayload.social_posts = res[8]?.data || [];
        exportPayload.checkins = res[9]?.data || [];
      }
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `busasw-gdpr-export-${todayISO()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });
  });

  document.getElementById('btnLogout').addEventListener('click', async () => {
    if (state.chatChannel) {
      try { sb.removeChannel(state.chatChannel); } catch {}
      state.chatChannel = null;
    }
    clearTimeout(friendSearchTimer);
    if (state.restInterval) { clearInterval(state.restInterval); state.restInterval = null; }
    if (state.isoRafId) { cancelAnimationFrame(state.isoRafId); state.isoRafId = null; }
    if (state.isoPrepTimer) { clearInterval(state.isoPrepTimer); state.isoPrepTimer = null; }
    if (isoBgTimer) { clearInterval(isoBgTimer); isoBgTimer = null; }
    if (typeof cf !== 'undefined' && cf) {
      clearInterval(cf.prepTimer);
      clearInterval(cf.bgTimer);
      cancelAnimationFrame(cf.rafId);
      cf.running = false;
      cf.prepping = false;
    }
    releaseWakeLock();
    releaseIsoWakeLock();
    updateAppBadgeCount(0);
    await disableWebPush(true);
    await clearOfflineQueue();

    try { await sb.auth.signOut(); } catch {}

    state.user = null;
    state.profile = null;
    state.allProfiles = [];
    state.viewingUserId = null;
    state.inviteCode = '';
    state.googleSheetUrl = '';
    state.peopleMap = new Map();
    state.viewingProfileData = null;
    state.pendingCopyWorkout = null;
    state.pendingConfirmFriendId = null;
    state.workouts = [];
    state.plans = [];
    state.feedbacks = [];
    state.pendingExercises = [];
    state.combos = [];
    state.pendingCombos = [];
    state.friendships = [];
    state.unreadBySender = {};
    state.chatFriend = null;
    state.chatMessages = [];
    state.social = [];
    state.checkins = [];

    try {
      localStorage.removeItem(PREFS_KEY);
      localStorage.removeItem(PENDING_ADD_FRIEND_KEY);
      localStorage.removeItem(TUTORIAL_DONE_KEY);
    } catch {}

    closeModal('settingsModal');
    window.location.reload();
  });

  // Close modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); });
  });

  // Swipe-to-dismiss on modal sheets & side drawer
  initSwipeToDismiss();

  // Lock pinch-zoom & double-tap zoom inside the web app (iOS Safari + Android)
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
    document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // PWA Install & SW Update buttons
  document.getElementById('btnBannerInstall')?.addEventListener('click', triggerInstallFlow);
  document.getElementById('btnBannerInstallDismiss')?.addEventListener('click', () => {
    try { localStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch {}
    document.getElementById('installPwaBanner')?.classList.add('hidden');
  });
  document.getElementById('btnDrawerInstallApp')?.addEventListener('click', () => {
    document.getElementById('sideDrawerBackdrop')?.classList.add('hidden');
    popOverlayFocus('sideDrawerBackdrop');
    triggerInstallFlow();
  });
  document.getElementById('btnSettingsInstallApp')?.addEventListener('click', () => {
    closeModal('settingsModal');
    triggerInstallFlow();
  });
  document.getElementById('btnSwUpdateNow')?.addEventListener('click', () => {
    if (_waitingSwWorker) {
      _waitingSwWorker.postMessage({ type: 'SKIP_WAITING' });
    }
    document.getElementById('swUpdateBanner')?.classList.add('hidden');
  });
  document.getElementById('btnSwUpdateDismiss')?.addEventListener('click', () => {
    document.getElementById('swUpdateBanner')?.classList.add('hidden');
  });

  // Web Push Notifications opt-in toggle (direct user gesture only)
  document.getElementById('toggleWebPush')?.addEventListener('change', async (e) => {
    const chk = e.currentTarget;
    chk.disabled = true;
    try {
      if (chk.checked) {
        await enableWebPush();
      } else {
        await disableWebPush(false);
      }
    } finally {
      chk.disabled = false;
      await syncPushToggleUI();
    }
  });
}

// ==================== WEB PUSH SUBSCRIPTIONS & SAFE DEEP-LINKS ====================
const VAPID_PUBLIC_KEY = 'BGodcRckzqSPRdsS3vXaGv_DUv4yFgiH7yxq3tBXFea7wyKIrlh1ekuCCbSam2cr87ZscEScyNCRHEcsHeloamE';
const DEEP_LINK_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
let _pendingDeepLink = null;

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function getSwReadyWithTimeout(ms = 2500) {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ]).catch(() => null);
}

async function syncPushToggleUI() {
  const chk = document.getElementById('toggleWebPush');
  const note = document.getElementById('pushStatusNote');
  const iosGuide = document.getElementById('iosPushGuide');
  if (!chk) return;

  const iosNotStandalone = isIosSafari() && !isStandalonePwa();
  if (iosGuide) iosGuide.classList.toggle('hidden', !iosNotStandalone);

  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (iosNotStandalone || !supported) {
    chk.checked = false;
    chk.disabled = true;
    if (note) {
      note.textContent = iosNotStandalone ? '' : L('push_unsupported');
      note.classList.toggle('hidden', iosNotStandalone);
    }
    return;
  }

  chk.disabled = false;
  const reg = await getSwReadyWithTimeout(1500);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  chk.checked = Boolean(sub && Notification.permission === 'granted');
  if (note) {
    if (Notification.permission === 'denied') {
      note.textContent = L('push_perm_denied');
      note.classList.remove('hidden');
    } else if (chk.checked) {
      note.textContent = L('push_enabled_ok');
      note.classList.remove('hidden');
    } else {
      note.textContent = '';
      note.classList.add('hidden');
    }
  }
}

async function enableWebPush() {
  if (!state.user?.id || !sb) return;
  if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY.includes('PASTE_VAPID')) {
    showToast(L('push_not_configured'));
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    showToast(L('push_unsupported'));
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      showToast(L('push_perm_denied'));
      return;
    }
    const reg = await getSwReadyWithTimeout(4000);
    if (!reg) {
      showToast(L('push_error'));
      return;
    }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    const json = sub.toJSON();
    const p256dh = json?.keys?.p256dh || '';
    const auth = json?.keys?.auth || '';
    if (!sub.endpoint || !p256dh || !auth) {
      throw new Error('Incomplete push subscription');
    }
    const { error } = await sb.from('push_subscriptions').upsert(
      {
        user_id: state.user.id,
        endpoint: sub.endpoint,
        p256dh,
        auth,
        user_agent: String(navigator.userAgent || '').slice(0, 300),
      },
      { onConflict: 'endpoint' }
    );
    if (error) throw error;
    showToast(L('push_enabled_ok'));
  } catch (err) {
    console.error('enableWebPush error:', err?.message || 'unknown');
    showToast(L('push_error'));
  }
}

async function disableWebPush(silent = false) {
  try {
    const reg = await getSwReadyWithTimeout(2000);
    if (!reg || !reg.pushManager) return;
    const sub = await reg.pushManager.getSubscription().catch(() => null);
    if (!sub) return;
    const endpoint = sub.endpoint;
    if (sb && state.user?.id && endpoint) {
      try {
        await sb
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', endpoint)
          .eq('user_id', state.user.id);
      } catch {}
    }
    try { await sub.unsubscribe(); } catch {}
    if (!silent) showToast(L('push_disabled_ok'));
  } catch (err) {
    console.error('disableWebPush error:', err?.message || 'unknown');
  }
}

function captureDeepLinkFromUrl(href) {
  try {
    const u = new URL(href, window.location.origin);
    if (u.origin !== window.location.origin) return false;
    const open = u.searchParams.get('open');
    if (open === 'chat') {
      const friendId = u.searchParams.get('friend') || '';
      if (UUID_RE.test(friendId)) {
        _pendingDeepLink = { open: 'chat', friendId };
        return true;
      }
    } else if (open === 'friends') {
      _pendingDeepLink = { open: 'friends' };
      return true;
    } else if (open === 'plan') {
      const dateStr = u.searchParams.get('date') || '';
      _pendingDeepLink = {
        open: 'plan',
        date: DEEP_LINK_DATE_RE.test(dateStr) ? dateStr : '',
      };
      return true;
    }
  } catch {}
  return false;
}

function handlePendingDeepLink() {
  if (!_pendingDeepLink || !state.user) return;
  const link = _pendingDeepLink;
  _pendingDeepLink = null;
  if (link.open === 'friends') {
    switchTab('friends');
  } else if (link.open === 'chat' && UUID_RE.test(link.friendId)) {
    switchTab('friends');
    if (typeof openFriendChat === 'function') {
      openFriendChat(link.friendId);
    }
  } else if (link.open === 'plan') {
    switchTab('plan');
    if (link.date && DEEP_LINK_DATE_RE.test(link.date) && typeof openDayDetailModal === 'function') {
      openDayDetailModal(link.date);
    }
  }
}

// ==================== OFFLINE WORKOUT QUEUE (IndexedDB), BADGES, INSTALL & SW UPDATES ====================
const OFFLINE_DB_NAME = 'busasw_offline_queue_v1';
const OFFLINE_STORE = 'queue';
const INSTALL_DISMISSED_KEY = 'busasw_install_dismissed_v1';
let _flushingOfflineQueue = false;
let _storagePersistRequested = false;
let _deferredInstallPrompt = null;
let _waitingSwWorker = null;
let _swReloading = false;
let _shortcutHandled = false;

function isNetworkError(err) {
  if (!navigator.onLine) return true;
  const msg = String(err?.message || err || '');
  return /failed to fetch|networkerror|load failed|network request failed|fetch/i.test(msg);
}

function openOfflineQueueDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE)) {
        db.createObjectStore(OFFLINE_STORE, { keyPath: 'seq', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

async function enqueueOfflineWorkoutOp({ op, id, payload }) {
  if (!state.user?.id) return;
  try {
    const db = await openOfflineQueueDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_STORE).add({
        user_id: state.user.id,
        op,
        id,
        payload,
        created_at: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.error('Offline queue enqueue error:', err?.message || 'unknown');
  }
  await updateOfflineSyncPill();
}

async function getOfflineQueueAll() {
  try {
    const db = await openOfflineQueueDB();
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, 'readonly');
      const req = tx.objectStore(OFFLINE_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  } catch {
    return [];
  }
}

async function deleteOfflineQueueItem(seq) {
  try {
    const db = await openOfflineQueueDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_STORE).delete(seq);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

async function clearOfflineQueue() {
  try {
    const db = await openOfflineQueueDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
  await updateOfflineSyncPill();
}

async function updateOfflineSyncPill(isSyncing = false) {
  const pill = document.getElementById('offlineSyncPill');
  const txt = document.getElementById('offlineSyncText');
  if (!pill || !txt) return;
  const rows = await getOfflineQueueAll();
  const myCount = state.user?.id
    ? rows.filter((r) => r.user_id === state.user.id).length
    : 0;
  const offline = !navigator.onLine;
  if (!offline && myCount === 0 && !isSyncing) {
    pill.classList.add('hidden');
    pill.classList.remove('syncing');
    return;
  }
  pill.classList.remove('hidden');
  if (isSyncing && myCount > 0) {
    pill.classList.add('syncing');
    txt.textContent = L('pwa_syncing').replace('{n}', String(myCount));
  } else if (offline && myCount > 0) {
    pill.classList.remove('syncing');
    txt.textContent = L('pwa_offline_queued').replace('{n}', String(myCount));
  } else if (offline) {
    pill.classList.remove('syncing');
    txt.textContent = L('pwa_offline');
  } else {
    pill.classList.add('syncing');
    txt.textContent = L('pwa_syncing').replace('{n}', String(myCount));
  }
}

async function flushOfflineQueue() {
  if (_flushingOfflineQueue || !navigator.onLine || !sb || !state.user?.id) return;
  _flushingOfflineQueue = true;
  let synced = 0;
  try {
    const rows = await getOfflineQueueAll();
    if (rows.length === 0) return;
    await updateOfflineSyncPill(true);
    for (const item of rows) {
      // Strict account isolation: purge any queued op belonging to another user_id
      if (item.user_id !== state.user.id) {
        await deleteOfflineQueueItem(item.seq);
        continue;
      }
      let res = { error: null };
      try {
        if (item.op === 'insert') {
          res = await sb.from('workouts').upsert(item.payload, { onConflict: 'id' });
        } else if (item.op === 'update') {
          res = await sb.from('workouts').update(item.payload).eq('id', item.id);
        } else if (item.op === 'delete') {
          res = await sb.from('workouts').delete().eq('id', item.id);
        }
      } catch (err) {
        if (isNetworkError(err)) break;
        await deleteOfflineQueueItem(item.seq);
        continue;
      }
      if (res.error) {
        if (isNetworkError(res.error)) break;
        // Non-network server/constraint error: drop invalid op to avoid blocking FIFO queue
        await deleteOfflineQueueItem(item.seq);
        continue;
      }
      await deleteOfflineQueueItem(item.seq);
      synced++;
    }
    if (synced > 0) {
      showToast(L('pwa_synced_queue').replace('{n}', String(synced)));
    }
  } finally {
    _flushingOfflineQueue = false;
    await updateOfflineSyncPill(false);
  }
}

function requestPersistentStorageOnce() {
  if (_storagePersistRequested) return;
  _storagePersistRequested = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  } catch {}
}

function updateAppBadgeCount(count) {
  try {
    const n = Number(count) || 0;
    if (n > 0 && typeof navigator.setAppBadge === 'function') {
      navigator.setAppBadge(n).catch(() => {});
    } else if (typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
  } catch {}
}

function isStandalonePwa() {
  return Boolean(
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  const ua = navigator.userAgent || '';
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isWebkit = /webkit/i.test(ua);
  const isOtherIosBrowser = /crios|fxios|edgios|opios/i.test(ua);
  return isIos && isWebkit && !isOtherIosBrowser;
}

function updateInstallUI() {
  const standalone = isStandalonePwa();
  const canInstall = !standalone && Boolean(_deferredInstallPrompt || isIosSafari());
  document.getElementById('btnDrawerInstallApp')?.classList.toggle('hidden', !canInstall);
  document.getElementById('btnSettingsInstallApp')?.classList.toggle('hidden', !canInstall);
  if (standalone) {
    document.getElementById('installPwaBanner')?.classList.add('hidden');
  }
}

function maybeShowInstallBanner() {
  if (isStandalonePwa()) return;
  if (!_deferredInstallPrompt && !isIosSafari()) return;
  try {
    if (localStorage.getItem(INSTALL_DISMISSED_KEY)) return;
  } catch {}
  if (getRealWorkouts().length < 1) return;
  const swBanner = document.getElementById('swUpdateBanner');
  if (swBanner && !swBanner.classList.contains('hidden')) return;
  document.getElementById('installPwaBanner')?.classList.remove('hidden');
}

async function triggerInstallFlow() {
  if (isStandalonePwa()) return;
  if (_deferredInstallPrompt) {
    try {
      _deferredInstallPrompt.prompt();
      const choice = await _deferredInstallPrompt.userChoice;
      _deferredInstallPrompt = null;
      document.getElementById('installPwaBanner')?.classList.add('hidden');
      updateInstallUI();
      if (choice && choice.outcome === 'accepted') {
        showToast(L('pwa_installed_ok'));
      }
    } catch {}
  } else if (isIosSafari()) {
    document.getElementById('installPwaBanner')?.classList.add('hidden');
    openModal('iosInstallModal');
  }
}

function showSwUpdateBanner(worker) {
  _waitingSwWorker = worker;
  document.getElementById('installPwaBanner')?.classList.add('hidden');
  document.getElementById('swUpdateBanner')?.classList.remove('hidden');
}

function handleAppShortcut() {
  if (_shortcutHandled || !state.user) return;
  const hash = String(window.location.hash || '');
  const m = /^#shortcut=(workout|combo|friends)$/.exec(hash);
  if (!m) return;
  _shortcutHandled = true;
  try { window.history.replaceState({}, '', window.location.pathname); } catch {}
  const action = m[1];
  if (action === 'workout') {
    switchTab('workouts');
  } else if (action === 'friends') {
    switchTab('friends');
  } else if (action === 'combo') {
    switchTab('workouts');
    document.getElementById('btnOpenComboModal')?.click();
  }
}

window.addEventListener('online', () => {
  updateOfflineSyncPill();
  flushOfflineQueue();
});
window.addEventListener('offline', () => {
  updateOfflineSyncPill();
});
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  updateInstallUI();
});
window.addEventListener('appinstalled', () => {
  _deferredInstallPrompt = null;
  document.getElementById('installPwaBanner')?.classList.add('hidden');
  updateInstallUI();
  showToast(L('pwa_installed_ok'));
});

// ==================== NEW USER TUTORIAL (v42) ====================
let tutIndex = 0;

function getTutorialSlides() {
  if (currentLang() === 'en') {
    return [
      {
        icon: '🔥',
        title: 'Welcome to SW Tracker',
        desc: 'Your calisthenics training log for Statics, Freestyle, Streetlifting & Bodyweight.',
        bullets: [
          'Train tab: pick an exercise or load it from Today\'s Plan.',
          'Use the Isometric Stopwatch (with custom Prep Time, Hold Cue beep & Fullscreen) or Reps stepper.',
          'After saving a set, rate RPE and tendon discomfort, then start your rest timer.',
        ],
      },
      {
        icon: '📅',
        title: 'Plan & 1-Tap Complete',
        desc: 'Organize your week in the Plan tab and track your streak.',
        bullets: [
          'Tap any calendar day to add exercises, sets, reps, seconds or MAX.',
          'Trained without looking at your phone? Use "Complete Workout (1 Tap)" right inside Today\'s Plan.',
          'Made a mistake? You can always undo and reopen a locked session.',
        ],
      },
      {
        icon: '⚡',
        title: 'Combos, Circuits & Combo Flow',
        desc: 'Build custom skill combos mixing holds, reps and MAX sets.',
        bullets: [
          'Open Combo & Circuits from the side menu to create or pick a routine.',
          'Launch Combo Flow for guided fullscreen steps with automatic hold timers.',
          'Choose Tap Anywhere or Auto mode, and toggle Voice cues on or off.',
        ],
      },
      {
        icon: '🤝',
        title: 'Friends, Leaderboards & Chat',
        desc: 'Train alongside your friends and compare PRs.',
        bullets: [
          'Add friends via search or your personal invite link.',
          'Compare Static, Freestyle, and Streetlifting/BW leaderboards.',
          'Use 1-to-1 Chat to send workouts, combos or messages directly.',
        ],
      },
      {
        icon: '🏆',
        title: 'Athlete Profile & 9:16 Share',
        desc: 'Track your personal records and share your progress.',
        bullets: [
          'Update your photo, height, weight, training start date and PRs from the side menu.',
          'Export 9:16 PNG Workout Stories or custom Athlete Cards with your friend link.',
          'You can reopen this guide anytime from the side menu → App Guide & Tutorial.',
        ],
      },
    ];
  }
  return [
    {
      icon: '🔥',
      title: 'Benvenuto su SW Tracker',
      desc: 'Il tuo diario per Statica, Freestyle, Streetlifting e Corpo Libero.',
      bullets: [
        'Scheda Allena: scegli un esercizio oppure caricalo direttamente dal Piano di oggi.',
        'Usa il Cronometro Isometrico (con Prep Time, Avviso fine serie e Schermo Intero) o il contatore Reps.',
        'Dopo ogni serie puoi segnare RPE e fastidi e far partire il timer di recupero.',
      ],
    },
    {
      icon: '📅',
      title: 'Pianifica & Completa con 1 Tap',
      desc: 'Programma i tuoi allenamenti sul calendario e mantieni attiva la streak.',
      bullets: [
        'Tocca un giorno del calendario per aggiungere esercizi, serie, sec, reps o MAX.',
        'Ti sei allenato senza guardare il telefono? Premi "Completa Allenamento (1 Tap)" nel Piano di oggi.',
        'Puoi sempre annullare e riaprire la sessione se hai completato per sbaglio.',
      ],
    },
    {
      icon: '⚡',
      title: 'Combo, Circuiti & Combo Flow',
      desc: 'Crea combo di skill miste (rep + tenute + MAX) e circuiti endurance.',
      bullets: [
        'Apri Combo & Circuiti dal menu laterale per creare o caricare una routine.',
        'Premi Avvia Combo Flow per essere guidato a schermo intero tra rep e tenute.',
        'Scegli tra Tap Ovunque o Auto (mani libere) e attiva o disattiva la voce guida.',
      ],
    },
    {
      icon: '🤝',
      title: 'Amici, Classifiche & Chat',
      desc: 'Confrontati con gli amici e condividi le tue routine.',
      bullets: [
        'Cerca gli amici o invitali con il tuo link personale dal Profilo.',
        'Guarda le Classifiche divise per Statica, Freestyle e Streetlifting & BW.',
        'Nella Chat 1-a-1 puoi inviare messaggi, allenamenti e combo salvate.',
      ],
    },
    {
      icon: '🏆',
      title: 'Profilo Atleta & Condivisione 9:16',
      desc: 'Tieni traccia dei tuoi record e condividi i progressi.',
      bullets: [
        'Imposta foto, altezza, peso, data di inizio allenamenti e tutti i tuoi PR dal menu laterale.',
        'Genera Story 9:16 dell\'allenamento o la tua Scheda Atleta PNG personalizzata.',
        'Puoi rivedere questa guida in qualsiasi momento dal menu laterale → Guida & Tutorial App.',
      ],
    },
  ];
}

function renderTutorialSlide() {
  const slides = getTutorialSlides();
  if (tutIndex < 0) tutIndex = 0;
  if (tutIndex >= slides.length) tutIndex = slides.length - 1;
  const s = slides[tutIndex];
  document.getElementById('tutStepPill').textContent = `${tutIndex + 1} / ${slides.length}`;
  document.getElementById('tutIcon').textContent = s.icon;
  document.getElementById('tutTitle').textContent = s.title;
  document.getElementById('tutDesc').textContent = s.desc;
  document.getElementById('tutBullets').innerHTML = s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('');
  document.getElementById('tutDots').innerHTML = slides
    .map((_, i) => `<span class="tut-dot ${i === tutIndex ? 'active' : ''}"></span>`)
    .join('');
  const prevBtn = document.getElementById('btnTutPrev');
  const nextBtn = document.getElementById('btnTutNext');
  if (prevBtn) prevBtn.disabled = tutIndex === 0;
  if (nextBtn) nextBtn.textContent = tutIndex === slides.length - 1 ? L('tut_done') : L('tut_next');
}

function openTutorialModal(startIdx = 0) {
  tutIndex = startIdx;
  renderTutorialSlide();
  openModal('tutorialModal');
}

function closeTutorialModal() {
  localStorage.setItem(TUTORIAL_DONE_KEY, '1');
  closeModal('tutorialModal');
}

function maybeShowFirstTimeTutorial() {
  if (!state.user || localStorage.getItem(TUTORIAL_DONE_KEY)) return;
  setTimeout(() => {
    if (state.user && !localStorage.getItem(TUTORIAL_DONE_KEY)) {
      openTutorialModal(0);
    }
  }, 600);
}

// ==================== BOOTSTRAP ====================
async function init() {
  // Defensive clickjacking guard for GitHub Pages (MED-12)
  if (window.top !== window.self) {
    try {
      window.top.location = window.self.location.href;
    } catch {
      document.body.textContent = 'Embedding this application in a frame is not allowed.';
      return;
    }
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const addFriendId = params.get('add_friend');
    if (addFriendId && UUID_RE.test(addFriendId)) {
      localStorage.setItem(PENDING_ADD_FRIEND_KEY, addFriendId);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (captureDeepLinkFromUrl(window.location.href)) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (localStorage.getItem(PENDING_ADD_FRIEND_KEY)) {
      const n = document.getElementById('authFriendInviteNotice');
      if (n) n.classList.remove('hidden');
    }
  } catch {}

  applyI18nDOM(currentLang());
  applyHealthConsentUI();
  state.sleep = Number(state.prefs.sleep) || 4;
  document.getElementById('sleepSlider').value = String(state.sleep);
  initEvents();
  renderStopwatch();

  if (typeof window.supabase === 'undefined') {
    showToast('Errore caricamento SDK Supabase (controlla connessione)');
    return;
  }
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const { data } = await sb.auth.getSession();
  if (data && data.session && data.session.user) {
    state.user = data.session.user;
    state.viewingUserId = state.user.id;
    showAppShell();
    await loadUserData(true);
  } else {
    showAuthScreen();
  }

  updateInstallUI();
  updateOfflineSyncPill();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'SW_NAVIGATE' && typeof event.data.url === 'string') {
        if (captureDeepLinkFromUrl(event.data.url) && state.user) {
          handlePendingDeepLink();
        }
      }
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (_swReloading) return;
      _swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      state.swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        showSwUpdateBanner(reg.waiting);
      }
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showSwUpdateBanner(newWorker);
          }
        });
      });
    }).catch(() => {});
  }
}

init();
