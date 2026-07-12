// =========================================================================
// HR Task Roster — vanilla JS + Firebase Firestore (real-time shared board)
// =========================================================================

const FUNCTIONS = [
  { key: 'recruitment', label: 'Recruitment', color: '#4C5FD5' },
  { key: 'onboarding', label: 'Onboarding', color: '#1E8A76' },
  { key: 'payroll', label: 'Payroll', color: '#D68A2E' },
  { key: 'performance', label: 'Performance', color: '#7C5CD9' },
  { key: 'training', label: 'Training', color: '#2C8FBF' },
  { key: 'compliance', label: 'Compliance', color: '#C1456B' },
  { key: 'employee_relations', label: 'Employee Relations', color: '#6B8E3E' },
];
const FN_MAP = Object.fromEntries(FUNCTIONS.map(f => [f.key, f]));

// Fixed team roles. The HR Manager can assign tasks to anyone, including themself.
const TEAM = [
  { key: 'hr_manager', label: 'HR Manager', color: '#181D28' },
  { key: 'hr_officer', label: 'HR Officer', color: '#2C8FBF' },
  { key: 'hr_assistant', label: 'HR Assistant', color: '#C1456B' },
];
const TEAM_MAP = Object.fromEntries(TEAM.map(m => [m.key, m]));

const STATUSES = ['todo', 'in_progress', 'done'];
const STATUS_LABEL = { todo: 'To do', in_progress: 'In progress', done: 'Done' };
const STATUS_COLOR = { todo: '#C7CBD3', in_progress: '#D68A2E', done: '#1E8A76' };
const PRIORITIES = ['low', 'medium', 'high'];
const PRIORITY_STYLE = {
  low: { bg: '#EEF1F4', fg: '#4B5563', label: 'Low' },
  medium: { bg: '#FDF1DE', fg: '#9A6417', label: 'Medium' },
  high: { bg: '#FBE9EE', fg: '#A5314F', label: 'High' },
};
const PERIOD_MODES = ['month', 'quarter', 'year'];
const PERIOD_LABEL = { month: 'Monthly', quarter: 'Quarterly', year: 'Yearly' };

const COLLECTION = 'hr_tasks';
const IDENTITY_KEY = 'hr_identity_role';
const LAST_SEEN_PREFIX = 'hr_last_seen_';
const NOTIFIED_IDS_KEY = 'hr_notified_task_ids';

const state = {
  tasks: [],
  view: 'board',
  filterFn: 'all',
  showForm: false,
  toast: null,
  ready: false,
  identity: localStorage.getItem(IDENTITY_KEY) || null,
  showIdentityModal: false,
  showNotif: false,
  periodMode: 'month',
};

let db = null;
let toastTimer = null;
let notifiedIds = new Set(JSON.parse(localStorage.getItem(NOTIFIED_IDS_KEY) || '[]'));
let firstSnapshotSeen = false;

// ---- Firebase setup -----------------------------------------------------
function initFirebase() {
  if (!firebaseConfig || firebaseConfig.apiKey === 'YOUR_API_KEY') {
    document.getElementById('app').innerHTML =
      '<div class="loading" style="flex-direction:column;gap:10px;text-align:center;padding:20px;">' +
      '<div style="font-weight:700;font-size:15px;">Firebase isn\'t configured yet</div>' +
      '<div style="max-width:420px;color:#6B7280;font-size:13px;">Open <code>firebase-config.js</code> and paste in your project\'s config values. See README.md for step-by-step instructions.</div>' +
      '</div>';
    return false;
  }
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  return true;
}

function subscribeTasks() {
  db.collection(COLLECTION).onSnapshot(async (snap) => {
    if (snap.empty && !state.ready) {
      await seedTasksOnce();
      return;
    }
    state.tasks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    state.ready = true;
    checkForNewAssignments();
    render();
    firstSnapshotSeen = true;
  }, (err) => {
    showToast('Connection error — check Firestore rules in README.', true);
    console.error(err);
  });
}

// Guards against two team members loading an empty board at the same
// moment and both seeding it (a "hr_meta/seed" marker doc acts as a lock).
async function seedTasksOnce() {
  const seedRef = db.collection('hr_meta').doc('seed');
  try {
    const wonLock = await db.runTransaction(async (tx) => {
      const doc = await tx.get(seedRef);
      if (doc.exists) return false;
      tx.set(seedRef, { seededAt: Date.now() });
      return true;
    });
    if (wonLock) await seedTasks();
  } catch (e) {
    console.error(e);
  }
}

async function seedTasks() {
  const today = new Date();
  const d = (n) => { const x = new Date(today); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const seed = [
    { title: 'Screen candidates for Sr. Backend Engineer', function: 'recruitment', assignee: 'hr_officer', priority: 'high', status: 'in_progress', dueDate: d(2) },
    { title: 'Post Q3 marketing internship listing', function: 'recruitment', assignee: 'hr_assistant', priority: 'medium', status: 'todo', dueDate: d(5) },
    { title: 'Prepare welcome kit for new hires', function: 'onboarding', assignee: 'hr_assistant', priority: 'medium', status: 'done', dueDate: d(-3) },
    { title: 'IT access setup for July cohort', function: 'onboarding', assignee: 'hr_officer', priority: 'high', status: 'todo', dueDate: d(-1) },
    { title: 'Process mid-month payroll adjustments', function: 'payroll', assignee: 'hr_manager', priority: 'high', status: 'in_progress', dueDate: d(1) },
    { title: 'Reconcile benefits deductions', function: 'payroll', assignee: 'hr_assistant', priority: 'low', status: 'todo', dueDate: d(9) },
    { title: 'Q2 performance review calibration', function: 'performance', assignee: 'hr_manager', priority: 'high', status: 'in_progress', dueDate: d(4) },
    { title: 'Send review reminders to managers', function: 'performance', assignee: 'hr_officer', priority: 'medium', status: 'done', dueDate: d(-6) },
    { title: 'Schedule harassment-prevention workshop', function: 'training', assignee: 'hr_officer', priority: 'medium', status: 'todo', dueDate: d(12) },
    { title: 'Update leadership training curriculum', function: 'training', assignee: 'hr_officer', priority: 'low', status: 'in_progress', dueDate: d(20) },
    { title: 'Annual labor law compliance audit', function: 'compliance', assignee: 'hr_manager', priority: 'high', status: 'todo', dueDate: d(-2) },
    { title: 'Renew workplace safety certification', function: 'compliance', assignee: 'hr_assistant', priority: 'medium', status: 'done', dueDate: d(-10) },
    { title: 'Mediate team conflict, Ops department', function: 'employee_relations', assignee: 'hr_manager', priority: 'high', status: 'in_progress', dueDate: d(0) },
    { title: 'Quarterly employee satisfaction survey', function: 'employee_relations', assignee: 'hr_assistant', priority: 'low', status: 'todo', dueDate: d(15) },
  ];
  const batch = db.batch();
  seed.forEach(t => {
    const ref = db.collection(COLLECTION).doc();
    const now = Date.now();
    const completedAt = t.status === 'done' ? new Date(t.dueDate).getTime() : null;
    batch.set(ref, { ...t, createdAt: now, assignedAt: now, completedAt });
  });
  await batch.commit();
}

async function addTask(form) {
  if (!form.title.trim()) { showToast('Give the task a title first.', true); return; }
  try {
    const now = Date.now();
    await db.collection(COLLECTION).add({
      title: form.title.trim(),
      function: form.function,
      assignee: form.assignee,
      priority: form.priority,
      status: 'todo',
      dueDate: form.dueDate || '',
      createdAt: now,
      assignedAt: now,
      completedAt: null,
    });
    showToast(`Task assigned to ${TEAM_MAP[form.assignee].label}.`);
  } catch (e) {
    showToast('Could not save — try again.', true);
  }
}

async function setStatus(id, status) {
  try {
    await db.collection(COLLECTION).doc(id).update({
      status,
      completedAt: status === 'done' ? Date.now() : null,
    });
  }
  catch (e) { showToast('Could not update — try again.', true); }
}

async function removeTask(id) {
  try { await db.collection(COLLECTION).doc(id).delete(); }
  catch (e) { showToast('Could not delete — try again.', true); }
}

// ---- Helpers -------------------------------------------------------------
function isOverdue(t) {
  if (!t.dueDate || t.status === 'done') return false;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return new Date(t.dueDate) < today;
}
function daysUntil(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(dateStr) - today) / 86400000);
}
function showToast(msg, isError) {
  state.toast = { msg, isError };
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = null; render(); }, 2500);
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function lastSeenKey(role) { return LAST_SEEN_PREFIX + role; }
function getLastSeen(role) { return Number(localStorage.getItem(lastSeenKey(role)) || 0); }
function markSeen(role) { localStorage.setItem(lastSeenKey(role), String(Date.now())); }

// ---- Notifications ---------------------------------------------------------
function myUnreadTasks() {
  if (!state.identity) return [];
  const lastSeen = getLastSeen(state.identity);
  return state.tasks.filter(t => t.assignee === state.identity && (t.assignedAt || 0) > lastSeen);
}

function checkForNewAssignments() {
  if (!state.identity) return;
  const mine = state.tasks.filter(t => t.assignee === state.identity);
  mine.forEach(t => {
    if (!notifiedIds.has(t.id)) {
      notifiedIds.add(t.id);
      // Only pop an OS notification for tasks that show up after the
      // very first load — otherwise every pre-existing task fires one.
      if (firstSnapshotSeen) {
        fireBrowserNotification('New HR task assigned to you', t.title);
        showToast(`New task assigned to you: ${t.title}`);
      }
    }
  });
  localStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify([...notifiedIds]));
}

function fireBrowserNotification(title, body) {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

// ---- Time-period bucketing for the "completed over time" stats ------------
function periodKeyAndLabel(ts, mode) {
  const d = new Date(ts);
  if (mode === 'month') {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short' }) + " '" + String(d.getFullYear()).slice(2);
    return { key, label };
  }
  if (mode === 'quarter') {
    const q = Math.floor(d.getMonth() / 3) + 1;
    const key = `${d.getFullYear()}-Q${q}`;
    return { key, label: `Q${q} '${String(d.getFullYear()).slice(2)}` };
  }
  const key = `${d.getFullYear()}`;
  return { key, label: key };
}

function recentPeriods(mode, count) {
  const now = new Date();
  const periods = [];
  for (let i = count - 1; i >= 0; i--) {
    let ts;
    if (mode === 'month') { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); ts = d.getTime(); }
    else if (mode === 'quarter') { const d = new Date(now.getFullYear(), now.getMonth() - i * 3, 1); ts = d.getTime(); }
    else { const d = new Date(now.getFullYear() - i, 0, 1); ts = d.getTime(); }
    periods.push(periodKeyAndLabel(ts, mode));
  }
  const seen = new Set();
  return periods.filter(p => (seen.has(p.key) ? false : (seen.add(p.key), true)));
}

// ---- Analytics -------------------------------------------------------------
function computeAnalytics() {
  const tasks = state.tasks;
  const total = tasks.length;
  const done = tasks.filter(t => t.status === 'done').length;
  const overdue = tasks.filter(isOverdue).length;
  const completionRate = total ? Math.round((done / total) * 100) : 0;

  const byFunction = FUNCTIONS.map(f => {
    const ft = tasks.filter(t => t.function === f.key);
    const fdone = ft.filter(t => t.status === 'done').length;
    const fover = ft.filter(isOverdue).length;
    return {
      key: f.key, label: f.label, color: f.color,
      total: ft.length, done: fdone, overdue: fover,
      pct: ft.length ? Math.round((fdone / ft.length) * 100) : 0
    };
  });

  const statusDist = STATUSES.map(s => ({
    name: STATUS_LABEL[s], value: tasks.filter(t => t.status === s).length, color: STATUS_COLOR[s]
  }));

  const assigneeMap = {};
  tasks.filter(t => t.status !== 'done').forEach(t => {
    const label = TEAM_MAP[t.assignee] ? TEAM_MAP[t.assignee].label : t.assignee;
    assigneeMap[label] = (assigneeMap[label] || 0) + 1;
  });
  const workload = Object.entries(assigneeMap)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const teamProgress = TEAM.map(m => {
    const mt = tasks.filter(t => t.assignee === m.key);
    const mdone = mt.filter(t => t.status === 'done').length;
    const mover = mt.filter(isOverdue).length;
    return {
      key: m.key, label: m.label, color: m.color,
      total: mt.length, done: mdone, overdue: mover,
      pct: mt.length ? Math.round((mdone / mt.length) * 100) : 0
    };
  });

  const periodCount = state.periodMode === 'month' ? 6 : state.periodMode === 'quarter' ? 4 : 3;
  const periods = recentPeriods(state.periodMode, periodCount);
  const completedTasks = tasks.filter(t => t.status === 'done' && t.completedAt);
  const timeMatrix = FUNCTIONS.map(f => {
    const row = { label: f.label, color: f.color, cells: periods.map(() => 0) };
    completedTasks.filter(t => t.function === f.key).forEach(t => {
      const { key } = periodKeyAndLabel(t.completedAt, state.periodMode);
      const idx = periods.findIndex(p => p.key === key);
      if (idx !== -1) row.cells[idx] += 1;
    });
    return row;
  });
  const timeTotals = periods.map((_, i) => timeMatrix.reduce((s, r) => s + r.cells[i], 0));

  return { total, done, overdue, completionRate, byFunction, statusDist, workload, teamProgress, periods, timeMatrix, timeTotals };
}

// ---- Rendering -------------------------------------------------------------
function render() {
  const app = document.getElementById('app');
  if (!state.ready) return;

  if (!state.identity || state.showIdentityModal) {
    app.innerHTML = renderIdentityModal();
    bindEvents();
    return;
  }

  app.innerHTML = `
    <div class="wrap">
      ${renderHeader()}
      ${state.view === 'board' ? renderBoard() : renderAnalytics()}
    </div>
    ${state.showForm ? renderModal() : ''}
    ${state.toast ? `<div class="toast ${state.toast.isError ? 'error' : ''}">${esc(state.toast.msg)}</div>` : ''}
  `;
  bindEvents();
}

function renderIdentityModal() {
  const cards = TEAM.map(m => `
    <button class="identity-card" data-action="identity-select" data-role="${m.key}" style="--role-color:${m.color}">
      <span class="identity-dot" style="background:${m.color}"></span>${esc(m.label)}
    </button>
  `).join('');
  return `
    <div class="modal-overlay">
      <div class="modal">
        <div class="modal-head">
          <div class="modal-title">Who are you on this device?</div>
          ${state.identity ? `<button class="modal-close" data-action="identity-cancel">✕</button>` : ''}
        </div>
        <div style="font-size:12.5px;color:var(--sub);margin-bottom:12px;">
          This tells the board who to notify when a task is assigned to you. Pick once per device — you can change it later from the header.
        </div>
        <div class="identity-list">${cards}</div>
      </div>
    </div>
  `;
}

function renderHeader() {
  const unread = myUnreadTasks();
  const me = TEAM_MAP[state.identity];
  return `
    <div class="header">
      <div>
        <div class="eyebrow">HR Operations</div>
        <h1 class="title">Task Roster</h1>
      </div>
      <div class="header-right">
        <span class="badge-shared">● Shared with your team</span>
        <button class="identity-pill" data-action="identity-open" style="--role-color:${me.color}">
          <span class="identity-dot" style="background:${me.color}"></span>You: ${esc(me.label)}
        </button>
        <button class="bell-btn" data-action="notif-toggle" title="Notifications">
          🔔${unread.length > 0 ? `<span class="bell-badge">${unread.length}</span>` : ''}
        </button>
        <div class="tabs">
          <button class="tab-btn ${state.view === 'board' ? 'active' : ''}" data-action="view" data-view="board">Board</button>
          <button class="tab-btn ${state.view === 'analytics' ? 'active' : ''}" data-action="view" data-view="analytics">Analytics</button>
        </div>
      </div>
    </div>
    ${state.showNotif ? renderNotifPanel(unread) : ''}
  `;
}

function renderNotifPanel(unread) {
  return `
    <div class="notif-panel">
      <div class="notif-head">Tasks assigned to you</div>
      ${unread.length === 0 ? '<div class="empty-note" style="padding:14px 0;">Nothing new.</div>' : unread.map(t => `
        <div class="notif-row">
          <span class="card-dot" style="background:${FN_MAP[t.function].color}"></span>
          <div>
            <div class="notif-title">${esc(t.title)}</div>
            <div class="notif-sub">${FN_MAP[t.function].label}${t.dueDate ? ' · due ' + t.dueDate : ''}</div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderBoard() {
  const filtered = state.filterFn === 'all' ? state.tasks : state.tasks.filter(t => t.function === state.filterFn);
  const columns = STATUSES.map(s => ({ status: s, items: filtered.filter(t => t.status === s) }));

  const pills = [`<button class="pill ${state.filterFn === 'all' ? 'active' : ''}" data-action="filter" data-fn="all">All</button>`]
    .concat(FUNCTIONS.map(f => `
      <button class="pill ${state.filterFn === f.key ? 'active' : ''}" data-action="filter" data-fn="${f.key}"
        style="--pill-color:${f.color};--pill-bg:${f.color}1A;">
        <span class="dot" style="background:${f.color}"></span>${esc(f.label)}
      </button>
    `)).join('');

  const cols = columns.map(col => `
    <div class="column">
      <div class="column-head">
        <div class="column-title">${STATUS_LABEL[col.status]}</div>
        <div class="column-count">${col.items.length}</div>
      </div>
      ${col.items.length === 0 ? '<div class="empty-col">Nothing here.</div>' : col.items.map(t => renderCard(t)).join('')}
    </div>
  `).join('');

  return `
    <div class="board-controls">
      <div class="pills">${pills}</div>
      <button class="btn-primary" data-action="add-open">+ New task</button>
    </div>
    <div class="board">${cols}</div>
  `;
}

function renderCard(t) {
  const fn = FN_MAP[t.function];
  const assignee = TEAM_MAP[t.assignee] || { label: t.assignee, color: '#999' };
  const overdue = isOverdue(t);
  const otherStatuses = STATUSES.filter(s => s !== t.status);
  return `
    <div class="card ${overdue ? 'overdue' : ''}">
      <div class="card-top">
        <span class="card-dot" style="background:${fn.color}"></span>
        <div class="card-title">${esc(t.title)}</div>
        <button class="card-del" data-action="delete" data-id="${t.id}" title="Delete">✕</button>
      </div>
      <div class="card-meta">
        <span class="priority-tag" style="background:${PRIORITY_STYLE[t.priority].bg};color:${PRIORITY_STYLE[t.priority].fg}">${PRIORITY_STYLE[t.priority].label}</span>
        <span class="assignee-tag" style="color:${assignee.color}">${esc(assignee.label)}</span>
        ${t.dueDate ? `<span class="${overdue ? 'due-overdue' : ''}">${overdue ? `⚠ ${Math.abs(daysUntil(t.dueDate))}d overdue` : t.dueDate}</span>` : ''}
      </div>
      <div class="card-actions">
        ${otherStatuses.map(s => `<button data-action="status" data-id="${t.id}" data-status="${s}">${STATUS_LABEL[s]}</button>`).join('')}
      </div>
    </div>
  `;
}

function renderModal() {
  const opts = FUNCTIONS.map(f => `<option value="${f.key}">${esc(f.label)}</option>`).join('');
  const prioOpts = PRIORITIES.map(p => `<option value="${p}">${PRIORITY_STYLE[p].label}</option>`).join('');
  const teamOpts = TEAM.map(m => `<option value="${m.key}" ${m.key === state.identity ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
  return `
    <div class="modal-overlay" data-action="modal-overlay">
      <div class="modal" onclick="event.stopPropagation()">
        <div class="modal-head">
          <div class="modal-title">New task</div>
          <button class="modal-close" data-action="add-close">✕</button>
        </div>
        <div class="form-col">
          <div class="field-label">Title</div>
          <input id="f-title" placeholder="e.g. Schedule exit interview" />
          <div class="field-label">Function</div>
          <select id="f-function">${opts}</select>
          <div class="field-row">
            <div>
              <div class="field-label">Assign to</div>
              <select id="f-assignee">${teamOpts}</select>
            </div>
            <div>
              <div class="field-label">Priority</div>
              <select id="f-priority">${prioOpts}</select>
            </div>
          </div>
          <div class="field-label">Due date</div>
          <input id="f-due" type="date" />
          <button class="btn-submit" data-action="add-submit">Add task</button>
        </div>
      </div>
    </div>
  `;
}

function renderAnalytics() {
  const a = computeAnalytics();

  const kpis = `
    <div class="kpi-row">
      <div class="kpi"><div class="kpi-label">Total tasks</div><div class="kpi-value-row"><span class="kpi-value">${a.total}</span></div></div>
      <div class="kpi"><div class="kpi-label">Completed</div><div class="kpi-value-row"><span class="kpi-value" style="color:var(--accent)">${a.done}</span><span class="kpi-sub">${a.completionRate}%</span></div></div>
      <div class="kpi"><div class="kpi-label">Overdue</div><div class="kpi-value-row"><span class="kpi-value" style="color:${a.overdue > 0 ? 'var(--danger)' : 'inherit'}">${a.overdue}</span></div></div>
      <div class="kpi"><div class="kpi-label">Team members</div><div class="kpi-value-row"><span class="kpi-value">${TEAM.length}</span></div></div>
    </div>
  `;

  const rings = `
    <div class="panel">
      <div class="panel-title">Function health — completion rate</div>
      <div class="rings-row">
        ${a.byFunction.map(f => `
          <div class="ring-item">
            ${ringSvg(f.pct, f.color, f.overdue)}
            <div class="ring-label"><span class="dot" style="background:${f.color};width:8px;height:8px;border-radius:50%;display:inline-block;"></span>${esc(f.label)}</div>
            <div class="ring-sub">${f.done}/${f.total} done</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const teamRings = `
    <div class="panel">
      <div class="panel-title">Team member progress</div>
      <div class="rings-row">
        ${a.teamProgress.map(m => `
          <div class="ring-item">
            ${ringSvg(m.pct, m.color, m.overdue)}
            <div class="ring-label"><span class="dot" style="background:${m.color};width:8px;height:8px;border-radius:50%;display:inline-block;"></span>${esc(m.label)}</div>
            <div class="ring-sub">${m.done}/${m.total} done${m.overdue > 0 ? ` · ${m.overdue} overdue` : ''}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const maxByFn = Math.max(1, ...a.byFunction.map(f => f.total));
  const barChart = `
    <div class="panel chart-panel">
      <div class="panel-title">Tasks by function</div>
      <div class="bars">
        ${a.byFunction.map(f => `
          <div class="bar-col">
            <div class="bar-value">${f.total}</div>
            <div class="bar-shape" style="height:${f.total ? (f.total / maxByFn) * 140 : 2}px;background:${f.color};"></div>
            <div class="bar-label">${esc(f.label)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const donutChart = `
    <div class="panel chart-panel">
      <div class="panel-title">Status distribution</div>
      <div class="donut-wrap">
        ${donutSvg(a.statusDist)}
        <div class="legend">
          ${a.statusDist.map(s => `
            <div class="legend-row"><span class="legend-dot" style="background:${s.color}"></span>${s.name}<span class="legend-count">${s.value}</span></div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  const maxWorkload = Math.max(1, ...a.workload.map(w => w.count));
  const workloadChart = `
    <div class="panel chart-panel ${a.workload.length > 5 ? 'wide' : ''}">
      <div class="panel-title">Active workload by team member</div>
      ${a.workload.length === 0 ? '<div class="empty-note">No active tasks assigned.</div>' : `
        <div class="hbars">
          ${a.workload.map(w => `
            <div class="hbar-row">
              <div class="hbar-name">${esc(w.name)}</div>
              <div class="hbar-track"><div class="hbar-fill" style="width:${(w.count / maxWorkload) * 100}%"></div></div>
              <div class="hbar-count">${w.count}</div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;

  const periodToggle = PERIOD_MODES.map(m => `
    <button class="period-btn ${state.periodMode === m ? 'active' : ''}" data-action="period" data-mode="${m}">${PERIOD_LABEL[m]}</button>
  `).join('');

  const timeTable = `
    <div class="panel">
      <div class="panel-title-row">
        <div class="panel-title" style="margin-bottom:0;">Completed tasks over time — by function</div>
        <div class="period-toggle">${periodToggle}</div>
      </div>
      <div class="table-scroll">
        <table class="stats-table">
          <thead>
            <tr>
              <th>Function</th>
              ${a.periods.map(p => `<th>${esc(p.label)}</th>`).join('')}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${a.timeMatrix.map(row => `
              <tr>
                <td class="fn-cell"><span class="dot" style="background:${row.color};width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:6px;"></span>${esc(row.label)}</td>
                ${row.cells.map(c => `<td class="${c > 0 ? 'has-value' : ''}">${c || '–'}</td>`).join('')}
                <td class="total-cell">${row.cells.reduce((s, c) => s + c, 0)}</td>
              </tr>
            `).join('')}
            <tr class="totals-row">
              <td>All functions</td>
              ${a.timeTotals.map(t => `<td>${t || '–'}</td>`).join('')}
              <td class="total-cell">${a.timeTotals.reduce((s, t) => s + t, 0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  return `
    ${kpis}
    ${rings}
    ${teamRings}
    <div class="charts-grid">
      ${barChart}
      ${donutChart}
      ${workloadChart}
    </div>
    ${timeTable}
  `;
}

function ringSvg(pct, color, overdue) {
  const size = 64, stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = c * (pct / 100);
  return `
    <div class="ring-wrap">
      <svg width="${size}" height="${size}" style="transform:rotate(-90deg)">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EDEEF1" stroke-width="${stroke}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
          stroke-dasharray="${dash} ${c - dash}" stroke-linecap="round" />
      </svg>
      <div class="ring-pct">${pct}%</div>
      ${overdue > 0 ? `<div class="ring-badge">${overdue}</div>` : ''}
    </div>
  `;
}

function donutSvg(dist) {
  const size = 170, stroke = 22, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const total = dist.reduce((s, d) => s + d.value, 0) || 1;
  let offset = 0;
  const segs = dist.map(d => {
    const len = (d.value / total) * c;
    const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${d.color}" stroke-width="${stroke}"
      stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" />`;
    offset += len;
    return seg;
  }).join('');
  return `
    <svg width="${size}" height="${size}" style="transform:rotate(-90deg)">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EEF0F3" stroke-width="${stroke}" />
      ${segs}
    </svg>
  `;
}

// ---- Event delegation -------------------------------------------------------
function bindEvents() {
  const app = document.getElementById('app');
  app.onclick = (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'view') { state.view = el.dataset.view; render(); }
    else if (action === 'filter') { state.filterFn = el.dataset.fn; render(); }
    else if (action === 'add-open') { state.showForm = true; render(); }
    else if (action === 'add-close' || action === 'modal-overlay') { state.showForm = false; render(); }
    else if (action === 'add-submit') {
      const form = {
        title: document.getElementById('f-title').value,
        function: document.getElementById('f-function').value,
        assignee: document.getElementById('f-assignee').value,
        priority: document.getElementById('f-priority').value,
        dueDate: document.getElementById('f-due').value,
      };
      addTask(form).then(() => { state.showForm = false; render(); });
    }
    else if (action === 'status') { setStatus(el.dataset.id, el.dataset.status); }
    else if (action === 'delete') { removeTask(el.dataset.id); }
    else if (action === 'identity-open') { state.showIdentityModal = true; render(); }
    else if (action === 'identity-cancel') { state.showIdentityModal = false; render(); }
    else if (action === 'identity-select') {
      state.identity = el.dataset.role;
      localStorage.setItem(IDENTITY_KEY, state.identity);
      state.showIdentityModal = false;
      markSeen(state.identity);
      requestNotificationPermission();
      render();
    }
    else if (action === 'notif-toggle') {
      state.showNotif = !state.showNotif;
      if (state.showNotif) markSeen(state.identity);
      render();
    }
    else if (action === 'period') { state.periodMode = el.dataset.mode; render(); }
  };
}

// ---- Boot -------------------------------------------------------------
if (initFirebase()) {
  subscribeTasks();
}
