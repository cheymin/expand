/**
 * options.js —— 设置页逻辑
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

const SITE_LIST = [
  { id: 'csdn',     name: 'CSDN',         host: 'csdn.net' },
  { id: 'zhihu',    name: '知乎',         host: 'zhihu.com' },
  { id: 'bilibili', name: '哔哩哔哩专栏', host: 'bilibili.com' },
  { id: 'xhs',      name: '小红书',       host: 'xiaohongshu.com' },
  { id: 'douyin',   name: '抖音',         host: 'douyin.com' },
  { id: 'juejin',   name: '掘金',         host: 'juejin.cn' },
  { id: 'jianshu',  name: '简书',         host: 'jianshu.com' },
  { id: 'wenku',    name: '百度文库',     host: 'wenku.baidu.com' }
];

const $ = (id) => document.getElementById(id);
let settings = null;

function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
      const merged = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      ['masterEnabled', 'generalUnlock', 'cleanClipboard', 'showFloatingBtn']
        .forEach((k) => { merged[k] = stored[k] ?? DEFAULT_SETTINGS[k]; });
      merged.sites = {};
      SITE_LIST.forEach((s) => {
        const cur = stored.sites && stored.sites[s.id];
        merged.sites[s.id] = {
          unlock: cur ? !!cur.unlock : DEFAULT_SETTINGS.sites[s.id].unlock,
          beautify: cur ? !!cur.beautify : DEFAULT_SETTINGS.sites[s.id].beautify
        };
      });
      resolve(merged);
    });
  });
}

function save() {
  return new Promise((resolve) => chrome.storage.local.set(settings, resolve));
}

function render() {
  $('masterEnabled').checked = settings.masterEnabled;
  $('generalUnlock').checked = settings.generalUnlock;
  $('cleanClipboard').checked = settings.cleanClipboard;
  $('showFloatingBtn').checked = settings.showFloatingBtn;

  const disabled = !settings.masterEnabled;
  ['generalUnlock', 'cleanClipboard', 'showFloatingBtn'].forEach((id) => $(id).disabled = disabled);

  const body = $('site-body');
  body.innerHTML = '';
  SITE_LIST.forEach((s) => {
    const cfg = settings.sites[s.id] || { unlock: true, beautify: false };
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td><div class="site-name">' + s.name + '</div>' +
        '<div class="site-host">' + s.host + '</div></td>' +
      '<td class="chk"><label class="switch"><input type="checkbox" data-site="' + s.id + '" data-key="unlock"' +
        (cfg.unlock ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span class="slider"></span></label></td>' +
      '<td class="chk"><label class="switch"><input type="checkbox" data-site="' + s.id + '" data-key="beautify"' +
        (cfg.beautify ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span class="slider"></span></label></td>';
    body.appendChild(tr);
  });
}

function bind() {
  $('masterEnabled').addEventListener('change', (e) => {
    settings.masterEnabled = e.target.checked;
    save().then(render);
    toast(settings.masterEnabled ? '已开启' : '已关闭');
  });
  ['generalUnlock', 'cleanClipboard', 'showFloatingBtn'].forEach((id) => {
    $(id).addEventListener('change', (e) => {
      settings[id] = e.target.checked;
      save();
    });
  });

  $('site-body').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.site) {
      const cfg = settings.sites[t.dataset.site] || {};
      cfg[t.dataset.key] = t.checked;
      settings.sites[t.dataset.site] = cfg;
      save();
    }
  });

  $('btn-all-on').addEventListener('click', () => {
    SITE_LIST.forEach((s) => {
      settings.sites[s.id] = { unlock: true, beautify: true };
    });
    save().then(render);
    toast('已全部开启');
  });

  $('btn-reset').addEventListener('click', () => {
    if (!confirm('确定恢复默认设置?')) return;
    settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    chrome.storage.local.set(settings, () => {
      render();
      toast('已恢复默认设置');
    });
  });
}

let toastTimer = null;
function toast(msg) {
  let el = $('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

document.addEventListener('DOMContentLoaded', () => {
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  loadSettings().then((s) => { settings = s; render(); bind(); });
});
