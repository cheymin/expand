/**
 * content.js —— 隔离世界主入口
 *
 * 职责:
 *   1) 读取用户设置(chrome.storage.local),与 popup / options 通过 storage.onChanged 同步
 *   2) 识别当前站点,在 <html> 上添加门控 class(cu-unlock / cu-<site> / cu-beautify)
 *   3) 与主世界 inject.js 通过 postMessage 通信,下发开关状态
 *   4) Via 等不支持 manifest world:MAIN 的环境:兜底用 <script> 注入解锁代码
 *   5) 各站点的 JS 级增强(移除"登录后复制"按钮、自动展开、移除登录弹窗等)
 *   6) 可选悬浮按钮 + 接收 popup 的即时动作消息(复制选中 / 强制解锁)
 */
(function () {
  'use strict';
  if (window.__CU_CONTENT__) return;
  window.__CU_CONTENT__ = true;

  // ============================================================
  // 1) 默认设置
  // ============================================================
  const DEFAULT_SETTINGS = {
    masterEnabled: true,        // 总开关
    generalUnlock: true,        // 通用:解除选择/右键/复制限制
    cleanClipboard: true,       // 复制时清除站点注入的版权尾巴
    showFloatingBtn: false,     // 显示悬浮快捷按钮
    sites: {
      csdn:     { unlock: true, beautify: true },
      zhihu:    { unlock: true, beautify: true },
      bilibili: { unlock: true, beautify: true },
      xhs:      { unlock: true, beautify: true },
      douyin:   { unlock: true, beautify: false },
      juejin:   { unlock: true, beautify: true },
      jianshu:  { unlock: true, beautify: true },
      wenku:    { unlock: true, beautify: false }
    }
  };

  // ============================================================
  // 2) 站点匹配表
  // ============================================================
  const SITES = [
    { id: 'csdn',     hosts: ['csdn.net', 'iteye.com'],         name: 'CSDN' },
    { id: 'zhihu',    hosts: ['zhihu.com'],                     name: '知乎' },
    { id: 'bilibili', hosts: ['bilibili.com'],                  name: '哔哩哔哩' },
    { id: 'xhs',      hosts: ['xiaohongshu.com'],               name: '小红书' },
    { id: 'douyin',   hosts: ['douyin.com'],                    name: '抖音' },
    { id: 'juejin',   hosts: ['juejin.cn'],                     name: '掘金' },
    { id: 'jianshu',  hosts: ['jianshu.com'],                   name: '简书' },
    { id: 'wenku',    hosts: ['wenku.baidu.com'],               name: '百度文库' }
  ];

  function matchSite(host) {
    for (const s of SITES) {
      for (const h of s.hosts) {
        if (host === h || host.endsWith('.' + h)) return s;
      }
    }
    return null;
  }

  const CURRENT_SITE = matchSite(location.hostname || '');

  // ============================================================
  // 3) 工具函数
  // ============================================================
  function deepMerge(target, source) {
    for (const k in source) {
      if (source[k] && typeof source[k] === 'object' && !Array.isArray(source[k])) {
        target[k] = deepMerge(target[k] || {}, source[k]);
      } else if (k in source) {
        target[k] = source[k];
      }
    }
    return target;
  }

  function getSettings() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
          const merged = deepMerge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), stored || {});
          resolve(merged);
        });
      } catch (e) {
        resolve(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
      }
    });
  }

  const docEl = document.documentElement;

  function applyClass(cls, on) {
    if (on) docEl.classList.add(cls);
    else docEl.classList.remove(cls);
  }

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      try { fn(); } catch (e) { console.warn('[CU] onReady', e); }
    }
  }

  /** 通知主世界 inject.js 当前开关状态 */
  function postToMain(type, payload) {
    try {
      window.postMessage(Object.assign({ __cu__: true, type }, payload || {}), '*');
    } catch (e) {}
  }

  /** 短暂等待后查询主世界是否就绪 */
  let mainWorldReady = false;
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (d && d.__cu__ === true && d.type === 'inject-ready') {
      mainWorldReady = true;
    }
  });

  // ============================================================
  // 4) Via / 旧 WebView 兜底:用 <script> 注入主世界解锁代码
  //    (manifest world:MAIN 不可用时的后备方案;CSP 严格站点可能失败)
  // ============================================================
  const FALLBACK_CODE = [
    '(function(){',
    'var E=["contextmenu","copy","beforecopy","cut","selectstart","dragstart","mousedown","keydown","keyup"];',
    'var op=Event.prototype.preventDefault;',
    'Event.prototype.preventDefault=function(){try{if(E.indexOf(this.type)>=0)return}catch(e){}return op.apply(this,arguments)};',
    'var os=Event.prototype.stopImmediatePropagation;',
    'Event.prototype.stopImmediatePropagation=function(){try{if(E.indexOf(this.type)>=0)return}catch(e){}return os.apply(this,arguments)};',
    '["oncontextmenu","onselectstart","oncopy","onbeforecopy","onmousedown","onkeydown","ondragstart"].forEach(function(p){',
    'try{document[p]=null;Object.defineProperty(document,p,{configurable:true,get:function(){return null},set:function(){}})}catch(e){}});',
    'function c(){if(document.body)["oncontextmenu","onselectstart","oncopy","ondragstart"].forEach(function(p){try{document.body[p]=null}catch(e){}})}',
    'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",c,{once:true});else c();',
    'document.addEventListener("copy",function(e){var s=window.getSelection();var t=s?s.toString():"";if(t&&e.clipboardData){e.clipboardData.setData("text/plain",t);e.preventDefault()}},true);',
    'window.__CU_INJECT__=true;',
    '})();'
  ].join('');

  function injectFallback() {
    if (mainWorldReady) return; // 主世界已就绪,无需兜底
    try {
      const s = document.createElement('script');
      s.textContent = FALLBACK_CODE;
      (document.head || document.documentElement).appendChild(s);
      s.remove();
    } catch (e) {
      // CSP 严格站点会拒绝,此时仅依赖 CSS 解锁
    }
  }

  // ============================================================
  // 5) 主应用逻辑
  // ============================================================
  let currentSettings = null;

  function applyAll(settings) {
    currentSettings = settings;
    if (!settings.masterEnabled) {
      applyClass('cu-unlock', false);
      docEl.classList.remove('cu-csdn', 'cu-zhihu', 'cu-bilibili', 'cu-xhs',
        'cu-douyin', 'cu-juejin', 'cu-jianshu', 'cu-wenku', 'cu-beautify');
      postToMain('state', { enabled: false });
      removeFloatingBtn();
      return;
    }

    const unlockOn = settings.generalUnlock || (CURRENT_SITE && settings.sites[CURRENT_SITE.id]?.unlock);
    applyClass('cu-unlock', unlockOn);

    // 站点 class
    SITES.forEach((s) => applyClass('cu-' + s.id, false));
    let siteEnabled = false;
    if (CURRENT_SITE) {
      const cfg = settings.sites[CURRENT_SITE.id];
      if (cfg && (cfg.unlock || cfg.beautify)) {
        applyClass('cu-' + CURRENT_SITE.id, true);
        siteEnabled = true;
        applyClass('cu-beautify', !!cfg.beautify);
      } else {
        applyClass('cu-beautify', false);
      }
    } else {
      applyClass('cu-beautify', false);
    }

    // 通知主世界
    postToMain('state', { enabled: unlockOn });
    postToMain('clear', {});

    // 兜底注入:若主世界未就绪且通用解锁开启
    if (unlockOn && !mainWorldReady) {
      setTimeout(() => { if (!mainWorldReady) injectFallback(); }, 0);
    }

    // 悬浮按钮
    if (settings.showFloatingBtn && siteEnabled) {
      addFloatingBtn();
    } else {
      removeFloatingBtn();
    }

    // 站点 JS 增强(DOM 依赖)
    if (CURRENT_SITE) {
      const cfg = settings.sites[CURRENT_SITE.id];
      if (cfg && (cfg.unlock || cfg.beautify)) {
        onReady(() => {
          try { runSiteEnhance(CURRENT_SITE.id, cfg, settings); } catch (e) { console.warn('[CU] enhance', e); }
        });
      }
    }
  }

  // ============================================================
  // 6) 站点 JS 增强(移除登录墙 / 复制按钮 / 自动展开)
  // ============================================================
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function removeEl(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }
  function removeSelector(sel, root) { $$(sel, root).forEach(removeEl); }

  /** 持续观察并移除指定元素(应对 SPA 动态渲染) */
  function observeAndRemove(sel, root, timeout) {
    const target = root || document.body || document.documentElement;
    const obs = new MutationObserver(() => {
      $$(sel).forEach(removeEl);
    });
    obs.observe(target, { childList: true, subtree: true });
    if (timeout) setTimeout(() => obs.disconnect(), timeout);
    return obs;
  }

  function clickIfExists(sel) {
    const el = $(sel);
    if (el) { el.click(); return true; }
    return false;
  }

  const ENHANCERS = {
    // ---------- CSDN ----------
    csdn(cfg, settings) {
      // 移除"登录后复制"按钮、代码遮罩
      removeSelector('.hljs-button, .signin, [class*="copy-code"], .hide-preCode-box, .more-lines, .sign-mask, [class*="hide-code"]');
      removeSelector('.passport-login-container, .passport-login-tip, .csdn-side-toolbar, .mask, .meau-gotop-box');
      removeSelector('#tool-wrapper, .toolbar-advert, .adsense, #adContent');

      // 代码块:移除 max-height 限制,显示全部
      $$('pre, pre code').forEach((el) => {
        el.style.maxHeight = 'none';
        el.style.overflow = 'auto';
      });

      // 自动展开"展开全文"
      clickIfExists('.btn-readmore, #btn-readmore');

      // 观察后续动态加载的复制限制元素
      observeAndRemove('.hljs-button, .passport-login-container, .passport-login-tip, .signin, [class*="hide-code"]', document.body, 20000);

      // 移除"关注博主"等浮窗
      removeSelector('.toolbox-middle, .slide-outer, .blog_star_bg, .csdn-toolbar-shadow');
    },

    // ---------- 知乎 ----------
    zhihu(cfg, settings) {
      // 自动展开被折叠的回答
      $$('.ContentItem-expandButton, button.Button.ContentItem-more').forEach((b) => {
        try { b.click(); } catch (e) {}
      });
      // 移除登录弹窗
      removeSelector('.signFlowModal, .Modal-wrapper, .Modal-explore, .Question-mainColumnLogin, .AdblockBanner, .DownloadGuide, .OpenInAppButton');
      // 解除回答内容高度限制
      $$('.RichContent-inner').forEach((el) => { el.style.maxHeight = 'none'; });
      $$('.RichContent').forEach((el) => el.classList.remove('is-collapsed'));
      // 持续移除登录拦截
      observeAndRemove('.signFlowModal, .Modal-wrapper, .Question-mainColumnLogin, .OpenInAppButton', document.body, 20000);
    },

    // ---------- 哔哩哔哩专栏 ----------
    bilibili(cfg, settings) {
      // 专栏文章解除复制限制(通用 inject 已处理 JS 层)
      removeSelector('.login-tip, .openapp-btn, .float-nav, .bilibili-helper');
      $$('article, .article-content').forEach((el) => {
        el.style.userSelect = 'text';
        el.style.webkitUserSelect = 'text';
      });
      observeAndRemove('.login-tip, .openapp-btn', document.body, 15000);
    },

    // ---------- 小红书 ----------
    xhs(cfg, settings) {
      removeSelector('.download-bar, .login-modal, .open-app, [class*="DownloadBar"], [class*="OpenApp"], [class*="LoginModal"]');
      // 笔记正文解除选择限制
      $$('[class*="note-content"], [class*="desc"]').forEach((el) => {
        el.style.userSelect = 'text';
        el.style.webkitUserSelect = 'text';
      });
      observeAndRemove('.download-bar, .login-modal, .open-app', document.body, 15000);
    },

    // ---------- 抖音 ----------
    douyin(cfg, settings) {
      removeSelector('.download-guide, .open-app-banner, [class*="DownloadGuide"], [class*="OpenAppBanner"]');
      $$('[class*="article"], [class*="desc"]').forEach((el) => {
        el.style.userSelect = 'text';
        el.style.webkitUserSelect = 'text';
      });
      observeAndRemove('.download-guide, .open-app-banner', document.body, 15000);
    },

    // ---------- 掘金 ----------
    juejin(cfg, settings) {
      removeSelector('.login-modal, .recommended-area, .author-block, .article-suspended-panel');
      // 自动展开代码块
      $$('pre, .code-block').forEach((el) => {
        el.style.maxHeight = 'none';
        el.style.overflow = 'auto';
      });
      // 移除登录拦截遮罩
      removeSelector('.byte-auth-modal, [class*="auth-modal"], .modal');
      observeAndRemove('.login-modal, .byte-auth-modal', document.body, 20000);
    },

    // ---------- 简书 ----------
    jianshu(cfg, settings) {
      removeSelector('.note-bottom, .side-tool, .download-app, .support-author, .include-collection, .recommend-collection');
      removeSelector('[class*="paywall"], [class*="login-modal"]');
      // 显示全文(部分文章被截断)
      $$('.show-content, .post-content').forEach((el) => { el.style.maxHeight = 'none'; el.style.overflow = 'visible'; });
      observeAndRemove('.note-bottom, .download-app, .side-tool', document.body, 15000);
    },

    // ---------- 百度文库(有限支持) ----------
    wenku(cfg, settings) {
      // HTML 阅读模式解除选择限制
      $$('#doc, .reader-inner, .doc-content, .ie-fix').forEach((el) => {
        el.style.userSelect = 'text';
        el.style.webkitUserSelect = 'text';
      });
      removeSelector('.login-intercept, .pay-pop, .doc-banner, .ad-wrapper, #html-reader-go-to-top');
      observeAndRemove('.login-intercept, .pay-pop', document.body, 15000);
    }
  };

  function runSiteEnhance(siteId, cfg, settings) {
    const fn = ENHANCERS[siteId];
    if (fn) fn(cfg, settings);
  }

  // ============================================================
  // 7) 悬浮快捷按钮
  // ============================================================
  let floatingBtn = null;
  function addFloatingBtn() {
    if (floatingBtn) return;
    const btn = document.createElement('button');
    btn.id = 'cu-toolbar-btn';
    btn.type = 'button';
    btn.title = '复制选中内容(未选中则复制正文)';
    btn.textContent = '\u2398'; // ⎘ 复制符号
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      copySelectionOrArticle();
    });
    document.body.appendChild(btn);
    floatingBtn = btn;
  }
  function removeFloatingBtn() {
    if (floatingBtn) { floatingBtn.remove(); floatingBtn = null; }
  }

  /** 复制当前选中;若无可选中文本则尝试复制正文主体 */
  function copySelectionOrArticle() {
    const sel = window.getSelection ? window.getSelection().toString() : '';
    if (sel) {
      copyText(sel);
      toast('已复制选中内容');
      return;
    }
    const article = pickArticleMain();
    if (article) {
      copyText(article);
      toast('已复制正文');
    } else {
      toast('未找到可复制内容');
    }
  }

  function pickArticleMain() {
    const candidates = [
      '#article_content', '.article_content', '#content_views', // CSDN
      '.RichContent-inner', '.Post-RichText', '.Question-detail', // 知乎
      '.article-content', 'article', // B站 / 通用
      '.show-content', '.post-content', // 简书
      '.article-content', '.main-area' // 掘金
    ];
    for (const sel of candidates) {
      const el = $(sel);
      if (el && el.innerText && el.innerText.trim().length > 50) {
        return el.innerText.trim();
      }
    }
    return '';
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.textContent = msg;
    Object.assign(t.style, {
      position: 'fixed', zIndex: '2147483647', left: '50%', bottom: '70px',
      transform: 'translateX(-50%)', background: 'rgba(17,24,39,0.92)', color: '#fff',
      padding: '8px 16px', borderRadius: '8px', fontSize: '13px',
      boxShadow: '0 4px 14px rgba(0,0,0,0.3)', transition: 'opacity 0.3s'
    });
    document.body.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; }, 1500);
    setTimeout(() => t.remove(), 1900);
  }

  // ============================================================
  // 8) 接收 popup / options 的即时动作消息
  // ============================================================
  try {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || !msg.action) return;
      if (msg.action === 'getState') {
        sendResponse({
          site: CURRENT_SITE ? { id: CURRENT_SITE.id, name: CURRENT_SITE.name } : null,
          settings: currentSettings,
          mainWorldReady: mainWorldReady,
          url: location.href,
          host: location.hostname
        });
        return true;
      }
      if (msg.action === 'copySelection') {
        copySelectionOrArticle();
        sendResponse({ ok: true });
        return true;
      }
      if (msg.action === 'forceUnlock') {
        // 强制解锁本页:临时应用通用解锁 + 兜底注入
        applyClass('cu-unlock', true);
        postToMain('state', { enabled: true });
        postToMain('clear', {});
        if (!mainWorldReady) injectFallback();
        sendResponse({ ok: true, mainWorldReady: mainWorldReady });
        return true;
      }
      if (msg.action === 'reload') {
        // 设置变更后重新应用
        getSettings().then(applyAll);
        sendResponse({ ok: true });
        return true;
      }
    });
  } catch (e) {}

  // ============================================================
  // 9) 设置变更监听(popup/options 写入 storage 后自动同步)
  // ============================================================
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      getSettings().then(applyAll);
    });
  } catch (e) {}

  // ============================================================
  // 10) 启动
  // ============================================================
  getSettings().then((s) => {
    // 尽早应用 class,避免页面闪烁
    applyAll(s);
    // 主世界就绪后再确认一次状态(若 inject.js 晚于 content.js 加载)
    setTimeout(() => {
      if (mainWorldReady && currentSettings) {
        const unlockOn = currentSettings.masterEnabled &&
          (currentSettings.generalUnlock || (CURRENT_SITE && currentSettings.sites[CURRENT_SITE.id]?.unlock));
        postToMain('state', { enabled: unlockOn });
      }
    }, 500);
  });
})();
