(() => {
  "use strict";

  const PROFILE_KEY = "zhiyu.profile";
  const STUDENTS_API = "/api/students";
  const LOGOUT_API = "/api/auth/logout";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const AVATAR_PALETTES = 4;
  const $ = (id) => document.getElementById(id);

  const el = {
    profileAvatar: $("profileAvatar"),
    profileGreeting: $("profileGreeting"),
    profileName: $("profileName"),
    profileMeta: $("profileMeta"),
    greetingPrefix: $("greetingPrefix"),
    greetingName: $("greetingName"),
    todayText: $("todayText"),
    railCount: $("railCount"),
    syncChip: $("syncChip"),
    syncLabel: $("syncLabel"),
    refreshBtn: $("refreshBtn"),
    pageNotice: $("pageNotice"),
    pageNoticeText: $("pageNoticeText"),
    logoutBtn: $("logoutBtn"),
    logoutLabel: $("logoutLabel"),
    statTotal: $("statTotal"),
    statClasses: $("statClasses"),
    statAverage: $("statAverage"),
    statExcellent: $("statExcellent"),
    rosterSummary: $("rosterSummary"),
    searchInput: $("searchInput"),
    classFilter: $("classFilter"),
    genderFilter: $("genderFilter"),
    scoreFilter: $("scoreFilter"),
    sortSelect: $("sortSelect"),
    clearFilters: $("clearFilters"),
    exportBtn: $("exportBtn"),
    exportLabel: $("exportLabel"),
    tableSkeleton: $("tableSkeleton"),
    tableShell: $("tableShell"),
    rosterBody: $("rosterBody"),
    emptyState: $("emptyState"),
    emptyTitle: $("emptyTitle"),
    emptyText: $("emptyText"),
    emptyReset: $("emptyReset"),
    errorState: $("errorState"),
    errorMessage: $("errorMessage"),
    retryBtn: $("retryBtn"),
    classList: $("classList"),
    classPillText: $("classPillText"),
    dialog: $("studentDialog"),
    dialogAvatar: $("dialogAvatar"),
    dialogName: $("dialogName"),
    dialogSubtitle: $("dialogSubtitle"),
    dialogClose: $("dialogClose"),
    dialogDone: $("dialogDone"),
    dialogLevel: $("dialogLevel"),
    dialogScore: $("dialogScore"),
    dialogScoreTrack: $("dialogScoreTrack"),
    dialogScoreFill: $("dialogScoreFill"),
    dialogSummary: $("dialogSummary"),
    dialogStudentNo: $("dialogStudentNo"),
    dialogFullName: $("dialogFullName"),
    dialogGender: $("dialogGender"),
    dialogClass: $("dialogClass"),
    dialogPhone: $("dialogPhone"),
    dialogRecordId: $("dialogRecordId")
  };

  const state = {
    all: [],
    view: [],
    loaded: false,
    loading: false,
    redirecting: false,
    loggingOut: false,
    controller: null,
    lastLoadedAt: null,
    dialogStudent: null
  };

  const quantityFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
  const oneDecimalFormat = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const scoreFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
  const nameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

  const TIERS = {
    excellent: { label: "优秀", range: "90 分及以上", note: "成绩达到 90 分及以上，属于优秀分段。" },
    good: { label: "良好", range: "80–89 分", note: "成绩在 80–89 分之间，属于良好分段。" },
    pass: { label: "合格", range: "60–79 分", note: "成绩在 60–79 分之间，属于合格分段。" },
    needs: { label: "待提升", range: "60 分以下", note: "成绩低于 60 分，属于待提升分段。" },
    missing: { label: "暂无成绩", range: "尚未录入", note: "当前名册里尚未录入这位学生的成绩，因此不参与均分和分段统计。" }
  };

  function node(tag, className, textValue) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (textValue !== undefined) item.textContent = textValue;
    return item;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", `#i-${name}`);
    svg.appendChild(use);
    return svg;
  }

  function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function safeString(value) {
    return value === null || value === undefined ? "" : String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  }

  function normalizeStudent(raw) {
    if (!raw || typeof raw !== "object" || raw.id === null || raw.id === undefined) return null;
    const studentNo = safeString(raw.studentNo);
    const name = safeString(raw.name) || studentNo || "未命名学生";
    const rawGender = numberOrNull(raw.gender);
    const rawClass = numberOrNull(raw.classId);
    const rawScore = numberOrNull(raw.score);
    return {
      id: raw.id,
      studentNo,
      name,
      gender: rawGender === null ? null : Math.trunc(rawGender),
      classId: rawClass === null ? null : Math.trunc(rawClass),
      phone: safeString(raw.phone),
      score: rawScore
    };
  }

  function genderInfo(gender) {
    if (gender === 1) return { key: "1", tone: "male", label: "男生", short: "男", long: "男生" };
    if (gender === 2) return { key: "2", tone: "female", label: "女生", short: "女", long: "女生" };
    return { key: "other", tone: "other", label: "其他 / 未注明", short: "其他", long: "其他 / 未注明" };
  }

  function classKeyOf(student) {
    return student.classId === null ? "__unassigned__" : String(student.classId);
  }

  function classLabel(student) {
    return student.classId === null ? "未分班" : `${student.classId} 班`;
  }

  function scoreTier(score) {
    if (score === null) return "missing";
    if (score >= 90) return "excellent";
    if (score >= 80) return "good";
    if (score >= 60) return "pass";
    return "needs";
  }

  function formatScore(score, formatter = scoreFormat) {
    return score === null ? "—" : formatter.format(score);
  }

  function percentText(part, total) {
    if (!total) return "0%";
    return `${Number(((part / total) * 100).toFixed(1))}%`;
  }

  function clampPercent(value) {
    return Math.max(0, Math.min(100, value));
  }

  function average(scores) {
    if (!scores.length) return null;
    return scores.reduce((total, score) => total + score, 0) / scores.length;
  }

  function avatarPalette(student) {
    const numericId = Number(student.id);
    if (Number.isFinite(numericId)) return Math.abs(Math.trunc(numericId)) % AVATAR_PALETTES;
    let hash = 0;
    for (const character of String(student.id)) hash = (hash * 31 + character.codePointAt(0)) >>> 0;
    return hash % AVATAR_PALETTES;
  }

  function avatarText(name) {
    return Array.from(name)[0] || "知";
  }

  function clockText(date) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function greetingFor(hour) {
    if (hour >= 5 && hour < 11) return "早上好";
    if (hour >= 11 && hour < 14) return "中午好";
    if (hour >= 14 && hour < 18) return "下午好";
    if (hour >= 18 && hour < 23) return "晚上好";
    return "夜深了";
  }

  function readProfile() {
    try {
      const value = JSON.parse(window.sessionStorage.getItem(PROFILE_KEY) || "null");
      return value && typeof value === "object" ? value : null;
    } catch (_) {
      return null;
    }
  }

  function displayIdentity() {
    const now = new Date();
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    el.todayText.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;
    el.todayText.dateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const profile = readProfile();
    const name = safeString(profile && (profile.name || profile.studentNo));
    const greeting = greetingFor(now.getHours());
    if (name) {
      el.profileAvatar.textContent = avatarText(name);
      el.profileGreeting.textContent = `${greeting}，欢迎回来`;
      el.profileName.textContent = name;
      el.profileMeta.textContent = profile.studentNo ? `学号 ${profile.studentNo}` : "通过本人账号登录";
      el.greetingPrefix.textContent = `${greeting}，`;
      el.greetingName.textContent = `${name}。`;
    } else {
      el.profileAvatar.textContent = "知";
      el.profileGreeting.textContent = "欢迎来到学务台";
      el.profileName.textContent = "同学，你好";
      el.profileMeta.textContent = "正在核验你的登录状态";
      el.greetingPrefix.textContent = `${greeting}，`;
      el.greetingName.textContent = "同学。";
    }
  }

  function setSync(tone, message) {
    el.syncChip.classList.toggle("is-loading", tone === "loading");
    el.syncChip.classList.toggle("is-error", tone === "error");
    el.syncLabel.textContent = message;
  }

  function showNotice(message) {
    el.pageNoticeText.textContent = message;
    el.pageNotice.hidden = false;
  }

  function clearNotice() {
    el.pageNotice.hidden = true;
    el.pageNoticeText.textContent = "";
  }

  function setLoadingUI(loading) {
    state.loading = loading;
    el.refreshBtn.disabled = loading;
    el.refreshBtn.classList.toggle("is-spinning", loading);
    el.refreshBtn.setAttribute("aria-busy", String(loading));
    if (loading) setSync("loading", "正在同步名册…");
    updateExportAvailability();
  }

  function renderOverview(students) {
    const total = students.length;
    const classes = new Set();
    const scores = [];
    students.forEach((student) => {
      if (student.classId !== null) classes.add(student.classId);
      if (student.score !== null) scores.push(student.score);
    });
    const mean = average(scores);
    const excellentCount = scores.filter((score) => score >= 90).length;
    el.statTotal.textContent = quantityFormat.format(total);
    el.statClasses.textContent = quantityFormat.format(classes.size);
    el.statAverage.textContent = mean === null ? "—" : oneDecimalFormat.format(mean);
    el.statExcellent.textContent = scores.length ? `${Number(((excellentCount / scores.length) * 100).toFixed(1))}` : "—";
    el.railCount.textContent = quantityFormat.format(total);
  }

  function activeFilters() {
    return {
      query: el.searchInput.value.trim(),
      classKey: el.classFilter.value,
      gender: el.genderFilter.value,
      tier: el.scoreFilter.value,
      sort: el.sortSelect.value
    };
  }

  function hasActiveFilters(filters) {
    return Boolean(filters.query || filters.classKey || filters.gender || filters.tier || (filters.sort && filters.sort !== "default"));
  }

  function compareSearchText(value) {
    return String(value).normalize("NFKC").toLowerCase();
  }

  function compareScores(a, b, direction) {
    if (a.score === null && b.score === null) return 0;
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    if (a.score !== b.score) return (a.score - b.score) * direction;
    return 0;
  }

  function filterAndSort() {
    const filters = activeFilters();
    const query = compareSearchText(filters.query);
    const filtered = state.all.filter((student) => {
      if (query) {
        const haystack = [student.name, student.studentNo, student.phone].map(compareSearchText);
        if (!haystack.some((value) => value.includes(query))) return false;
      }
      if (filters.classKey && classKeyOf(student) !== filters.classKey) return false;
      if (filters.gender && genderInfo(student.gender).key !== filters.gender) return false;
      if (filters.tier && scoreTier(student.score) !== filters.tier) return false;
      return true;
    });

    if (filters.sort === "scoreDesc") filtered.sort((a, b) => compareScores(a, b, -1));
    else if (filters.sort === "scoreAsc") filtered.sort((a, b) => compareScores(a, b, 1));
    else if (filters.sort === "studentNo") filtered.sort((a, b) => nameCollator.compare(a.studentNo, b.studentNo));
    else if (filters.sort === "name") filtered.sort((a, b) => nameCollator.compare(a.name, b.name) || nameCollator.compare(a.studentNo, b.studentNo));
    return filtered;
  }

  function syncFilterControls() {
    el.clearFilters.disabled = !hasActiveFilters(activeFilters());
  }

  function populateClassFilter() {
    const previous = el.classFilter.value;
    const ids = [...new Set(state.all.filter((student) => student.classId !== null).map((student) => student.classId))]
      .sort((a, b) => a - b);
    const fragment = document.createDocumentFragment();
    const allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = "全部班级";
    fragment.appendChild(allOption);
    ids.forEach((id) => {
      const option = document.createElement("option");
      option.value = String(id);
      option.textContent = `${id} 班`;
      fragment.appendChild(option);
    });
    if (state.all.some((student) => student.classId === null)) {
      const unassigned = document.createElement("option");
      unassigned.value = "__unassigned__";
      unassigned.textContent = "未分班";
      fragment.appendChild(unassigned);
    }
    el.classFilter.replaceChildren(fragment);
    el.classFilter.value = Array.from(el.classFilter.options).some((option) => option.value === previous) ? previous : "";
  }

  function updateSummary(view) {
    const filters = activeFilters();
    if (!state.loaded) {
      el.rosterSummary.textContent = "正在翻阅名册…";
      return;
    }
    const total = state.all.length;
    if (!total) {
      el.rosterSummary.textContent = "名册里还没有学生";
      return;
    }
    if (!hasActiveFilters(filters)) {
      el.rosterSummary.textContent = `共 ${quantityFormat.format(total)} 位学生 · 一张清晰、完整的成长名册`;
    } else if (!view.length) {
      el.rosterSummary.textContent = `没有符合条件的学生 · 共 ${quantityFormat.format(total)} 位在册`;
    } else {
      el.rosterSummary.textContent = `找到 ${quantityFormat.format(view.length)} 位学生 · 共 ${quantityFormat.format(total)} 位在册`;
    }
  }

  function updateExportAvailability() {
    const available = state.loaded && !state.loading && state.view.length > 0;
    el.exportBtn.disabled = !available;
    el.exportLabel.textContent = state.loaded && state.view.length > 0 ? `导出 ${quantityFormat.format(state.view.length)} 条` : "导出当前结果";
  }

  function scoreMarkupCell(student) {
    const tier = scoreTier(student.score);
    const cell = node("td", `cell-score score-cell tier-${tier}`);
    const number = node("div", "score-number");
    number.appendChild(node("strong", "", formatScore(student.score)));
    number.appendChild(node("span", "", student.score === null ? "未录入" : "分"));
    const track = node("div", "score-track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${student.name} 的成绩`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    if (student.score === null) {
      track.setAttribute("aria-valuetext", "暂无成绩");
    } else {
      track.setAttribute("aria-valuenow", String(student.score));
      track.setAttribute("aria-valuetext", `${formatScore(student.score)} 分`);
    }
    const bar = node("i");
    bar.dataset.width = String(student.score === null ? 0 : clampPercent(student.score));
    track.appendChild(bar);
    cell.append(number, track);
    return cell;
  }

  function createStudentRow(student) {
    const row = document.createElement("tr");
    row.dataset.studentId = String(student.id);

    const studentCell = node("td", "cell-student");
    const identity = node("div", "student-identity");
    identity.appendChild(node("span", `student-avatar avatar-${avatarPalette(student)}`, avatarText(student.name)));
    const copy = node("div", "student-copy");
    const nameButton = node("button", "student-name-btn", student.name);
    nameButton.type = "button";
    nameButton.dataset.openStudent = String(student.id);
    nameButton.setAttribute("aria-haspopup", "dialog");
    nameButton.title = `查看 ${student.name} 的学生档案`;
    copy.appendChild(nameButton);
    const number = node("small", "student-no", student.studentNo || "未登记学号");
    number.title = student.studentNo || "未登记学号";
    copy.appendChild(number);
    identity.appendChild(copy);
    studentCell.appendChild(identity);

    const gender = genderInfo(student.gender);
    const genderCell = node("td", "cell-gender");
    const genderChip = node("span", `gender-chip gender-${gender.tone}`);
    genderChip.append(node("span", "gender-dot"), document.createTextNode(gender.label));
    genderChip.setAttribute("aria-label", `性别：${gender.long}`);
    genderCell.appendChild(genderChip);

    const classCell = node("td", "cell-class");
    classCell.appendChild(node("span", "class-pill", classLabel(student)));

    const phoneCell = node("td", "cell-phone");
    phoneCell.appendChild(node("span", `phone-value${student.phone ? "" : " is-empty"}`, student.phone || "未登记"));

    const actionCell = node("td", "cell-action");
    const openButton = node("button", "row-open");
    openButton.type = "button";
    openButton.dataset.openStudent = String(student.id);
    openButton.setAttribute("aria-label", `查看 ${student.name} 的学生档案`);
    openButton.title = "查看学生档案";
    openButton.appendChild(icon("chevron"));
    actionCell.appendChild(openButton);

    row.append(studentCell, genderCell, classCell, phoneCell, scoreMarkupCell(student), actionCell);
    return row;
  }

  function renderRoster(view) {
    el.tableSkeleton.hidden = true;
    if (!state.loaded) return;
    el.errorState.hidden = true;
    if (!state.all.length) {
      el.tableShell.hidden = true;
      el.rosterBody.replaceChildren();
      el.emptyTitle.textContent = "名册里还没有学生";
      el.emptyText.textContent = "当有新同学创建学生账号后，真实的学籍记录会出现在这里。";
      el.emptyReset.hidden = true;
      el.emptyState.hidden = false;
      return;
    }
    if (!view.length) {
      el.tableShell.hidden = true;
      el.rosterBody.replaceChildren();
      el.emptyTitle.textContent = "没有找到匹配的学生";
      el.emptyText.textContent = "换一个关键词，或放宽筛选条件，再看看这张名册。";
      el.emptyReset.hidden = false;
      el.emptyState.hidden = false;
      return;
    }
    el.emptyState.hidden = true;
    const fragment = document.createDocumentFragment();
    view.forEach((student) => fragment.appendChild(createStudentRow(student)));
    el.rosterBody.replaceChildren(fragment);
    el.tableShell.hidden = false;
    window.requestAnimationFrame(() => {
      el.rosterBody.querySelectorAll(".score-track i").forEach((bar) => {
        bar.style.width = `${Number(bar.dataset.width) || 0}%`;
      });
    });
  }

  function updateDistribution(view) {
    const counts = { excellent: 0, good: 0, pass: 0, needs: 0, missing: 0 };
    view.forEach((student) => { counts[scoreTier(student.score)] += 1; });
    Object.entries(counts).forEach(([tier, count]) => {
      const stem = tier.charAt(0).toUpperCase() + tier.slice(1);
      const fill = $(`dist${stem}Fill`);
      const countNode = $(`dist${stem}Count`);
      const pctNode = $(`dist${stem}Pct`);
      const percentage = view.length ? (count / view.length) * 100 : 0;
      fill.style.width = `${percentage.toFixed(1)}%`;
      countNode.textContent = quantityFormat.format(count);
      pctNode.textContent = percentText(count, view.length);
      const track = fill.parentElement;
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", `${TIERS[tier].label}：${count} 人`);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(Number(percentage.toFixed(1))));
    });
  }

  function updateClasses(view) {
    const groups = new Map();
    view.forEach((student) => {
      const key = classKeyOf(student);
      if (!groups.has(key)) {
        groups.set(key, { id: student.classId, key, count: 0, scores: [] });
      }
      const group = groups.get(key);
      group.count += 1;
      if (student.score !== null) group.scores.push(student.score);
    });
    const ordered = Array.from(groups.values()).sort((a, b) => {
      if (a.id === null) return 1;
      if (b.id === null) return -1;
      return a.id - b.id;
    });
    el.classPillText.textContent = ordered.length ? `${quantityFormat.format(ordered.length)} 个班级` : "暂无班级";
    if (!ordered.length) {
      const empty = node("div", "group-empty");
      empty.appendChild(icon("classes"));
      empty.appendChild(node("span", "", state.loaded ? "当前筛选范围里没有学生" : "名册同步后，这里会呈现各班概览"));
      el.classList.replaceChildren(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    ordered.forEach((group) => {
      const row = node("div", "group-row");
      const identity = node("div", "group-identity");
      const badgeLabel = group.id === null ? "未分" : (String(group.id).length <= 3 ? `${group.id}班` : String(group.id));
      identity.appendChild(node("span", "group-badge", badgeLabel));
      const copy = node("span");
      copy.appendChild(node("strong", "", group.id === null ? "未分班" : `${group.id} 班`));
      const detail = group.scores.length ? `${quantityFormat.format(group.count)} 人 · 均分基于 ${group.scores.length} 人` : `${quantityFormat.format(group.count)} 人 · 暂无已录入成绩`;
      copy.appendChild(node("small", "", detail));
      identity.appendChild(copy);
      row.appendChild(identity);

      const mean = average(group.scores);
      const averageNode = node("div", "group-average");
      averageNode.appendChild(node("strong", "", mean === null ? "—" : oneDecimalFormat.format(mean)));
      averageNode.appendChild(node("small", "", "班级均分"));
      row.appendChild(averageNode);

      const barTrack = node("div", "group-bar");
      barTrack.setAttribute("role", "progressbar");
      barTrack.setAttribute("aria-label", group.id === null ? "未分班平均分" : `${group.id} 班平均分`);
      barTrack.setAttribute("aria-valuemin", "0");
      barTrack.setAttribute("aria-valuemax", "100");
      if (mean === null) barTrack.setAttribute("aria-valuetext", "暂无已录入成绩");
      else {
        barTrack.setAttribute("aria-valuenow", String(Number(mean.toFixed(1))));
        barTrack.setAttribute("aria-valuetext", `${oneDecimalFormat.format(mean)} 分`);
      }
      const bar = node("i");
      bar.dataset.width = mean === null ? "0" : clampPercent(mean).toFixed(1);
      barTrack.appendChild(bar);
      row.appendChild(barTrack);
      fragment.appendChild(row);
    });
    el.classList.replaceChildren(fragment);
    window.requestAnimationFrame(() => {
      el.classList.querySelectorAll(".group-bar i").forEach((bar) => {
        bar.style.width = `${Number(bar.dataset.width) || 0}%`;
      });
    });
  }

  function renderInsights(view) {
    updateDistribution(view);
    updateClasses(view);
  }

  function refreshResults() {
    state.view = filterAndSort();
    syncFilterControls();
    updateSummary(state.view);
    renderRoster(state.view);
    renderInsights(state.view);
    updateExportAvailability();
  }

  function clearAllFilters() {
    el.searchInput.value = "";
    el.classFilter.value = "";
    el.genderFilter.value = "";
    el.scoreFilter.value = "";
    el.sortSelect.value = "default";
    refreshResults();
  }

  function applyStudentToDialog(student) {
    const tier = scoreTier(student.score);
    el.dialogAvatar.className = `student-avatar avatar-large avatar-${avatarPalette(student)}`;
    el.dialogAvatar.textContent = avatarText(student.name);
    el.dialogName.textContent = student.name;
    el.dialogSubtitle.textContent = student.studentNo || "未登记学号";
    el.dialogLevel.textContent = TIERS[tier].label;
    el.dialogScore.textContent = formatScore(student.score);
    el.dialogSummary.textContent = student.score === null
      ? TIERS[tier].note
      : `${formatScore(student.score)} 分 · ${TIERS[tier].note}`;
    el.dialogScoreTrack.setAttribute("aria-valuenow", student.score === null ? "0" : String(student.score));
    el.dialogScoreTrack.setAttribute("aria-valuetext", student.score === null ? "暂无成绩" : `${formatScore(student.score)} 分`);
    const barWidth = student.score === null ? 0 : clampPercent(student.score);
    el.dialogScoreFill.style.width = "0%";
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => { el.dialogScoreFill.style.width = `${barWidth}%`; });
    });
    el.dialogStudentNo.textContent = student.studentNo || "未登记";
    el.dialogFullName.textContent = student.name;
    el.dialogGender.textContent = genderInfo(student.gender).long;
    el.dialogClass.textContent = classLabel(student);
    el.dialogPhone.textContent = student.phone || "未登记";
    el.dialogRecordId.textContent = String(student.id);
  }

  function openStudent(id) {
    const student = state.all.find((item) => String(item.id) === String(id));
    if (!student || typeof el.dialog.showModal !== "function" || el.dialog.open) return;
    state.dialogStudent = student;
    applyStudentToDialog(student);
    el.dialog.showModal();
  }

  function closeDialog() {
    if (el.dialog.open) el.dialog.close();
  }

  function csvCell(value) {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function exportCurrentResults() {
    if (!state.loaded || state.loading || !state.view.length) return;
    const header = ["记录编号", "学号", "姓名", "性别", "班级", "联系电话", "成绩"];
    const rows = state.view.map((student) => [
      student.id,
      student.studentNo,
      student.name,
      genderInfo(student.gender).long,
      classLabel(student),
      student.phone,
      student.score === null ? "" : formatScore(student.score)
    ]);
    const content = [header, ...rows].map((record) => record.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([`\uFEFF${content}\r\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `知屿学务-学生名册-${stamp}.csv`;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function friendlyErrorMessage(error) {
    if (error && typeof error.message === "string" && error.message) return error.message;
    return "请确认本地学务服务已启动，然后再试一次。";
  }

  function handleInitialFailure(error) {
    state.loaded = false;
    state.all = [];
    state.view = [];
    el.tableSkeleton.hidden = true;
    el.tableShell.hidden = true;
    el.emptyState.hidden = true;
    el.errorState.hidden = false;
    el.errorMessage.textContent = friendlyErrorMessage(error);
    el.rosterSummary.textContent = "名册暂未读取";
    el.classList.replaceChildren(node("div", "group-empty", "名册同步后，这里会呈现各班概览"));
    setSync("error", "同步未完成");
  }

  function handleRefreshFailure(error) {
    const savedTime = state.lastLoadedAt ? clockText(state.lastLoadedAt) : "";
    showNotice(`本次同步没有完成，仍为你展示 ${savedTime} 同步的真实名册。${friendlyErrorMessage(error)}`);
    el.errorState.hidden = true;
    setSync("error", "显示上次同步结果");
  }

  function expireSession() {
    if (state.redirecting) return;
    state.redirecting = true;
    try { window.sessionStorage.removeItem(PROFILE_KEY); } catch (_) { /* The server session still expires normally. */ }
    setSync("error", "登录已结束，正在返回登录页…");
    el.refreshBtn.disabled = true;
    window.setTimeout(() => window.location.replace("/login.html?reason=expired"), 120);
  }

  async function loadStudents() {
    if (state.loading || state.redirecting) return;
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    const firstLoad = !state.loaded;
    clearNotice();
    setLoadingUI(true);
    if (firstLoad) {
      el.tableSkeleton.hidden = false;
      el.tableShell.hidden = true;
      el.emptyState.hidden = true;
      el.errorState.hidden = true;
      el.rosterSummary.textContent = "正在翻阅名册…";
    }

    try {
      let response;
      try {
        response = await window.fetch(STUDENTS_API, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Accept": "application/json" },
          signal: controller.signal
        });
      } catch (networkError) {
        if (networkError && networkError.name === "AbortError") return;
        throw new Error("连接不上本地学务服务，请确认后端已启动，并检查网络后再试。");
      }

      let body = null;
      try { body = await response.json(); } catch (_) { /* A login redirect or gateway page is not JSON. */ }
      if (response.status === 401 || response.redirected || (body && body.code === 401)) {
        expireSession();
        return;
      }
      if (!response.ok) {
        if (response.status >= 500) throw new Error("学务服务暂时开了小差，请稍后再试。");
        const serverMessage = body && typeof body.msg === "string" ? body.msg : "";
        throw new Error(serverMessage || (response.status === 403 ? "当前账号没有查看名册的权限。" : "读取名册时遇到问题，请稍后重试。"));
      }
      const records = Array.isArray(body) ? body : (body && body.code === 200 && Array.isArray(body.data) ? body.data : null);
      if (!records) throw new Error("服务返回了无法识别的数据格式，请稍后再试。");
      if (state.controller !== controller) return;

      state.all = records.map(normalizeStudent).filter(Boolean);
      state.loaded = true;
      state.lastLoadedAt = new Date();
      populateClassFilter();
      renderOverview(state.all);
      el.errorState.hidden = true;
      setSync("ready", `已同步 · ${clockText(state.lastLoadedAt)}`);
      refreshResults();
    } catch (error) {
      if (error && error.name === "AbortError") return;
      if (state.controller !== controller || state.redirecting) return;
      if (state.loaded) handleRefreshFailure(error);
      else handleInitialFailure(error);
    } finally {
      if (state.controller === controller) {
        state.controller = null;
        if (!state.redirecting) {
          setLoadingUI(false);
          if (state.loaded) {
            window.requestAnimationFrame(() => {
              el.rosterBody.querySelectorAll(".score-track i").forEach((bar) => { bar.style.width = `${Number(bar.dataset.width) || 0}%`; });
            });
          }
        }
      }
    }
  }

  async function logout() {
    if (state.loggingOut) return;
    state.loggingOut = true;
    state.redirecting = true;
    el.logoutBtn.disabled = true;
    el.logoutLabel.textContent = "正在退出…";
    if (state.controller) state.controller.abort();
    try {
      const response = await window.fetch(LOGOUT_API, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Accept": "application/json" }
      });
      // 读完响应再导航，避免浏览器把尚在收尾的登出请求标记为 ERR_ABORTED。
      await response.text();
    } catch (_) {
      /* Always return to the sign-in screen; the local service can be unavailable temporarily. */
    }
    try { window.sessionStorage.removeItem(PROFILE_KEY); } catch (_) { /* Storage can be disabled in private browsing. */ }
    window.location.replace("/login.html?reason=logout");
  }

  el.searchInput.addEventListener("input", refreshResults);
  [el.classFilter, el.genderFilter, el.scoreFilter, el.sortSelect].forEach((control) => control.addEventListener("change", refreshResults));
  el.clearFilters.addEventListener("click", clearAllFilters);
  el.emptyReset.addEventListener("click", clearAllFilters);
  el.refreshBtn.addEventListener("click", loadStudents);
  el.retryBtn.addEventListener("click", loadStudents);
  el.exportBtn.addEventListener("click", exportCurrentResults);
  el.logoutBtn.addEventListener("click", logout);

  el.rosterBody.addEventListener("click", (event) => {
    const row = event.target.closest("tr[data-student-id]");
    if (row && el.rosterBody.contains(row)) openStudent(row.dataset.studentId);
  });
  el.dialogClose.addEventListener("click", closeDialog);
  el.dialogDone.addEventListener("click", closeDialog);
  el.dialog.addEventListener("close", () => { state.dialogStudent = null; });
  el.dialog.addEventListener("click", (event) => {
    if (event.target !== el.dialog) return;
    const rect = el.dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
  });

  const railLinks = Array.from(document.querySelectorAll(".rail-link[data-section]"));
  function markSection(sectionId) {
    railLinks.forEach((link) => {
      const active = link.dataset.section === sectionId;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  railLinks.forEach((link) => link.addEventListener("click", () => markSection(link.dataset.section)));
  if ("IntersectionObserver" in window) {
    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) markSection(entry.target.id); });
    }, { rootMargin: "-18% 0px -68% 0px", threshold: 0 });
    ["overview", "roster", "insights"].forEach((id) => {
      const section = $(id);
      if (section) sectionObserver.observe(section);
    });
  }

  window.addEventListener("pagehide", () => { if (state.controller) state.controller.abort(); });
  displayIdentity();
  // 未持有本站登录会话标记时不发起受保护请求：直接回到登录页，
  // 也避免无会话的 fetch 触发 HTTP Basic 浏览器认证弹窗。
  if (readProfile()) loadStudents();
  else expireSession();
})();
