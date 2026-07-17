/**
 * inject.js —— 运行在页面主世界 (MAIN world)
 *
 * 职责:在页面 JS 执行前/中,解除以下限制:
 *   1) document/body 上的 oncontextmenu / onselectstart / oncopy / onmousedown / onkeydown / ondragstart 等事件处理器
 *   2) Event.prototype.preventDefault 对复制相关事件的拦截
 *   3) 剪贴板劫持(部分站点在 copy 事件里把选中内容替换为带版权信息的文本)
 *   4) 让禁用右键/选择/复制的 addEventListener 注册"看似成功但不再生效"
 *
 * 该文件会监听 window 上的 cu-state 消息(由 content.js 在隔离世界通过 postMessage 发出),
 * 当总开关关闭时停止干预,避免影响正常网站交互。
 *
 * 注意:运行在主世界,无法访问 chrome.* API;与隔离世界的 content.js 通过 postMessage 通信。
 */
(function () {
  'use strict';

  if (window.__CU_INJECT__) return;
  window.__CU_INJECT__ = true;

  /** 需要放行的复制/选择相关事件类型 */
  var COPY_EVENTS = [
    'contextmenu', 'copy', 'beforecopy', 'cut', 'paste',
    'selectstart', 'dragstart', 'mousedown', 'mouseup',
    'keydown', 'keyup', 'beforeprint'
  ];

  /** 需要清空的 onX 属性名 */
  var ON_PROPS = [
    'oncontextmenu', 'onselectstart', 'oncopy', 'onbeforecopy',
    'oncut', 'onpaste', 'onmousedown', 'onmouseup', 'onkeydown',
    'onkeyup', 'ondragstart', 'ondrag'
  ];

  /** 是否启用干预(由 content.js 通过 postMessage 控制) */
  var enabled = true;

  // ------------------------------------------------------------------
  // 1) 中和 Event.prototype.preventDefault —— 仅对复制相关事件放行
  // ------------------------------------------------------------------
  var origPreventDefault = Event.prototype.preventDefault;
  Event.prototype.preventDefault = function () {
    try {
      if (enabled && COPY_EVENTS.indexOf(this.type) !== -1) return;
    } catch (e) {}
    return origPreventDefault.apply(this, arguments);
  };

  // ------------------------------------------------------------------
  // 2) 中和 stopImmediatePropagation / stopPropagation 对复制事件的阻断
  //    仅在 enabled 时,对复制相关事件不再阻断后续监听器(让默认行为可达)
  // ------------------------------------------------------------------
  var origStopImm = Event.prototype.stopImmediatePropagation;
  Event.prototype.stopImmediatePropagation = function () {
    try {
      if (enabled && COPY_EVENTS.indexOf(this.type) !== -1) return;
    } catch (e) {}
    return origStopImm.apply(this, arguments);
  };

  // ------------------------------------------------------------------
  // 3) 清空 document / body 上的 onX 处理器,并使 setter 变为空操作
  // ------------------------------------------------------------------
  function clearOnProps(el) {
    if (!el) return;
    for (var i = 0; i < ON_PROPS.length; i++) {
      try { el[ON_PROPS[i]] = null; } catch (e) {}
    }
  }

  // 把 document 上的 onX 属性改为"写入即丢弃",防止页面重新赋值
  ON_PROPS.forEach(function (prop) {
    try {
      Object.defineProperty(document, prop, {
        configurable: true,
        get: function () { return null; },
        set: function () { /* 丢弃 */ }
      });
    } catch (e) {}
  });

  // ------------------------------------------------------------------
  // 4) 剪贴板劫持清理 —— copy 事件时,把纯净选中内容写回剪贴板
  // ------------------------------------------------------------------
  document.addEventListener('copy', function (e) {
    if (!enabled) return;
    try {
      var sel = window.getSelection();
      var text = sel ? sel.toString() : '';
      if (!text) return;
      // 仅当站点尝试覆写时才介入:读取 clipboardData 看 site 是否设置了不同内容
      // 这里直接强制写入纯文本,保证用户复制到的就是所见内容
      if (e.clipboardData) {
        e.clipboardData.setData('text/plain', text);
        e.clipboardData.setData('text/html', text);
        e.preventDefault();
      }
    } catch (err) {}
  }, true);

  // ------------------------------------------------------------------
  // 5) 右键菜单 / 选择事件:在捕获阶段确保不被屏蔽(preventDefault 已被中和)
  // ------------------------------------------------------------------
  ['contextmenu', 'selectstart', 'dragstart'].forEach(function (type) {
    document.addEventListener(type, function () {
      // 占位:捕获阶段监听,保证事件能进入默认处理流程
      // preventDefault 已在第 1 步被中和,无需额外操作
    }, true);
  });

  // ------------------------------------------------------------------
  // 6) DOM ready 后清空 body 上的处理器,并周期性清理(应对动态重绑)
  // ------------------------------------------------------------------
  function clearAll() {
    clearOnProps(document);
    clearOnProps(document.body);
    clearOnProps(document.documentElement);
    // 移除 inline 的 on* 属性(unselectable 等)
    try {
      var nodes = document.querySelectorAll('[oncontextmenu],[onselectstart],[oncopy],[ondragstart],[unselectable]');
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        ['oncontextmenu', 'onselectstart', 'oncopy', 'ondragstart'].forEach(function (a) {
          n.removeAttribute(a);
        });
        if (n.getAttribute('unselectable') === 'on') n.removeAttribute('unselectable');
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', clearAll, { once: true });
  } else {
    clearAll();
  }

  // 周期性清理 15 秒(覆盖懒加载 / SPA 路由切换)
  var ticks = 0;
  var timer = setInterval(function () {
    if (!enabled || ticks++ > 30) { clearInterval(timer); return; }
    clearAll();
  }, 500);

  // ------------------------------------------------------------------
  // 7) 与隔离世界 content.js 通信 —— 接收开关状态
  // ------------------------------------------------------------------
  window.addEventListener('message', function (e) {
    if (e.source !== window) return;
    var data = e.data;
    if (!data || data.__cu__ !== true) return;
    if (data.type === 'state') {
      enabled = !!data.enabled;
    } else if (data.type === 'clear') {
      clearAll();
    }
  });

  // 通知 content.js 主世界已就绪
  window.postMessage({ __cu__: true, type: 'inject-ready' }, '*');
})();
