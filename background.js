/**
 * background.js —— Service Worker (MV3)
 *
 * 职责:
 *   1) 安装时写入默认设置
 *   2) 注册右键菜单:复制选中 / 强制解锁本页 / 打开设置
 *   3) 转发菜单点击到当前标签页的 content.js
 *   4) 监听来自 popup 的"获取当前标签状态"请求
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

// ---------- 安装 / 更新:初始化默认设置 ----------
chrome.runtime.onInstalled.addListener((details) => {
  chrome.storage.local.get(DEFAULT_SETTINGS, (existing) => {
    const merged = Object.assign({}, DEFAULT_SETTINGS, existing || {});
    // 合并 sites 子对象,避免新增站点缺失
    merged.sites = Object.assign({}, DEFAULT_SETTINGS.sites, existing?.sites || {});
    chrome.storage.local.set(merged);
  });

  // 创建右键菜单
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'cu-copy-selection',
        title: '复制解锁:复制选中内容',
        contexts: ['selection', 'page']
      });
      chrome.contextMenus.create({
        id: 'cu-force-unlock',
        title: '复制解锁:强制解锁本页',
        contexts: ['page', 'frame']
      });
      chrome.contextMenus.create({
        id: 'cu-options',
        title: '复制解锁:打开设置',
        contexts: ['page']
      });
    });
  } catch (e) {}

  if (details.reason === 'install') {
    // 首次安装可打开选项页(注释掉以免打扰,用户可从弹窗进入)
    // chrome.runtime.openOptionsPage();
  }
});

// ---------- 右键菜单点击 ----------
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id < 0) return;
  if (info.menuItemId === 'cu-copy-selection') {
    sendToTab(tab.id, { action: 'copySelection' });
  } else if (info.menuItemId === 'cu-force-unlock') {
    sendToTab(tab.id, { action: 'forceUnlock' });
  } else if (info.menuItemId === 'cu-options') {
    chrome.runtime.openOptionsPage();
  }
});

// ---------- 工具:向标签页 content.js 发消息(失败静默) ----------
function sendToTab(tabId, message) {
  try {
    chrome.tabs.sendMessage(tabId, message, () => {
      void chrome.runtime.lastError; // 忽略"未收到消息"错误
    });
  } catch (e) {}
}

// ---------- 监听 popup 请求:获取当前标签信息(中转,便于未来扩展) ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.action === 'getActiveTabState') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab) { sendResponse({ ok: false }); return; }
      try {
        chrome.tabs.sendMessage(tab.id, { action: 'getState' }, (resp) => {
          const err = chrome.runtime.lastError;
          sendResponse({
            ok: true,
            tab: { id: tab.id, url: tab.url, title: tab.title },
            content: err ? null : resp
          });
        });
      } catch (e) {
        sendResponse({ ok: false, error: String(e) });
      }
    });
    return true; // 异步响应
  }
});
