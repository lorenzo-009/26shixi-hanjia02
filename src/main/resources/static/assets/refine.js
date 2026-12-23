/* 智慧教育平台 · refine.js —— 与 refine.css 配套的克制增强
   只做两件事：列表密度切换（舒适 / 紧凑，localStorage 记住）、
   按「/」聚焦名册搜索框。不调用接口、不改业务状态，失败时静默退出。 */
(() => {
  "use strict";

  var DENSITY_KEY = "zhiyu.density";

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* 隐私模式下忽略 */ }
  }

  function applyDensity(mode, button) {
    var compact = mode === "compact";
    document.documentElement.dataset.density = compact ? "compact" : "comfortable";
    if (button) {
      button.setAttribute("aria-pressed", String(compact));
      button.textContent = compact ? "舒适密度" : "紧凑密度";
      button.title = compact ? "切换为舒适密度" : "切换为紧凑密度";
    }
  }

  function initDensity() {
    var host = document.querySelector(".roster-tools") ||
               document.querySelector(".directory-tools");
    if (!host || host.querySelector(".refine-density-btn")) return;
    var button = document.createElement("button");
    button.type = "button";
    button.className = "refine-density-btn";
    button.setAttribute("aria-label", "切换列表密度");
    host.appendChild(button);
    applyDensity(safeGet(DENSITY_KEY) === "compact" ? "compact" : "comfortable", button);
    button.addEventListener("click", function () {
      var next = document.documentElement.dataset.density === "compact" ? "comfortable" : "compact";
      safeSet(DENSITY_KEY, next);
      applyDensity(next, button);
    });
  }

  function findSearch() {
    return document.getElementById("searchInput") ||
           document.getElementById("studentSearch");
  }

  function initSearchShortcut() {
    var input = findSearch();
    if (!input) return;
    var wrap = input.closest(".search-box") || input.closest(".roster-search");
    if (wrap && !wrap.querySelector(".refine-kbd")) {
      var kbd = document.createElement("span");
      kbd.className = "refine-kbd";
      kbd.textContent = "/";
      kbd.setAttribute("aria-hidden", "true");
      kbd.title = "按 / 聚焦搜索";
      wrap.appendChild(kbd);
    }
    document.addEventListener("keydown", function (event) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      var target = event.target;
      var tag = target && target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" ||
          (target && target.isContentEditable)) return;
      if (document.querySelector("dialog[open]")) return;
      var modal = document.querySelector(".ad-modal:not([hidden])");
      if (modal) return;
      if (input.offsetParent === null) return; // 搜索框不可见时不抢焦点
      event.preventDefault();
      input.focus();
      if (typeof input.select === "function") input.select();
    });
  }

  function init() {
    try { initDensity(); } catch (e) { /* 增强失败不影响页面 */ }
    try { initSearchShortcut(); } catch (e) { /* 同上 */ }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
