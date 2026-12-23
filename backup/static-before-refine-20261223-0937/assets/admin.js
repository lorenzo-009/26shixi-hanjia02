(function () {
  'use strict';

  /* ------------------------------------------------------------------
     知屿学务 · 管理控制台交互层
     仅调用同源真实接口；所有统计从服务端返回的名册即时计算。
     ------------------------------------------------------------------ */

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const icon = (name, extra = '') => `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const escapeHTML = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

  const VIEW_TITLES = { overview: '学务总览', students: '学生档案', insights: '学情洞察' };
  const SCORE_GROUPS = [
    { key: 'excellent', label: '优秀', range: '90–100 分' },
    { key: 'good', label: '良好', range: '80–89 分' },
    { key: 'pass', label: '合格', range: '60–79 分' },
    { key: 'attention', label: '待提升', range: '低于 60 分' },
    { key: 'missing', label: '暂无成绩', range: '不参与均分' }
  ];

  const state = {
    admin: null,
    students: [],
    stats: null,
    loaded: false,
    loading: false,
    lastSync: null,
    view: 'overview',
    page: 1,
    pageSize: 8,
    editingId: null,
    resetId: null,
    deleteId: null,
    pending: false,
    loggingOut: false,
    lastFocus: null
  };

  const el = {
    body: document.body,
    boot: $('#adminBoot'),
    gate: $('#adminLoginView'),
    app: $('#adminApp'),
    loginForm: $('#adminLoginForm'),
    loginNotice: $('#loginNotice'),
    loginError: $('#loginFormError'),
    username: $('#adminUsername'),
    password: $('#adminPassword'),
    loginSubmit: $('#adminLoginSubmit'),
    railName: $('#railName'),
    railUsername: $('#railUsername'),
    railAvatar: $('#railAvatar'),
    railStudentCount: $('#railStudentCount'),
    logout: $('#adminLogoutBtn'),
    topbarTitle: $('#topbarTitle'),
    syncState: $('#syncState'),
    syncText: $('#syncText'),
    refresh: $('#refreshButton'),
    banner: $('#connectionBanner'),
    bannerMessage: $('#connectionMessage'),
    retry: $('#retryButton'),
    main: $('#adminMain'),
    greetingPrefix: $('#greetingPrefix'),
    todayLabel: $('#todayLabel'),
    statTotal: $('#statTotal'),
    statClasses: $('#statClasses'),
    statAverage: $('#statAverage'),
    statAttention: $('#statAttention'),
    statTotalNote: $('#statTotalNote'),
    statClassesNote: $('#statClassesNote'),
    statAverageNote: $('#statAverageNote'),
    statAttentionNote: $('#statAttentionNote'),
    overviewDistribution: $('#overviewDistribution'),
    classPulse: $('#classPulseOverview'),
    recentList: $('#recentList'),
    railLinks: $$('.rail-link'),
    panels: $$('[data-view-panel]'),
    totalBadge: $('#rosterTotalBadge'),
    resultMeta: $('#rosterResultMeta'),
    search: $('#studentSearch'),
    clearFilters: $('#clearFilters'),
    classFilter: $('#classFilter'),
    genderFilter: $('#genderFilter'),
    scoreFilter: $('#scoreFilter'),
    sortSelect: $('#sortSelect'),
    rosterLoading: $('#rosterLoading'),
    rosterEmpty: $('#rosterEmpty'),
    emptyTitle: $('#emptyTitle'),
    emptyMessage: $('#emptyMessage'),
    emptyAction: $('#emptyAction'),
    tableWrap: $('#rosterTableWrap'),
    tableBody: $('#studentTableBody'),
    rosterMobile: $('#rosterMobile'),
    footer: $('#rosterFooter'),
    pageInfo: $('#rosterPageInfo'),
    pageButtons: $('#pageButtons'),
    pagePrev: $('#pagePrev'),
    pageNext: $('#pageNext'),
    exportButton: $('#exportButton'),
    ring: $('#scoreRing'),
    insightAverage: $('#insightAverage'),
    insightBadge: $('#insightBadge'),
    insightHeadline: $('#insightHeadline'),
    insightSummary: $('#insightSummary'),
    insightRecorded: $('#insightRecorded'),
    insightExcellent: $('#insightExcellent'),
    insightPassRate: $('#insightPassRate'),
    detailDistribution: $('#detailDistribution'),
    classLeader: $('#classLeader'),
    attentionList: $('#attentionList'),
    coveragePercent: $('#coveragePercent'),
    coverageBar: $('#coverageBar'),
    coverageText: $('#coverageText'),
    classCompareBody: $('#classCompareBody'),
    editorModal: $('#studentEditorModal'),
    editorForm: $('#studentEditorForm'),
    editorEyebrow: $('#editorEyebrow'),
    editorTitle: $('#editorTitle'),
    editorSubtitle: $('#editorSubtitle'),
    editorError: $('#editorError'),
    editorStudentNo: $('#editorStudentNo'),
    editorName: $('#editorName'),
    editorGender: $('#editorGender'),
    editorClassId: $('#editorClassId'),
    editorPhone: $('#editorPhone'),
    editorScore: $('#editorScore'),
    editorPassword: $('#editorPassword'),
    editorPasswordGroup: $('#editorPasswordGroup'),
    editorPasswordEditNote: $('#editorPasswordEditNote'),
    editorSubmit: $('#editorSubmit'),
    editorSubmitLabel: $('#editorSubmit .btn-label'),
    classSuggestions: $('#classSuggestions'),
    resetModal: $('#resetPasswordModal'),
    resetForm: $('#resetPasswordForm'),
    resetSubtitle: $('#resetSubtitle'),
    resetError: $('#resetError'),
    resetTargetAvatar: $('#resetTargetAvatar'),
    resetTargetName: $('#resetTargetName'),
    resetTargetNo: $('#resetTargetNo'),
    resetPassword: $('#resetPassword'),
    resetConfirm: $('#resetConfirm'),
    resetSubmit: $('#resetSubmit'),
    deleteModal: $('#deleteStudentModal'),
    deleteTargetAvatar: $('#deleteTargetAvatar'),
    deleteTargetName: $('#deleteTargetName'),
    deleteTargetNo: $('#deleteTargetNo'),
    deleteConfirm: $('#deleteConfirmButton'),
    modals: $$('.ad-modal'),
    toastRegion: $('#toastRegion')
  };

  /* ------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------ */
  function scoreOf(student) {
    if (!student || student.score === null || student.score === undefined || student.score === '') return null;
    const value = Number(student.score);
    return Number.isFinite(value) ? value : null;
  }

  function displayScore(value) {
    if (value === null || value === undefined) return '未录入';
    return Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  }

  function decimal(value) {
    if (value === null || value === undefined) return '—';
    return Number(value).toFixed(1);
  }

  function percentText(value) {
    if (!Number.isFinite(value)) return '—';
    return Number(value.toFixed(1)) + '%';
  }

  function genderLabel(gender) {
    return Number(gender) === 1 ? '男生' : Number(gender) === 2 ? '女生' : '未填写';
  }

  function genderClass(gender) {
    return Number(gender) === 1 ? 'gender-male' : Number(gender) === 2 ? 'gender-female' : 'gender-unknown';
  }

  function classLabel(classId) {
    return classId === null || classId === undefined ? '未分班' : `${classId} 班`;
  }

  function studentInitial(student) {
    const characters = Array.from(String(student && (student.name || student.studentNo) || '学').trim());
    return characters.length ? characters[0].toUpperCase() : '学';
  }

  function avatarMarkup(student, extra = '') {
    const id = Math.abs(Number.parseInt(student && student.id, 10) || 0);
    return `<span class="student-avatar tone-${id % 6} ${extra}" aria-hidden="true">${escapeHTML(studentInitial(student))}</span>`;
  }

  function recentScoreClass(score) {
    if (score === null) return 'score-pill-empty';
    if (score >= 90) return 'score-pill-high';
    if (score >= 80) return 'score-pill-mid';
    if (score >= 60) return 'score-pill-low';
    return 'score-pill-risk';
  }

  function rowActions(student) {
    const name = escapeHTML(student.name);
    return `<button type="button" class="row-action" data-action="edit" data-id="${escapeHTML(student.id)}" title="编辑档案" aria-label="编辑 ${name} 的档案">${icon('edit')}</button>
      <button type="button" class="row-action action-key" data-action="reset" data-id="${escapeHTML(student.id)}" title="重置登录密码" aria-label="重置 ${name} 的登录密码">${icon('key')}</button>
      <button type="button" class="row-action action-delete" data-action="delete" data-id="${escapeHTML(student.id)}" title="删除档案" aria-label="删除 ${name} 的档案">${icon('trash')}</button>`;
  }

  function toast(message, type = 'success') {
    const node = document.createElement('div');
    node.className = `ad-toast is-${type}`;
    node.setAttribute('role', type === 'error' ? 'alert' : 'status');
    node.innerHTML = `<span class="toast-icon">${icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check')}</span><span class="toast-message"></span>`;
    $('.toast-message', node).textContent = message;
    el.toastRegion.appendChild(node);
    const lifetime = type === 'error' ? 5200 : 3400;
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 240);
    }, lifetime);
  }

  /* ------------------------------------------------------------------
     Same-origin API
     ------------------------------------------------------------------ */
  async function request(url, options = {}) {
    const method = options.method || 'GET';
    const init = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (options.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    try {
      const response = await fetch(url, init);
      let payload = null;
      try { payload = await response.json(); } catch (ignored) { /* non-JSON gateway error */ }
      return { ok: response.ok, status: response.status, payload, networkError: false };
    } catch (networkError) {
      return { ok: false, status: 0, payload: null, networkError: true };
    }
  }

  function messageOf(result, fallback) {
    if (result && result.payload && typeof result.payload.msg === 'string' && result.payload.msg.trim()) return result.payload.msg;
    if (result && result.networkError) return '暂时连接不上服务，请检查网络或确认后端服务正在运行。';
    return fallback;
  }

  /* ------------------------------------------------------------------
     Sign in, session check and sign out
     ------------------------------------------------------------------ */
  function setLoginNotice(message, tone = 'info') {
    el.loginNotice.hidden = !message;
    el.loginNotice.textContent = message || '';
    el.loginNotice.classList.toggle('is-success', tone === 'success');
  }

  function clearLoginFieldError(input) {
    input.removeAttribute('aria-invalid');
    const hint = $('#' + input.id + 'Hint');
    if (hint) hint.textContent = '';
    if (input.closest('.gate-field')) input.closest('.gate-field').classList.remove('is-valid');
  }

  function markLoginFieldError(input, message) {
    input.setAttribute('aria-invalid', 'true');
    const hint = $('#' + input.id + 'Hint');
    if (hint) hint.textContent = message;
    if (input.closest('.gate-field')) input.closest('.gate-field').classList.remove('is-valid');
  }

  function showLoginError(message) {
    el.loginError.hidden = !message;
    el.loginError.textContent = message || '';
  }

  function resetGateForm() {
    el.loginForm.reset();
    clearLoginFieldError(el.username);
    clearLoginFieldError(el.password);
    showLoginError('');
  }

  function setGateBusy(busy) {
    el.loginSubmit.disabled = busy;
    el.loginSubmit.classList.toggle('is-pending', busy);
    el.username.readOnly = busy;
    el.password.readOnly = busy;
    el.loginForm.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (!busy) el.loginSubmit.disabled = false;
  }

  function showGate(notice = '', tone = 'info') {
    el.boot.hidden = true;
    el.app.hidden = true;
    el.gate.hidden = false;
    el.body.classList.remove('modal-open');
    hideAllModals(false);
    resetGateForm();
    setGateBusy(false);
    setLoginNotice(notice, tone);
    window.setTimeout(() => { if (!el.gate.hidden) el.username.focus(); }, 30);
  }

  function clearSessionState() {
    state.admin = null;
    state.students = [];
    state.stats = null;
    state.loaded = false;
    state.loading = false;
    state.lastSync = null;
    state.page = 1;
    state.editingId = null;
    state.resetId = null;
    state.deleteId = null;
    state.pending = false;
    el.search.value = '';
    el.classFilter.value = '';
    el.genderFilter.value = '';
    el.scoreFilter.value = '';
    el.sortSelect.value = 'id-asc';
  }

  function sessionExpired(notice = '管理会话已失效，请重新登录后继续。') {
    clearSessionState();
    showGate(notice);
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    if (el.loginSubmit.classList.contains('is-pending')) return;
    const username = el.username.value.trim();
    const password = el.password.value;
    let firstInvalid = null;
    clearLoginFieldError(el.username);
    clearLoginFieldError(el.password);
    showLoginError('');
    setLoginNotice('');
    if (!username) {
      markLoginFieldError(el.username, '请输入管理员账号');
      firstInvalid = el.username;
    }
    if (!password) {
      markLoginFieldError(el.password, '请输入管理员密码');
      if (!firstInvalid) firstInvalid = el.password;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }
    setGateBusy(true);
    const result = await request('/api/admin/auth/login', { method: 'POST', body: { username, password } });
    if (result.ok && result.payload && result.payload.code === 200 && result.payload.data) {
      el.loginForm.reset();
      setGateBusy(false);
      enterConsole(result.payload.data);
      return;
    }
    setGateBusy(false);
    const message = result.ok ? messageOf(result, '登录未成功，请稍后再试。') : messageOf(result, '管理员账号或密码错误，请检查后重试。');
    showLoginError(message);
    markLoginFieldError(el.username, '');
    el.username.removeAttribute('aria-invalid');
    markLoginFieldError(el.password, '');
    el.password.removeAttribute('aria-invalid');
    if (result.status === 401) {
      // 仅清空密码；账号保留方便重新输入。
      el.password.value = '';
      el.username.closest('.gate-field').classList.remove('is-valid');
      el.password.closest('.gate-field').classList.remove('is-valid');
    }
    el.password.focus();
    el.password.select();
  }

  function enterConsole(admin) {
    state.admin = admin;
    state.loaded = false;
    state.loading = false;
    el.railName.textContent = admin.displayName || '系统管理员';
    el.railUsername.textContent = admin.username || 'admin';
    el.railAvatar.textContent = '管';
    el.railStudentCount.textContent = '—';
    el.boot.hidden = true;
    el.gate.hidden = true;
    el.app.hidden = false;
    el.body.classList.remove('modal-open');
    hideAllModals(false);
    resetGateForm();
    const requested = window.location.hash.replace(/^#\/?/, '');
    activateView(Object.prototype.hasOwnProperty.call(VIEW_TITLES, requested) ? requested : 'overview', false, false);
    renderGreeting();
    renderRosterLoading();
    updateSyncIndicator('loading');
    el.banner.hidden = true;
    loadStudents({ announce: false });
  }

  async function handleLogout() {
    if (state.loggingOut) return;
    state.loggingOut = true;
    el.logout.disabled = true;
    el.logout.classList.add('is-pending');
    try {
      const result = await request('/api/admin/auth/logout', { method: 'POST' });
      if (result.ok) {
        state.loggingOut = false;
        el.logout.disabled = false;
        el.logout.classList.remove('is-pending');
        clearSessionState();
        showGate('已安全退出管理后台。', 'success');
        window.history.replaceState(null, '', window.location.pathname);
      } else {
        toast(messageOf(result, '退出请求未完成，请稍后重试。'), 'error');
      }
    } finally {
      state.loggingOut = false;
      el.logout.disabled = false;
      el.logout.classList.remove('is-pending');
    }
  }

  /* ------------------------------------------------------------------
     Views and live data
     ------------------------------------------------------------------ */
  function activateView(view, updateHistory = true, moveFocus = true) {
    if (!Object.prototype.hasOwnProperty.call(VIEW_TITLES, view)) view = 'overview';
    state.view = view;
    el.panels.forEach((panel) => {
      const active = panel.dataset.viewPanel === view;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    el.railLinks.forEach((button) => {
      const active = button.dataset.view === view;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    el.topbarTitle.textContent = VIEW_TITLES[view];
    document.title = `知屿学务｜${VIEW_TITLES[view]} · 管理控制台`;
    if (updateHistory) {
      try { window.history.replaceState(null, '', '#' + view); } catch (ignored) { /* file or restricted URL */ }
    }
    if (moveFocus) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      el.main.focus({ preventScroll: true });
    }
  }

  function statsOf(list) {
    const stats = {
      total: list.length,
      classes: new Map(),
      scored: 0,
      average: null,
      excellent: 0,
      good: 0,
      pass: 0,
      attention: 0,
      missing: 0,
      passed: 0,
      male: 0,
      female: 0,
      unspecified: 0
    };
    let sum = 0;
    list.forEach((student) => {
      const value = scoreOf(student);
      const gender = Number(student.gender);
      if (gender === 1) stats.male += 1;
      else if (gender === 2) stats.female += 1;
      else stats.unspecified += 1;
      if (value === null) {
        stats.missing += 1;
      } else {
        stats.scored += 1;
        sum += value;
        if (value >= 90) stats.excellent += 1;
        else if (value >= 80) stats.good += 1;
        else if (value >= 60) stats.pass += 1;
        else stats.attention += 1;
        if (value >= 60) stats.passed += 1;
      }
      const classId = student.classId === null || student.classId === undefined ? null : Number(student.classId);
      const key = classId === null ? 'unassigned' : String(classId);
      if (!stats.classes.has(key)) {
        stats.classes.set(key, { key, classId, label: classLabel(classId), count: 0, scored: 0, passed: 0, sum: 0, average: null, highest: null, passRate: null });
      }
      const item = stats.classes.get(key);
      item.count += 1;
      if (value !== null) {
        item.scored += 1;
        item.sum += value;
        item.highest = item.highest === null ? value : Math.max(item.highest, value);
        if (value >= 60) item.passed += 1;
      }
    });
    if (stats.scored) stats.average = sum / stats.scored;
    stats.classes.forEach((item) => {
      if (item.scored) {
        item.average = item.sum / item.scored;
        item.passRate = (item.passed / item.scored) * 100;
      }
      delete item.sum;
    });
    stats.classList = Array.from(stats.classes.values()).sort((a, b) => {
      if (a.classId === null) return 1;
      if (b.classId === null) return -1;
      return a.classId - b.classId;
    });
    stats.classesCount = stats.classList.filter((item) => item.classId !== null).length;
    stats.passRate = stats.scored ? (stats.passed / stats.scored) * 100 : null;
    return stats;
  }

  async function loadStudents(options = {}) {
    if (state.loading || !state.admin) return;
    const firstLoad = !state.loaded;
    state.loading = true;
    el.refresh.disabled = true;
    el.refresh.classList.add('is-loading');
    updateSyncIndicator('loading');
    if (!firstLoad) {
      el.syncText.textContent = '正在同步…';
    }
    try {
      const result = await request('/api/admin/students');
      if (result.status === 401 || result.status === 403) {
        state.loading = false;
        sessionExpired(result.status === 403 ? '当前身份没有管理权限，请使用管理员账号登录。' : undefined);
        return;
      }
      // 后端集合接口保留原始数组契约；兼容统一 Result 包装而不改动 API。
      const roster = Array.isArray(result.payload) ? result.payload : result.payload && Array.isArray(result.payload.data) ? result.payload.data : null;
      if (!result.ok || !roster) {
        throw new Error(messageOf(result, '档案同步没有成功，请稍后再试。'));
      }
      state.students = roster;
      state.loaded = true;
      state.lastSync = new Date();
      el.banner.hidden = true;
      updateSyncIndicator('ready');
      synchronizeClassFilter();
      renderAll();
      if (options.announce) toast('已从数据库同步最新档案。');
    } catch (error) {
      const message = error && error.message ? error.message : '暂时无法同步档案，请检查连接后重试。';
      updateSyncIndicator('error');
      el.banner.hidden = false;
      el.bannerMessage.textContent = state.loaded ? `同步暂时中断，当前仍显示上次同步的档案。${message}` : `暂时无法读取学生档案。${message}`;
      if (firstLoad) {
        state.students = [];
        state.stats = statsOf([]);
        renderAll();
      }
      if (options.announce) toast(message, 'error');
    } finally {
      state.loading = false;
      el.refresh.disabled = false;
      el.refresh.classList.remove('is-loading');
    }
  }

  function updateSyncIndicator(mode) {
    el.syncState.classList.toggle('is-error', mode === 'error');
    if (mode === 'loading') el.syncText.textContent = state.loaded ? '正在同步…' : '正在读取学籍…';
    if (mode === 'error') el.syncText.textContent = state.loaded ? '同步暂时中断' : '尚未同步';
    if (mode === 'ready' && state.lastSync) {
      const time = state.lastSync.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
      el.syncText.textContent = `已同步 · ${time}`;
    }
  }

  /* ------------------------------------------------------------------
     Rendering · global overview
     ------------------------------------------------------------------ */
  function renderGreeting() {
    const now = new Date();
    const hour = now.getHours();
    el.greetingPrefix.textContent = hour < 5 ? '夜深了' : hour < 9 ? '早上好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    const date = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
    el.todayLabel.textContent = date;
  }

  function distributionMarkup(stats) {
    return SCORE_GROUPS.map((group) => {
      const count = stats[group.key === 'pass' ? 'pass' : group.key];
      const pct = stats.total ? (count / stats.total) * 100 : 0;
      return `<div class="dist-row ${group.key}">
        <div class="dist-label"><strong>${group.label}</strong><small>${group.range}</small></div>
        <div class="dist-track" role="progressbar" aria-label="${group.label}人数占比" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(1)}"><span class="dist-fill" style="width:${pct.toFixed(2)}%"></span></div>
        <div class="dist-count">${count}<small> 人</small></div><div class="dist-percent">${percentText(pct)}</div>
      </div>`;
    }).join('');
  }

  function renderAll() {
    state.stats = statsOf(state.students);
    el.railStudentCount.textContent = state.loaded ? String(state.stats.total) : '—';
    renderOverview();
    renderInsights();
    renderStudents();
  }

  function renderOverview() {
    const stats = state.stats || statsOf(state.students);
    renderGreeting();
    el.statTotal.textContent = state.loaded ? String(stats.total) : '—';
    el.statClasses.textContent = state.loaded ? String(stats.classesCount) : '—';
    el.statAverage.textContent = state.loaded ? decimal(stats.average) : '—';
    el.statAttention.textContent = state.loaded ? String(stats.attention) : '—';
    el.statTotalNote.textContent = stats.total ? `${stats.total} 份真实学籍 · 同源读取` : '等待第一位学生加入名册';
    el.statClassesNote.textContent = stats.classesCount ? `${stats.classesCount} 个班级已建立学习档案` : '按档案中的班级字段汇总';
    el.statAverageNote.textContent = stats.scored ? `基于 ${stats.scored} 份已录成绩 · 空白不计分` : '录入成绩后自动计算均分';
    el.statAttentionNote.textContent = stats.scored ? `已录成绩低于 60 分 · 含 0 分档案` : '已录成绩低于 60 分会自动列入';
    el.overviewDistribution.innerHTML = distributionMarkup(stats);

    const scoredClasses = stats.classList.filter((item) => item.average !== null).sort((a, b) => b.average - a.average || b.count - a.count || a.label.localeCompare(b.label, 'zh-CN')).slice(0, 3);
    if (scoredClasses.length) {
      el.classPulse.innerHTML = scoredClasses.map((item) => `<div class="pulse-item">
        <span class="pulse-badge">${escapeHTML(item.classId === null ? '自' : item.classId)}</span>
        <div class="pulse-copy"><strong>${escapeHTML(item.label)}</strong><small>${item.scored} 人已录成绩 · 均分由真实成绩计算</small><div class="pulse-progress"><i style="width:${Math.max(0, Math.min(100, item.average)).toFixed(1)}%"></i></div></div>
        <div class="pulse-avg"><strong>${decimal(item.average)}</strong><small>班级均分</small></div>
      </div>`).join('');
    } else {
      el.classPulse.innerHTML = `<div class="simple-empty">${icon('book')}<span>录入班级与成绩后，这里会出现各班的均分脉搏。</span></div>`;
    }

    const recent = state.students.slice().sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 5);
    if (recent.length) {
      el.recentList.innerHTML = recent.map((student) => {
        const value = scoreOf(student);
        return `<button type="button" class="recent-item" data-action="edit" data-id="${escapeHTML(student.id)}" title="编辑 ${escapeHTML(student.name)} 的档案">
          ${avatarMarkup(student)}
          <span class="recent-copy"><strong>${escapeHTML(student.name)}</strong><small>${escapeHTML(student.studentNo)} · ${escapeHTML(classLabel(student.classId))}</small></span>
          <span class="recent-score ${recentScoreClass(value)}">${value === null ? '暂未录入' : displayScore(value) + ' 分'}</span>
        </button>`;
      }).join('');
    } else {
      el.recentList.innerHTML = `<div class="simple-empty">${icon('users')}<span>${state.loading ? '正在读取学生档案…' : '名册还是空的，录入第一位学生吧。'}</span></div>`;
    }
  }

  /* ------------------------------------------------------------------
     Rendering · learning insights
     ------------------------------------------------------------------ */
  function renderInsights() {
    const stats = state.stats || statsOf(state.students);
    el.detailDistribution.innerHTML = distributionMarkup(stats);
    if (!stats.scored) {
      el.ring.style.background = 'conic-gradient(#dce4de 0deg 360deg)';
      el.insightAverage.textContent = '—';
      el.insightBadge.textContent = '等待成绩';
      el.insightBadge.classList.add('is-warm');
      el.insightHeadline.textContent = stats.total ? '还没有可以分析的成绩。' : '名册正等待第一位同学。';
      el.insightSummary.textContent = stats.total ? '录入学业成绩后，这里会出现真实的学情画像；空白成绩不会被当作 0 分。' : '录入学生与成绩后，所有真实的学习信号会在这里汇聚。';
    } else {
      const colors = { excellent: '#48ab8e', good: '#eab069', pass: '#8ba4c6', attention: '#df8971', missing: '#dce4de' };
      let cursor = 0;
      const stops = [];
      SCORE_GROUPS.forEach((group) => {
        const share = stats.total ? (stats[group.key] / stats.total) * 360 : 0;
        stops.push(`${colors[group.key]} ${cursor.toFixed(2)}deg ${(cursor + share).toFixed(2)}deg`);
        cursor += share;
      });
      el.ring.style.background = `conic-gradient(${stops.join(', ')})`;
      el.insightAverage.textContent = decimal(stats.average);
      const warm = stats.average < 80;
      el.insightBadge.classList.toggle('is-warm', warm);
      el.insightBadge.textContent = stats.average >= 90 ? '学情蓬勃' : stats.average >= 80 ? '稳步向上' : stats.average >= 60 ? '基础扎实' : '需要更多陪伴';
      el.insightHeadline.textContent = stats.attention ? `${stats.attention} 位同学正等待一次有力的托举。` : stats.excellent ? `${stats.excellent} 位同学站在了优秀的光里。` : '每一分进步，都正在被认真记录。';
      const coverage = stats.total ? (stats.scored / stats.total) * 100 : 0;
      el.insightSummary.textContent = `已录入 ${stats.scored} 份有效成绩，覆盖在册学生的 ${percentText(coverage)}。${stats.attention ? '在看见成绩的同时，也请记得看见需要帮助的人。' : '每个数字都在讲述真实的学习进程。'}`;
    }
    el.insightRecorded.textContent = String(stats.scored);
    el.insightExcellent.textContent = String(stats.excellent);
    el.insightPassRate.textContent = stats.passRate === null ? '—' : percentText(stats.passRate);

    const leader = stats.classList.filter((item) => item.average !== null).sort((a, b) => b.average - a.average || b.scored - a.scored || a.label.localeCompare(b.label, 'zh-CN'))[0];
    if (leader) {
      el.classLeader.innerHTML = `<div class="leader-main">
        <span class="leader-badge">${escapeHTML(leader.classId === null ? '自' : leader.classId)}</span>
        <div><strong>${escapeHTML(leader.label)}</strong><small>${leader.scored} 人已录成绩 · 合格率 ${percentText(leader.passRate)}</small></div>
        <div class="leader-score"><strong>${decimal(leader.average)}</strong><small>班级均分</small></div>
      </div><div class="leader-meter" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, leader.average)).toFixed(1)}%"></i></div>`;
    } else {
      el.classLeader.innerHTML = `<p class="leader-empty">等第一份成绩落笔，这里就会点亮领先的班级。</p>`;
    }

    const care = stats.classes.size || state.students.length ? state.students.filter((student) => { const value = scoreOf(student); return value !== null && value < 60; }).sort((a, b) => scoreOf(a) - scoreOf(b) || Number(a.id) - Number(b.id)) : [];
    if (care.length) {
      el.attentionList.innerHTML = care.slice(0, 3).map((student) => `<div class="attention-item">${avatarMarkup(student)}<div><strong>${escapeHTML(student.name)}</strong><small>${escapeHTML(student.studentNo)} · ${escapeHTML(classLabel(student.classId))}</small></div><strong class="attention-score">${displayScore(scoreOf(student))} 分</strong></div>`).join('') + (care.length > 3 ? `<p class="attention-more">还有 ${care.length - 3} 位同学，可在学生档案中按“待提升”查看。</p>` : '');
    } else {
      el.attentionList.innerHTML = `<div class="attention-empty">${icon('check')}<span>${stats.scored ? '当前已录成绩中，没有低于 60 分的同学。继续保持这份关注。' : '录入成绩后，我们会在这里温柔提醒。'}</span></div>`;
    }

    const coverage = stats.total ? (stats.scored / stats.total) * 100 : 0;
    el.coveragePercent.textContent = percentText(coverage);
    el.coverageBar.style.width = coverage.toFixed(2) + '%';
    el.coverageText.textContent = stats.total ? (stats.missing ? `${stats.scored} / ${stats.total} 位同学已有成绩，还有 ${stats.missing} 位待录入。` : '全部同学都已录入成绩，学情画像完整呈现。') : '名册暂无学生，暂时无法统计覆盖情况。';

    if (stats.classList.length) {
      el.classCompareBody.innerHTML = stats.classList.map((item) => `<tr>
        <td><span class="compare-class"><i>${escapeHTML(item.classId === null ? '自' : item.classId)}</i>${escapeHTML(item.label)}</span></td>
        <td>${item.count} 人</td><td>${item.scored} 人</td>
        <td>${item.average === null ? '<span class="subtle">—</span>' : `<strong class="em-score">${decimal(item.average)}</strong>`}</td>
        <td>${item.highest === null ? '<span class="subtle">—</span>' : displayScore(item.highest)}</td>
        <td>${item.passRate === null ? '<span class="subtle">—</span>' : percentText(item.passRate)}</td>
      </tr>`).join('');
    } else {
      el.classCompareBody.innerHTML = `<tr><td class="compare-empty" colspan="6">暂无可对比的班级数据。</td></tr>`;
    }
  }

  /* ------------------------------------------------------------------
     Rendering · directory, filtering, pagination
     ------------------------------------------------------------------ */
  function synchronizeClassFilter() {
    const selected = el.classFilter.value;
    const values = Array.from(new Set(state.students.map((student) => Number(student.classId)).filter((value) => Number.isFinite(value)))).sort((a, b) => a - b);
    el.classFilter.innerHTML = `<option value="">全部班级</option>${values.map((value) => `<option value="${value}">${value} 班</option>`).join('')}`;
    el.classFilter.value = values.includes(Number(selected)) && selected !== '' ? selected : '';
  }

  function currentFilters() {
    return {
      query: el.search.value.trim().toLowerCase(),
      classId: el.classFilter.value,
      gender: el.genderFilter.value,
      score: el.scoreFilter.value,
      sort: el.sortSelect.value
    };
  }

  function hasActiveFilters() {
    const filters = currentFilters();
    return Boolean(filters.query || filters.classId !== '' || filters.gender !== '' || filters.score !== '' || filters.sort !== 'id-asc');
  }

  function filteredStudents() {
    const filters = currentFilters();
    const filtered = state.students.filter((student) => {
      const haystack = [student.name, student.studentNo, student.phone].map((value) => String(value || '').toLowerCase()).join(' ');
      if (filters.query && !haystack.includes(filters.query)) return false;
      if (filters.classId !== '' && String(student.classId) !== filters.classId) return false;
      if (filters.gender === '0') { if (student.gender === 1 || student.gender === 2) return false; }
      else if (filters.gender !== '' && String(student.gender) !== filters.gender) return false;
      if (filters.score !== '') {
        const value = scoreOf(student);
        if (filters.score === 'missing' && value !== null) return false;
        if (filters.score === 'excellent' && !(value !== null && value >= 90)) return false;
        if (filters.score === 'good' && !(value !== null && value >= 80 && value < 90)) return false;
        if (filters.score === 'pass' && !(value !== null && value >= 60 && value < 80)) return false;
        if (filters.score === 'attention' && !(value !== null && value < 60)) return false;
      }
      return true;
    });
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
    const byId = (a, b) => Number(a.id) - Number(b.id);
    const sorters = {
      'id-asc': byId,
      'id-desc': (a, b) => Number(b.id) - Number(a.id),
      'name-asc': (a, b) => collator.compare(String(a.name || ''), String(b.name || '')) || byId(a, b),
      'score-desc': (a, b) => { const x = scoreOf(a), y = scoreOf(b); if (x === null && y === null) return byId(a, b); if (x === null) return 1; if (y === null) return -1; return y - x || byId(a, b); },
      'score-asc': (a, b) => { const x = scoreOf(a), y = scoreOf(b); if (x === null && y === null) return byId(a, b); if (x === null) return 1; if (y === null) return -1; return x - y || byId(a, b); }
    };
    return filtered.sort(sorters[filters.sort] || byId);
  }

  function renderRosterLoading() {
    el.totalBadge.textContent = '…';
    el.resultMeta.textContent = '正在读取真实学籍数据库…';
    el.rosterLoading.hidden = false;
    el.rosterEmpty.hidden = true;
    el.tableWrap.hidden = true;
    el.rosterMobile.hidden = true;
    el.footer.hidden = true;
    el.clearFilters.hidden = true;
    el.exportButton.disabled = true;
  }

  function tableRowMarkup(student) {
    const value = scoreOf(student);
    const phone = student.phone ? escapeHTML(student.phone) : '未填写';
    const scoreClass = value === null ? 'is-empty' : value >= 80 ? 'is-high' : value >= 60 ? 'is-low' : 'is-risk';
    const width = value === null ? 0 : Math.max(0, Math.min(100, value));
    const hasPassword = Boolean(student.hasPassword);
    return `<tr>
      <td><div class="student-identity">${avatarMarkup(student)}<div class="student-copy"><strong title="${escapeHTML(student.name)}">${escapeHTML(student.name)}</strong><small title="${escapeHTML(student.studentNo)}">${escapeHTML(student.studentNo)}</small></div></div></td>
      <td><span class="gender-badge ${genderClass(student.gender)}"><i></i>${genderLabel(student.gender)}</span></td>
      <td><span class="class-chip ${student.classId === null || student.classId === undefined ? 'is-empty' : ''}">${escapeHTML(classLabel(student.classId))}</span></td>
      <td><span class="phone-text ${student.phone ? '' : 'is-empty'}">${phone}</span></td>
      <td><div class="table-score ${scoreClass}"><strong>${displayScore(value)}</strong><div class="mini-score-track" aria-hidden="true"><i style="width:${width}%"></i></div></div></td>
      <td><span class="login-status ${hasPassword ? 'login-ready' : 'login-waiting'}">${icon(hasPassword ? 'shield' : 'key')}${hasPassword ? '已设密码' : '待设密码'}</span></td>
      <td><div class="row-actions">${rowActions(student)}</div></td>
    </tr>`;
  }

  function mobileCardMarkup(student) {
    const value = scoreOf(student);
    const phone = student.phone ? escapeHTML(student.phone) : '未填写联系电话';
    const scoreClass = value === null ? 'is-empty' : value >= 80 ? 'is-high' : value >= 60 ? 'is-low' : 'is-risk';
    const width = value === null ? 0 : Math.max(0, Math.min(100, value));
    const hasPassword = Boolean(student.hasPassword);
    return `<article class="student-card">
      <div class="student-card-head">${avatarMarkup(student)}<div class="student-copy"><strong title="${escapeHTML(student.name)}">${escapeHTML(student.name)}</strong><small>学号 · ${escapeHTML(student.studentNo)}</small></div><span class="login-status ${hasPassword ? 'login-ready' : 'login-waiting'}">${icon(hasPassword ? 'shield' : 'key')}${hasPassword ? '已设密码' : '待设密码'}</span></div>
      <div class="student-card-meta"><span class="gender-badge ${genderClass(student.gender)}"><i></i>${genderLabel(student.gender)}</span><span class="class-chip ${student.classId === null || student.classId === undefined ? 'is-empty' : ''}">${escapeHTML(classLabel(student.classId))}</span></div>
      <div class="student-card-phone">${icon('phone')}<span>${phone}</span></div>
      <div class="student-card-score"><span>学业成绩</span><strong class="${scoreClass}">${displayScore(value)}${value === null ? '' : ' 分'}</strong><div class="mini-score-track" aria-hidden="true"><i style="width:${width}%"></i></div></div>
      <div class="student-card-actions"><span>档案 #${escapeHTML(student.id)}</span><div class="card-action-group">${rowActions(student)}</div></div>
    </article>`;
  }

  function renderStudents() {
    if (!state.loaded) {
      renderRosterLoading();
      return;
    }
    const filtersActive = hasActiveFilters();
    const filtered = filteredStudents();
    const total = state.students.length;
    el.clearFilters.hidden = !filtersActive;
    el.totalBadge.textContent = String(total);
    el.resultMeta.textContent = filtersActive ? `找到 ${filtered.length} 位学生 · 名册共 ${total} 位在册` : `共 ${total} 位学生 · 一张清晰、完整的成长名册`;
    el.rosterLoading.hidden = true;
    el.exportButton.disabled = filtered.length === 0;
    if (!filtered.length) {
      el.tableBody.innerHTML = '';
      el.rosterMobile.innerHTML = '';
      el.tableWrap.hidden = true;
      el.rosterMobile.hidden = true;
      el.footer.hidden = true;
      el.rosterEmpty.hidden = false;
      if (!total) {
        el.emptyTitle.textContent = '名册还是空的';
        el.emptyMessage.textContent = '录入第一位学生，让一个真实的名字在这里开始积累成长。';
        el.emptyAction.textContent = '录入第一位学生';
        el.emptyAction.dataset.mode = 'create';
      } else {
        el.emptyTitle.textContent = '没有找到符合条件的学生';
        el.emptyMessage.textContent = '换一个关键词，或放宽筛选条件再试试。';
        el.emptyAction.textContent = '清空全部筛选';
        el.emptyAction.dataset.mode = 'clear';
      }
      return;
    }
    const pages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * state.pageSize;
    const visible = filtered.slice(start, start + state.pageSize);
    el.emptyAction.dataset.mode = 'clear';
    el.rosterEmpty.hidden = true;
    el.tableWrap.hidden = false;
    el.rosterMobile.hidden = false;
    el.footer.hidden = false;
    el.tableBody.innerHTML = visible.map(tableRowMarkup).join('');
    el.rosterMobile.innerHTML = visible.map(mobileCardMarkup).join('');
    el.pageInfo.innerHTML = `显示第 <strong>${start + 1}–${Math.min(start + state.pageSize, filtered.length)}</strong> 条，共 <strong>${filtered.length}</strong> 条${filtersActive ? `（全部 ${total} 条）` : ''}`;
    el.pageButtons.innerHTML = Array.from({ length: pages }, (_, index) => `<button type="button" class="page-number ${index + 1 === state.page ? 'is-current' : ''}" data-page="${index + 1}" ${index + 1 === state.page ? 'aria-current="page"' : ''} aria-label="第 ${index + 1} 页">${index + 1}</button>`).join('');
    el.pagePrev.disabled = state.page <= 1;
    el.pageNext.disabled = state.page >= pages;
  }

  function resetFiltersAndPage() {
    el.search.value = '';
    el.genderFilter.value = '';
    el.scoreFilter.value = '';
    if (el.classFilter.querySelector(`option[value="${el.classFilter.value}"]`)) el.classFilter.value = '';
    el.sortSelect.value = 'id-asc';
    state.page = 1;
    renderStudents();
  }

  function exportCurrentResults() {
    const records = filteredStudents();
    if (!records.length) {
      toast('当前筛选结果为空，没有可导出的档案。', 'info');
      return;
    }
    const safeCell = (value) => {
      let text = value === null || value === undefined ? '' : String(value);
      if (/^[=+\-@]/.test(text)) text = "'" + text;
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const rows = [['学号', '姓名', '性别', '班级', '联系电话', '学业成绩', '登录状态']];
    records.forEach((student) => {
      const value = scoreOf(student);
      rows.push([student.studentNo, student.name, genderLabel(student.gender), classLabel(student.classId), student.phone || '', value === null ? '' : displayScore(value), student.hasPassword ? '已设登录密码' : '未设登录密码']);
    });
    const csv = '\ufeff' + rows.map((row) => row.map(safeCell).join(',')).join('\r\n') + '\r\n';
    const stamp = new Date().toLocaleString('sv-SE', { hour12: false }).replace(/[-: ]/g, '');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `知屿学务-学生档案-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    toast(`已导出当前结果，共 ${records.length} 份真实档案。`);
  }

  /* ------------------------------------------------------------------
     Modal infrastructure
     ------------------------------------------------------------------ */
  function activeModal() {
    return el.modals.find((modal) => !modal.hidden) || null;
  }

  function hideAllModals(restoreFocus = true) {
    el.modals.forEach((modal) => { modal.hidden = true; });
    el.body.classList.remove('modal-open');
    if (restoreFocus && state.lastFocus && typeof state.lastFocus.focus === 'function' && document.contains(state.lastFocus)) {
      state.lastFocus.focus({ preventScroll: true });
    }
    state.lastFocus = null;
  }

  function showModal(modal, focusSelector) {
    hideAllModals(false);
    state.lastFocus = document.activeElement;
    modal.hidden = false;
    el.body.classList.add('modal-open');
    // Hidden nodes become focusable as soon as the dialog is unhidden. Focus
    // synchronously so a delayed callback cannot take focus away from a field
    // the user (or an automated assistive tool) has already started editing.
    const target = focusSelector ? $(focusSelector, modal) : null;
    const fallback = $('input:not([type="hidden"]):not([readonly]), button:not([disabled])', modal);
    const dialog = $('.ad-dialog', modal);
    const focusTarget = target || fallback || dialog;
    if (focusTarget) {
      if (!focusTarget.hasAttribute('tabindex') && focusTarget === dialog) focusTarget.setAttribute('tabindex', '-1');
      focusTarget.focus({ preventScroll: true });
    }
  }

  function closeModalFromEvent(event) {
    if (state.pending) return;
    if (event.target.closest('[data-close-modal]')) hideAllModals(true);
  }

  function setFormAlert(node, message) {
    node.hidden = !message;
    const text = $('span:last-child', node);
    if (text) text.textContent = message || '';
  }

  function setButtonBusy(button, busy) {
    button.disabled = busy;
    button.classList.toggle('is-pending', busy);
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  /* ------------------------------------------------------------------
     Create / edit student
     ------------------------------------------------------------------ */
  function clearEditorErrors() {
    setFormAlert(el.editorError, '');
    $$('[aria-invalid]', el.editorForm).forEach((input) => input.removeAttribute('aria-invalid'));
    el.editorForm.removeAttribute('aria-busy');
  }

  function markEditorField(input, message) {
    input.setAttribute('aria-invalid', 'true');
    if (message) {
      setFormAlert(el.editorError, message);
      input.focus();
      input.select && input.select();
    }
  }

  function openEditor(id) {
    clearEditorErrors();
    let student = null;
    if (id !== null && id !== undefined) {
      student = state.students.find((item) => String(item.id) === String(id));
      if (!student) {
        toast('这份学生档案已不在最新名册中，请刷新后重试。', 'error');
        return;
      }
    }
    state.editingId = student ? student.id : null;
    const editing = Boolean(student);
    el.editorForm.reset();
    el.editorEyebrow.textContent = editing ? 'EDIT STUDENT' : 'NEW STUDENT';
    el.editorTitle.textContent = editing ? '编辑学生档案' : '录入新学生';
    el.editorSubtitle.textContent = editing ? '让每一处信息保持准确，也保留学生已有的登录密码。' : '填写学籍信息，让一个新名字加入真实的名册。';
    el.editorSubmitLabel.textContent = editing ? '保存档案修改' : '保存并录入名册';
    el.editorPasswordGroup.hidden = editing;
    el.editorPasswordEditNote.hidden = !editing;
    el.editorStudentNo.value = editing ? student.studentNo || '' : '';
    el.editorName.value = editing ? student.name || '' : '';
    el.editorGender.value = editing && Number(student.gender) === 2 ? '2' : '1';
    el.editorClassId.value = editing && student.classId !== null && student.classId !== undefined ? String(student.classId) : '';
    el.editorPhone.value = editing ? student.phone || '' : '';
    el.editorScore.value = editing && scoreOf(student) !== null ? String(scoreOf(student)) : '';
    el.editorPassword.value = '';
    const classes = Array.from(new Set(state.students.map((item) => Number(item.classId)).filter((value) => Number.isFinite(value)))).sort((a, b) => a - b);
    el.classSuggestions.innerHTML = classes.map((value) => `<option value="${value}">${value} 班</option>`).join('');
    showModal(el.editorModal, '#editorStudentNo');
  }

  function collectEditorPayload() {
    const rawScore = el.editorScore.value.trim();
    const rawPhone = el.editorPhone.value.trim();
    const rawClass = el.editorClassId.value.trim();
    const payload = {
      studentNo: el.editorStudentNo.value.trim(),
      name: el.editorName.value.trim(),
      gender: Number(el.editorGender.value),
      classId: rawClass === '' ? NaN : Number(rawClass),
      phone: rawPhone || null,
      score: rawScore === '' ? null : Number(rawScore)
    };
    if (state.editingId === null) {
      const password = el.editorPassword.value;
      if (password !== '') payload.password = password;
    }
    return payload;
  }

  function validateEditorPayload(payload) {
    const fail = (field, message) => ({ field, message });
    if (!payload.studentNo) return fail(el.editorStudentNo, '请输入学生学号。');
    if (payload.studentNo.length > 32) return fail(el.editorStudentNo, '学号最多 32 个字符。');
    if (!payload.name) return fail(el.editorName, '请输入学生姓名。');
    if (payload.name.length > 64) return fail(el.editorName, '姓名最多 64 个字符。');
    if (![1, 2].includes(payload.gender)) return fail(el.editorGender, '请选择学生性别。');
    if (!Number.isInteger(payload.classId) || payload.classId < 1 || payload.classId > 9999) return fail(el.editorClassId, '班级编号须为 1–9999 的整数。');
    if (payload.phone !== null && !/^[0-9+][0-9 +-]{4,19}$/.test(payload.phone)) return fail(el.editorPhone, '联系电话须为 5–20 位，可使用数字、空格、加号或连字符。');
    if (payload.score !== null && (!Number.isFinite(payload.score) || payload.score < 0 || payload.score > 100)) return fail(el.editorScore, '学业成绩须在 0–100 之间，或留空表示暂未录入。');
    if (payload.password !== undefined) {
      if (payload.password.length < 8 || payload.password.length > 64) return fail(el.editorPassword, '初始密码须为 8–64 位；不设置登录密码时请留空。');
      if (payload.password.trim() === '') return fail(el.editorPassword, '密码不能全部为空格。');
    }
    return null;
  }

  function markEditorServerField(message) {
    if (message.includes('学号')) return el.editorStudentNo;
    if (message.includes('联系') || message.includes('电话')) return el.editorPhone;
    if (message.includes('密码')) return el.editorPassword;
    if (message.includes('姓名')) return el.editorName;
    if (message.includes('班级')) return el.editorClassId;
    if (message.includes('成绩')) return el.editorScore;
    return null;
  }

  async function submitEditor(event) {
    event.preventDefault();
    if (state.pending) return;
    clearEditorErrors();
    const payload = collectEditorPayload();
    const problem = validateEditorPayload(payload);
    if (problem) {
      markEditorField(problem.field, problem.message);
      return;
    }
    const editing = state.editingId !== null;
    state.pending = true;
    setButtonBusy(el.editorSubmit, true);
    el.editorForm.setAttribute('aria-busy', 'true');
    const result = await request(editing ? `/api/admin/students/${encodeURIComponent(state.editingId)}` : '/api/admin/students', { method: editing ? 'PUT' : 'POST', body: payload });
    state.pending = false;
    setButtonBusy(el.editorSubmit, false);
    if (result.ok && result.payload) {
      hideAllModals(false);
      toast(result.payload.msg || (editing ? '学生档案已更新。' : '学生档案已创建。'));
      if (state.view === 'overview') renderOverview();
      await loadStudents();
      return;
    }
    if (result.status === 401 || result.status === 403) {
      sessionExpired(result.status === 403 ? '当前身份没有管理权限，请使用管理员账号登录。' : undefined);
      return;
    }
    const message = messageOf(result, '保存没有成功，请检查填写内容后重试。');
    setFormAlert(el.editorError, message);
    const field = markEditorServerField(message);
    if (field && field !== el.editorPassword) field.setAttribute('aria-invalid', 'true');
    if (field && field.offsetParent !== null) { field.focus(); field.select && field.select(); }
  }

  /* ------------------------------------------------------------------
     Reset student password
     ------------------------------------------------------------------ */
  function clearResetErrors() {
    setFormAlert(el.resetError, '');
    el.resetPassword.removeAttribute('aria-invalid');
    el.resetConfirm.removeAttribute('aria-invalid');
    el.resetForm.setAttribute('aria-busy', 'false');
  }

  function openReset(id) {
    const student = state.students.find((item) => String(item.id) === String(id));
    if (!student) {
      toast('这份学生档案已不在最新名册中，请刷新后重试。', 'error');
      return;
    }
    state.resetId = student.id;
    el.resetForm.reset();
    clearResetErrors();
    el.resetSubtitle.textContent = `为 ${student.name} 设置一个新的登录密码。`;
    el.resetTargetName.textContent = student.name;
    el.resetTargetNo.textContent = `学号 ${student.studentNo} · ${classLabel(student.classId)}`;
    el.resetTargetAvatar.textContent = studentInitial(student);
    el.resetTargetAvatar.className = `student-avatar tone-${Math.abs(Number(student.id) || 0) % 6}`;
    showModal(el.resetModal, '#resetPassword');
  }

  async function submitReset(event) {
    event.preventDefault();
    if (state.pending) return;
    clearResetErrors();
    const password = el.resetPassword.value;
    const confirmation = el.resetConfirm.value;
    if (password.length < 8 || password.length > 64) {
      el.resetPassword.setAttribute('aria-invalid', 'true');
      setFormAlert(el.resetError, '新密码须为 8–64 位。');
      el.resetPassword.focus();
      return;
    }
    if (password.trim() === '') {
      el.resetPassword.setAttribute('aria-invalid', 'true');
      setFormAlert(el.resetError, '密码不能全部为空格。');
      el.resetPassword.focus();
      return;
    }
    if (confirmation !== password) {
      el.resetConfirm.setAttribute('aria-invalid', 'true');
      setFormAlert(el.resetError, '两次输入的新密码不一致，请重新确认。');
      el.resetConfirm.focus();
      el.resetConfirm.select();
      return;
    }
    state.pending = true;
    setButtonBusy(el.resetSubmit, true);
    el.resetForm.setAttribute('aria-busy', 'true');
    const result = await request(`/api/admin/students/${encodeURIComponent(state.resetId)}/password`, { method: 'PUT', body: { password } });
    state.pending = false;
    setButtonBusy(el.resetSubmit, false);
    if (result.ok && result.payload) {
      hideAllModals(false);
      toast(result.payload.msg || '学生登录密码已重置。');
      await loadStudents();
      return;
    }
    if (result.status === 401 || result.status === 403) { sessionExpired(result.status === 403 ? '当前身份没有管理权限，请使用管理员账号登录。' : undefined); return; }
    const message = messageOf(result, '密码重置没有成功，请稍后重试。');
    setFormAlert(el.resetError, message);
    if (message.includes('密码')) { el.resetPassword.setAttribute('aria-invalid', 'true'); el.resetPassword.focus(); }
  }

  /* ------------------------------------------------------------------
     Delete a student record
     ------------------------------------------------------------------ */
  function openDelete(id) {
    const student = state.students.find((item) => String(item.id) === String(id));
    if (!student) {
      toast('这份学生档案已不在最新名册中，请刷新后重试。', 'error');
      return;
    }
    state.deleteId = student.id;
    el.deleteTargetName.textContent = student.name;
    el.deleteTargetNo.textContent = `学号 ${student.studentNo} · ${classLabel(student.classId)}`;
    el.deleteTargetAvatar.textContent = studentInitial(student);
    el.deleteTargetAvatar.className = `student-avatar tone-${Math.abs(Number(student.id) || 0) % 6}`;
    showModal(el.deleteModal, '.dialog-footer .ad-btn-quiet');
  }

  async function confirmDelete() {
    if (state.pending || state.deleteId === null) return;
    state.pending = true;
    setButtonBusy(el.deleteConfirm, true);
    const result = await request(`/api/admin/students/${encodeURIComponent(state.deleteId)}`, { method: 'DELETE' });
    state.pending = false;
    setButtonBusy(el.deleteConfirm, false);
    if (result.ok && result.payload) {
      hideAllModals(false);
      toast(result.payload.msg || '学生档案已删除。');
      await loadStudents();
      return;
    }
    if (result.status === 401 || result.status === 403) { sessionExpired(result.status === 403 ? '当前身份没有管理权限，请使用管理员账号登录。' : undefined); return; }
    if (result.status === 404) {
      hideAllModals(false);
      toast(messageOf(result, '这份档案已经不存在。'), 'info');
      await loadStudents();
      return;
    }
    toast(messageOf(result, '删除没有成功，请稍后重试。'), 'error');
  }

  /* ------------------------------------------------------------------
     Event wiring
     ------------------------------------------------------------------ */
  function bindEvents() {
    el.loginForm.addEventListener('submit', handleLoginSubmit);
    el.username.addEventListener('input', () => {
      clearLoginFieldError(el.username);
      showLoginError('');
    });
    el.username.addEventListener('blur', () => {
      const field = el.username.closest('.gate-field');
      if (field) field.classList.toggle('is-valid', Boolean(el.username.value.trim()) && !el.username.readOnly);
    });
    el.password.addEventListener('input', () => {
      clearLoginFieldError(el.password);
      showLoginError('');
      const field = el.password.closest('.gate-field');
      if (field) field.classList.toggle('is-valid', el.password.value.length > 0 && !el.password.readOnly);
    });
    el.logout.addEventListener('click', handleLogout);
    el.refresh.addEventListener('click', () => loadStudents({ announce: true }));
    el.retry.addEventListener('click', () => loadStudents({ announce: true }));
    el.railLinks.forEach((button) => button.addEventListener('click', () => activateView(button.dataset.view)));
    document.addEventListener('click', (event) => {
      const jump = event.target.closest('[data-view-jump]');
      if (jump) { activateView(jump.dataset.viewJump); return; }
      const action = event.target.closest('[data-action]');
      if (action) {
        if (action.dataset.action === 'create') openEditor(null);
        if (action.dataset.action === 'edit') openEditor(action.dataset.id);
        if (action.dataset.action === 'reset') openReset(action.dataset.id);
        if (action.dataset.action === 'delete') openDelete(action.dataset.id);
      }
    });
    window.addEventListener('hashchange', () => {
      if (!state.admin) return;
      const requested = window.location.hash.replace(/^#\/?/, '');
      if (Object.prototype.hasOwnProperty.call(VIEW_TITLES, requested) && requested !== state.view) activateView(requested, false, false);
    });

    let searchFrame = null;
    el.search.addEventListener('input', () => {
      window.clearTimeout(searchFrame);
      searchFrame = window.setTimeout(() => { state.page = 1; renderStudents(); }, 85);
    });
    [el.classFilter, el.genderFilter, el.scoreFilter, el.sortSelect].forEach((select) => select.addEventListener('change', () => { state.page = 1; renderStudents(); }));
    el.clearFilters.addEventListener('click', resetFiltersAndPage);
    el.emptyAction.addEventListener('click', () => {
      if (el.emptyAction.dataset.mode === 'create') openEditor(null); else resetFiltersAndPage();
    });
    el.pageButtons.addEventListener('click', (event) => {
      const button = event.target.closest('[data-page]');
      if (!button) return;
      state.page = Number(button.dataset.page);
      renderStudents();
      const card = $('.directory-card');
      const top = card.getBoundingClientRect().top + window.scrollY - 16;
      if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
      const current = $('.page-number.is-current', el.pageButtons);
      if (current) current.focus({ preventScroll: true });
    });
    el.pagePrev.addEventListener('click', () => { if (state.page > 1) { state.page -= 1; renderStudents(); } });
    el.pageNext.addEventListener('click', () => { state.page += 1; renderStudents(); });
    el.exportButton.addEventListener('click', exportCurrentResults);

    el.editorForm.addEventListener('submit', submitEditor);
    el.resetForm.addEventListener('submit', submitReset);
    el.deleteConfirm.addEventListener('click', confirmDelete);
    $$('input, select', el.editorForm).forEach((field) => field.addEventListener('input', () => { field.removeAttribute('aria-invalid'); setFormAlert(el.editorError, ''); }));
    [el.resetPassword, el.resetConfirm].forEach((field) => field.addEventListener('input', () => { field.removeAttribute('aria-invalid'); setFormAlert(el.resetError, ''); }));
    el.modals.forEach((modal) => modal.addEventListener('click', closeModalFromEvent));
    document.addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-toggle-password]');
      if (!toggle) return;
      const field = document.getElementById(toggle.dataset.togglePassword);
      if (!field) return;
      const showing = field.type === 'text';
      field.type = showing ? 'password' : 'text';
      toggle.setAttribute('aria-pressed', showing ? 'false' : 'true');
      const label = toggle.getAttribute('aria-label') || '';
      if (label.includes('显示')) toggle.setAttribute('aria-label', label.replace('显示', showing ? '显示' : '隐藏'));
      else if (label.includes('隐藏')) toggle.setAttribute('aria-label', label.replace('隐藏', showing ? '显示' : '隐藏'));
      const use = $('use', toggle);
      if (use) use.setAttribute('href', showing ? '#i-eye' : '#i-eye-off');
    });
    document.addEventListener('keydown', (event) => {
      const modal = activeModal();
      if (!modal) return;
      if (event.key === 'Escape') {
        if (!state.pending) { event.preventDefault(); hideAllModals(true); }
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = $$('button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), a[href]', modal).filter((node) => node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  async function initialize() {
    bindEvents();
    clearLoginFieldError(el.username);
    clearLoginFieldError(el.password);
    renderGreeting();
    const result = await request('/api/admin/auth/me');
    if (result.ok && result.payload && result.payload.code === 200 && result.payload.data && result.payload.data.role === 'ADMIN') {
      enterConsole(result.payload.data);
      return;
    }
    if (result.status === 403) showGate('当前登录的是学生身份，请使用管理员账号进入管理控制台。', 'info');
    else if (result.networkError) showGate('暂时连接不上服务，请确认后端已启动后再登录。', 'info');
    else showGate('');
  }

  initialize();
})();
