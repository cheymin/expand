/**
 * popup.js —— 弹窗逻辑
 *
 * 流程:
 *   1) 打开时向 background 请求当前标签状态(getState 经 content.js 返回)
 *   2) 渲染站点信息与开关
 *   3) 开关变更:写入 chrome.storage.local,content.js 通过 onChanged 自动应用
 *   4) 操作按钮:复制选中 / 强制解锁本页(直接向 content.js 发消息)
 */
'use strict';

const DEFAULT_SETTINGS = {
  masterEnabled: true,
  generalUnlock: true,
  cleanClipboard: true,
  showFloatingBtn: false,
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

const $ = (id) => document.getElementById(id);

let currentSite = null;
let settings = null;

function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
      const merged = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      merged.masterEnabled = stored.masterEnabled ?? DEFAULT_SETTINGS.masterEnabled;
      merged.generalUnlock = stored.generalUnlock ?? DEFAULT_SETTINGS.generalUnlock;
      merged.cleanClipboard = stored.cleanClipboard ?? DEFAULT_SETTINGS.cleanClipboard;
      merged.showFloatingBtn = stored.showFloatingBtn ?? DEFAULT_SETTINGS.showFloatingBtn;
      merged.sites = Object.assign({}, DEFAULT_SETTINGS.sites, stored.sites || {});
      resolve(merged);
    });
  });
}

function saveSettings(next) {
  settings = next;
  return new Promise((resolve) => {
    chrome.storage.local.set(next, resolve);
  });
}

function setStatus(kind, text, host) {
  const dot = $('status-dot');
  dot.className = 'dot ' + (kind === 'on' ? 'on' : kind === 'warn' ? 'warn' : '');
  $('status-text').textContent = text;
  $('status-host').textContent = host || '';
}

function render() {
  $('master').checked = settings.masterEnabled;
  $('generalUnlock').checked = settings.generalUnlock;
  $('cleanClipboard').checked = settings.cleanClipboard;
  $('showFloatingBtn').checked = settings.showFloatingBtn;

  const enabled = settings.masterEnabled;
  ['generalUnlock', 'cleanClipboard', 'showFloatingBtn', 'siteUnlock', 'siteBeautify']
    .forEach((id) => { $(id).disabled = !enabled; });

  if (currentSite) {
    $('site-group').hidden = false;
    $('site-title').textContent = currentSite.name + ' · 站点优化';
    const cfg = settings.sites[currentSite.id] || { unlock: true, beautify: true };
    $('siteUnlock').checked = !!cfg.unlock;
    $('siteBeautify').checked = !!cfg.beautify;
    $('siteUnlock').disabled = !enabled;
    $('siteBeautify').disabled = !enabled;
  } else {
    $('site-group').hidden = true;
  }
}

function toggleSite(key, value) {
  if (!currentSite) return;
  const cfg = Object.assign({}, settings.sites[currentSite.id] || {}, { [key]: value });
  settings.sites[currentSite.id] = cfg;
  saveSettings(settings);
}

function bindEvents() {
  $('master').addEventListener('change', (e) => {
    settings.masterEnabled = e.target.checked;
    saveSettings(settings).then(render);
  });
  $('generalUnlock').addEventListener('change', (e) => {
    settings.generalUnlock = e.target.checked; saveSettings(settings);
  });
  $('cleanClipboard').addEventListener('change', (e) => {
    settings.cleanClipboard = e.target.checked; saveSettings(settings);
  });
  $('showFloatingBtn').addEventListener('change', (e) => {
    settings.showFloatingBtn = e.target.checked; saveSettings(settings);
  });
  $('siteUnlock').addEventListener('change', (e) => toggleSite('unlock', e.target.checked));
  $('siteBeautify').addEventListener('change', (e) => toggleSite('beautify', e.target.checked));

  $('btn-copy').addEventListener('click', () => {
    sendToContent({ action: 'copySelection' }, () => close());
  });
  $('btn-force').addEventListener('click', () => {
    sendToContent({ action: 'forceUnlock' }, (resp) => {
      setStatus(resp && resp.ok ? 'on' : 'warn',
        resp && resp.ok ? '已强制解锁本页' : '解锁失败(可能受 CSP 限制)',
        $('status-host').textContent);
    });
  });
  $('btn-options').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

function sendToContent(message, cb) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab) { cb && cb(null); return; }
    try {
      chrome.tabs.sendMessage(tab.id, message, (resp) => {
        void chrome.runtime.lastError;
        cb && cb(resp);
      });
    } catch (e) {
      cb && cb(null);
    }
  });
}

function queryState() {
  chrome.runtime.sendMessage({ action: 'getActiveTabState' }, (resp) => {
    if (!resp || !resp.ok || !resp.content) {
      setStatus('warn', '当前页未注入脚本', resp && resp.tab ? safeHost(resp.tab.url) : '');
      settings = DEFAULT_SETTINGS;
      render();
      return;
    }
    const c = resp.content;
    settings = c.settings || settings || DEFAULT_SETTINGS;
    currentSite = c.site || null;

    const host = safeHost(resp.tab.url);
    if (c.mainWorldReady) {
      setStatus(settings.masterEnabled ? 'on' : '',
        settings.masterEnabled ? '已启用 · 主世界注入就绪' : '总开关已关闭', host);
    } else {
      setStatus(settings.masterEnabled ? 'warn' : '',
        settings.masterEnabled ? '已启用 · 兜底注入模式' : '总开关已关闭', host);
    }
    render();
  });
}

function safeHost(url) {
  try { return new URL(url).hostname; } catch (e) { return ''; }
}

document.addEventListener('DOMContentLoaded', () => {
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  loadSettings().then((s) => {
    settings = s;
    render();
    queryState();
  });
  bindEvents();
});
