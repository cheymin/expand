# 复制解锁 & 网站优化助手

一个 Manifest V3 浏览器扩展,解除各网站的**复制 / 选择 / 右键**限制,并对特定站点提供**阅读美化与去广告**优化。兼容 **Chrome / Edge / Via 浏览器**。

## 功能

- 通用:解除 `user-select: none`、`oncontextmenu`、`onselectstart`、`oncopy`、`ondragstart` 等所有限制;右键菜单 / Ctrl+C / Ctrl+A 全部恢复
- 复制时清除站点注入的"原文地址…"版权尾巴,只复制你选中的纯文本
- 针对站点美化:去侧栏、去广告、去登录弹窗、加宽正文、自动展开折叠内容、显示完整代码
- 悬浮快捷按钮(可选):一键复制选中 / 正文
- 右键菜单:复制选中内容 / 强制解锁本页 / 打开设置

## 支持站点

| 站点 | 复制解锁 | 阅读美化 |
|------|:--------:|:--------:|
| CSDN / ITEYE | ✓ | ✓ |
| 知乎 | ✓ | ✓ |
| 哔哩哔哩专栏 | ✓ | ✓ |
| 小红书 | ✓ | ✓ |
| 抖音(网页版) | ✓ | 可选 |
| 掘金 | ✓ | ✓ |
| 简书 | ✓ | ✓ |
| 百度文库 | ✓(有限) | 可选 |

其它任意网站默认走"通用解锁",自动解除复制 / 选择 / 右键屏蔽。

## 安装

### Chrome / Edge(开发者模式)

1. 下载 / 克隆本仓库到本地
2. 打开 `chrome://extensions`(Edge 为 `edge://extensions`)
3. 右上角打开「开发者模式」
4. 点击「加载已解压的扩展程序」,选择本项目根目录
5. 扩展即生效;点击工具栏图标可调整开关

### Via 浏览器(安卓)

1. 将本项目打包为 zip(根目录直接是 `manifest.json`,**不要**多套一层文件夹)
2. Via:菜单 → 设置 → 浏览器脚本/扩展 → 扩展 → 从文件安装,选择 zip
3. 或将 zip 放到可访问的 URL,用「从 URL 安装」

> Via 基于 Android 系统 WebView。若 WebView 较新(支持 `world:"MAIN"`),走主世界注入;否则扩展自动回退到 `<script>` 标签兜底注入。两种方式均配合 CSS 解锁,保证可用。

## 使用

- 默认安装即生效,无需配置
- 点击工具栏图标:切换总开关 / 通用开关 / 当前站点开关,或「复制选中」「强制解锁本页」
- 右键页面:快速操作
- 设置页:批量管理站点开关、恢复默认

## 权限说明

| 权限 | 用途 |
|------|------|
| `storage` | 保存用户设置 |
| `tabs` | 读取当前标签页 URL/标题,与内容脚本通信 |
| `contextMenus` | 右键菜单 |
| `host_permissions: *://*/*` | 在所有网站注入解锁脚本(通用复制解锁所需) |

扩展不收集任何数据,不联网,全部处理在本地完成。

## 文件结构

```
├── manifest.json        扩展清单(MV3)
├── inject.js            主世界注入:解除页面 JS 级复制/右键/选择限制
├── content.js           隔离世界主入口:设置、站点识别、JS 增强、Via 兜底注入、悬浮按钮
├── background.js        Service Worker:右键菜单、安装初始化
├── styles/content.css   选择解锁 + 各站点美化样式(<html> class 门控)
├── popup.html/css/js    工具栏弹窗
├── options.html/css/js  设置页
├── icons/               图标(16/32/48/128 PNG + SVG)
└── tools/gen-icons.py   图标生成脚本(纯 Python,无依赖)
```

## 工作原理

1. **主世界注入**(`inject.js`,`world:"MAIN"`):在页面 JS 执行前,中和 `Event.prototype.preventDefault` / `stopImmediatePropagation` 对复制相关事件的拦截,清空 `document.on*` 处理器并使其 setter 失效,在 `copy` 事件捕获阶段写入纯净选中内容。
2. **CSS 解锁**(`content.css`,门控 `html.cu-unlock`):`user-select: auto !important` 覆盖所有限制。
3. **站点增强**(`content.js` 中的 `ENHANCERS`):移除"登录后复制"按钮、代码遮罩、登录弹窗,自动展开折叠内容。
4. **Via 兜底**:检测主世界是否就绪,未就绪则用 `<script>` 标签注入等价代码(应对 CSP 严格站点失败时仅靠 CSS 解锁)。

## 重新生成图标

```bash
python3 tools/gen-icons.py
```
