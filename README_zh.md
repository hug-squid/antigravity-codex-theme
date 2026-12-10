<div align="center">

<h1>antigravity-codex-theme（工作台增强维护分支）</h1>

<p><strong>基于开源项目 <code>antigravity-codex-theme</code> 的持续维护分支：在完全不修改上游 <code>core/</code> 的前提下，新增默认侧栏原地项目拖拽、<code>/</code> 与 <code>@</code> 菜单分类增强、聊天文件链接右键定位、Radix 下拉菜单防误屏蔽修复及扩展中文词库。</strong></p>

<p>
  <a href="./README.md">English</a> ·
  <a href="./README_zh.md">简体中文</a> ·
  <a href="./CHANGELOG.md">更新日志</a> ·
  <a href="#分支增强特性">分支增强特性</a> ·
  <a href="#架构设计">架构设计</a> ·
  <a href="#快速安装">快速安装</a> ·
  <a href="#测试与-ci">测试与 CI</a>
</p>

</div>

> **上游致谢与分支说明**：本仓库基于 MIT 协议 Fork 自 [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme)（`v1.5.9`）。上游 `core/` 目录保持 **100% 原封不动**（`verifyCoreIntegrity` 哈希校验零漂移），可随时无冲突同步上游更新；本分支全部迭代增强均收敛在 [`enhancements/`](./enhancements/) 目录中，编译输出至可升级保留的 `user/` 运行层。

---

## 分支增强特性

![](assets/enhancements-showcase.png)

### 1. 默认原生左侧栏原地项目拖拽 + 动态视图双向同步
源码位于 [`enhancements/ui/sidebar-project-view.js`](./enhancements/ui/sidebar-project-view.js)：

- **几何矩形命中绕过 React 拖拽护盾**：原生拖拽开始约 16ms 后，Antigravity 会为列表加上 `pointer-events: none` 并挂载全屏 `[data-testid="pointer-drag-shield"]`。本模块通过 `getBoundingClientRect()` 对 `[data-sidebar-section-drop-id]` 项目标题及展开的子行做实时几何命中，完全免疫透明遮罩阻塞。
- **安全的 Redux 乐观更新**：松手后通过 `setTimeout(..., 20)` 派发 `trajectorySummaries/applyOptimisticAnnotation` 写入 `projectId`（不拦截 `pointerup` 冒泡，确保原生拖拽状态正常退出）。
- **边界保护与细节打磨**：
  - 自动过滤 `pinned`、状态分组、位置分组及同项目内排序，不干扰原生置顶/同组拖动；
  - 拖到折叠的项目文件夹上自动高亮提示（`移入「项目名」`）并自动展开目标文件夹；
  - 提供 3.6 秒**一键撤销**气泡提示，多段连续拖拽仍保留原始归属（`originals`），并通过 `store.subscribe()` 在流式刷新后幂等重同步；
  - 与 Codex **动态视图（Activity View）** 顶部投放条及项目角标双向联动。

### 2. `/` 与 `@` 菜单分类增强 + Radix 下拉菜单防漏翻修复
源码位于 [`enhancements/ui/mention-menu-enhancer.js`](./enhancements/ui/mention-menu-enhancer.js)：

- **分类筛选条与单行紧凑排布**：为 `/` 与 `@` 浮层注入 19 类快捷筛选胶囊栏，并自动适配浅色/深色主题。
- **本地化悬浮详情卡**：悬停菜单项延迟显示中文功能介绍，与键盘上下切换同步。
- **Radix 下拉菜单隔离保护**：在 `isUnsafeElementForNativePopover()` 中明确排除 `[role="menu"]` / `[role="menuitem"]` / `[role="dialog"]` 等原生交互菜单，且仅在词库实际命中时才写入 `data-agy-native-tip-zh="1"`，彻底解决「自定义侧边栏（Customize Sidebar）」展开项及子菜单被 `excludeI18n` 误跳过的问题。

### 3. 聊天文件链接极简右键菜单
源码位于 [`enhancements/ui/file-link-context-menu.js`](./enhancements/ui/file-link-context-menu.js)：

- 右键对话消息中的本地 `file:///` 链接、`<code>` 路径或 `[data-path]` 元素，弹出 Codex 风格极简菜单：
  - **在本地文件夹中打开 / 定位**（调用 `window.electronNative.revealInFilePicker`，自动剔除 `#L10-L20` 或 `:行号:列号` 后缀）；
  - **复制完整路径** / **复制所在文件夹路径**，附轻量提示条；
  - 严格跳过 `contentEditable`、`INPUT`、`TEXTAREA` 与 `.monaco-editor` 编辑区，不干扰正常输入。

### 4. 扩展中文词库与幂等编译同步器
源码位于 [`enhancements/sync-user-layer.js`](./enhancements/sync-user-layer.js) 与 [`enhancements/data/`](./enhancements/data/)：

- 在上游 `core/i18n.json`（`2,470` 条）基础上补充合并 `marketplace-zh-dict.json`、`command-zh-dict.json`、`zh-dict.json` 及本机已安装技能摘要（开箱即可合并 `730+` 条增补词条，总词典 `3,200+` 条），输出至 `user/i18n.override.json`。
- 运行时自动精简命令词典载荷（`compactCmdDictForRuntime`），生成 `user/custom.js`、`user/custom.css` 并维护 `user/config.json` 中的 `excludeI18n` 列表。

### 5. 提问卡片与思考强度局部精准汉化
源码位于 [`enhancements/ui/scoped-ui-i18n.js`](./enhancements/ui/scoped-ui-i18n.js)：

- 仅在交互提问卡片（`[data-testid="ask-question-*"]`）内将 `(Recommended)` 替换为 `（推荐）`、`Skip` 替换为 `跳过`、输入框占位符替换为 `其他（填写你的回答）`。
- 仅在模型选择器触发器、模型下拉菜单与 `[data-effort]` 思考强度子菜单内将 `Minimal` / `Low` / `Medium` / `High` / `Extra High` / `Max` 译为 `极低` / `低` / `中` / `高` / `超高` / `最高`，同时保持 `data-model-label` 与 `aria-label` 属性不变以兼容配额匹配，绝不误翻正文英文。
- 补充 `More options for <插件名>`、`Application Menu`、`Maximize Pane`、`Table options` 等 `aria-label` 汉化，关闭汉化时支持基于 `WeakMap` 一键无损还原。

### 6. 附赠通用技能：`/save`（一键轻量沉淀上下文）
源码位于 [`enhancements/skills/save/`](./enhancements/skills/save/)（提供英文版 [`SKILL.md`](./enhancements/skills/save/SKILL.md) 与中文版 [`SKILL.zh.md`](./enhancements/skills/save/SKILL.zh.md)）：

- 完全可选、跨平台（`Windows` / `macOS` / `Linux`）的通用手动技能，同时兼容 **Antigravity**、**Claude Code** 与 **Codex CLI**，零入侵 `core/`。
- 在准备 `/compact` 或新开对话前输入 `/save`（支持后接自然语言备注），自动将核心结论、运行现场、已排除路线及“下次开工第一步”沉淀至 `<project>/docs/<主题>-YYYY-MM-DD.md` 与 `docs/_INDEX.md`。
- 内置 `已定案 / 草稿断点` 状态隔离，防止未验证草稿污染项目稳定基线。

---

## 架构设计

```text
core/ (上游原版，零修改)
  ├── core/i18n.json
  ├── core/runtime/*.js
  └── core/daemon.mjs (CDP 热注入守护进程)
          ▲
          │ 热读取 user/ 层（互不侵染，升级保留）
enhancements/ (本分支增强源码)
  ├── data/ (zh-dict / command-zh-dict / marketplace-zh-dict)
  ├── ui/ (sidebar-project-view / mention-menu-enhancer / file-link-context-menu / scoped-ui-i18n)
  └── sync-user-layer.js  ──▶  ~/.gemini/antigravity/codex-theme/user/
```

---

## 快速安装

> **前置要求**：**Node.js >= 22.13.0** 与 Google Antigravity（`2.30.x` ~ `2.39.0+`，支持 macOS / Windows / Linux）。

```bash
# 1. 克隆本仓库
git clone https://github.com/hug-squid/antigravity-codex-theme.git
cd antigravity-codex-theme

# 2. 部署上游核心层到 ~/.gemini/antigravity/codex-theme
node install.mjs install

# 3. 编译并同步分支增强模块到 user/ 层
npm run sync:enhancements

# 4. 热注入运行中的 Antigravity 并检查状态
node --disable-warning=ExperimentalWarning install.mjs verify
node --disable-warning=ExperimentalWarning install.mjs doctor
```

- 卸载或还原：执行 `node install.mjs uninstall` 即可停止后台服务并恢复英文原版界面。

---

## 测试与 CI

```bash
# 检查上游核心模块语法
npm run check

# 检查分支增强模块语法
npm run check:enhancements

# 运行全量单元测试（上游套件 + 分支增强套件）
npm test

# 仅运行分支增强单元测试
node --disable-warning=ExperimentalWarning --test tests/enhancements-*.test.mjs
```

---

## 开源协议与致谢

本项目沿用上游 [MIT License](./LICENSE)。核心框架、主题体系、用量分析、实时统计与活动视图基础均归功于上游仓库 [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme) 及各位社区贡献者（详见上游仓库说明）。
