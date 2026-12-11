# 个人工作台 · 游戏活动管理（Tauri 2 + Vue 3 + TypeScript）

面向单人使用的桌面端游戏活动管理工作台，按 `doc/` 下的 PRD、UX 交互文档与 UI 视觉规范实现。

## 1. 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 桌面壳 | Tauri 2 | Rust 端只做窗口与通知插件注册，前端产物由系统 WebView 渲染；安装包体积远小于 Electron |
| 前端框架 | Vue 3.5 + TypeScript | 组合式 API，`vue-tsc` 严格模式（`strict` + `noUnusedLocals`） |
| 构建 | Vite 6 | 开发端口固定 `1420`，供 `tauri.conf.json` 的 `devUrl` 使用 |
| 状态 | 轻量响应式仓库 | `src/store/workspace.ts` 单一数据源 + 计算属性，无额外状态库 |
| 持久化 | SQLite（`tauri-plugin-sql`）+ 版本化迁移 | 库文件 `workbench.db` 落在应用配置目录，表结构由 `src-tauri/migrations` 的 Rust 迁移创建；浏览器预览自动退回 `localStorage` |
| 桌面通知 | `@tauri-apps/plugin-notification` | 浏览器预览环境自动降级到 Web Notification，并如实反馈授权状态 |
| 运行约束 | `tauri-plugin-single-instance` + 系统托盘 | 重复启动只唤醒已有窗口；关闭窗口按偏好询问 / 收进托盘 / 退出 |
| 开机自启 | `tauri-plugin-autostart` | 写入当前用户 Run 项，带 `--autostart` 参数静默驻留托盘，不抢焦点 |
| 快捷键 | `tauri-plugin-global-shortcut` | 默认 `Ctrl+Alt+N`，用户可在配置中心换绑；Rust 侧先注销旧键再注册新键，冲突时回滚 |
| 自动更新 | `tauri-plugin-updater` + `tauri-plugin-process` | minisign 校验更新包签名，NSIS 被动安装，安装后重启；浏览器预览如实标记为不支持 |

## 2. 运行

```bash
npm install
npm run dev        # 浏览器预览（http://127.0.0.1:1420）
npm run tauri:dev  # 桌面端开发（需 Rust 工具链 + WebView2）
npm run build      # 类型检查 + 前端产物
npm test           # 核心业务规则测试（Vitest + jsdom，11 个用例）
npm run tauri:build          # 打包桌面安装包（不含更新签名）
npm run tauri:build:updater  # 打包并生成更新签名（需 TAURI_SIGNING_PRIVATE_KEY）
npm run sign:windows         # 用 Authenticode 证书签名已构建产物（需 WINDOWS_SIGN_CERT）
npm run release:latest       # 生成 latest.json（需 UPDATE_BASE_URL）
npm run build:github -- --repo owner/repo   # 以 GitHub Releases 为更新源本地打包

# 产物目录（已 gitignore）
release/PersonalWorkbench_<版本>_x64-setup.exe        安装包
release/PersonalWorkbench_<版本>_x64-setup.exe.sig    更新签名
release/latest.json                                   更新清单（上传用）
release/SHA256SUMS.txt                                安装包校验和
```

前置环境：Node ≥ 20、Rust ≥ 1.77、Windows 需 WebView2 Runtime（Win11 自带）。

## 3. 目录结构

```
src/
  components/     # 通用组件：GlassDrawer 抽屉、AppIcon 图标、Toast、Confirm、Delay、图表等
  composables/    # 导航与抽屉栈、Toast、桌面通知能力探测
  data/           # SQLite 访问层（sqlite.ts）、差异同步与导入导出（db.ts）、示例数据
  drawers/        # 活动、任务、业务、任务模板、属性字段五类抽屉
  pages/          # 首页、业务、活动、任务、提醒、配置中心
  store/          # 业务规则：批量生成任务、提醒调度、统计口径、状态推导
  styles/         # Design Token 与全局组件样式
  types/          # 实体类型（与 PRD 第 6 节一一对应）
src-tauri/        # Tauri 2 配置、Rust 入口、SQLite 迁移（migrations/）、权限、图标
```

## 4. 已实现的业务能力

- **游戏业务**：新增/编辑/归档/恢复；**自定义字段**在配置中心「业务字段」里定义（名称 / 英文标识 / 类型：文本、数字、链接、日期、单选、开关 / 是否必填），业务表单与详情按定义动态渲染，默认提供中文名、英文名；支持自定义图标（填在线图片 URL，留空回退首字母色块）；业务卡片展示关联活动、待办、逾期与专属模板数；业务详情抽屉可查看关联活动与专属模板。
- **活动管理**：列表 + 搜索 + 业务/状态/时间范围/指定日期筛选；创建活动四步抽屉（基础信息 → 自定义属性 → 任务模板 → 确认），基础信息含活动总周期与开发 / 测试 / 上线阶段周期；活动状态选项在配置中心「活动状态」里维护（内置 9 个不可删、可改文案与颜色，可新增自定义状态）；手动指定的状态优先于按时间推导，可随时「恢复自动」；自动模式按**当前时间实时推导**，无需重新保存即可随阶段自动切换（筹备中 → 开发中 → 测试中 → 上线中 → 已下线，阶段只填开始时间时按下一阶段起始自动衔接，无阶段配置的老活动仍按总周期显示筹备中 / 进行中 / 已结束），全局时钟每 30 秒刷新一次、窗口回到前台立即校准；活动详情四个 Tab（基本信息 / 任务清单 / 时间计划 / 活动记录）。活动列表缩略图优先展示所属游戏业务的自定义图标。
- **批量生成任务**：勾选多个模板中的多个任务项，按「相对活动开始日期的偏移天数」计算开始/截止时间，生成后为独立记录；任务记录保留 `sourceTemplateId` 仅作溯源，修改模板不会回写历史任务。
- **活动不归属业务**：创建、编辑、筛选（含“未归属”选项）、详情、首页列表全链路支持 `businessId = null`。
- **任务管理**：跨活动汇总、全部/今日/近期/逾期/已完成快捷筛选、状态/活动/业务/关键词筛选；行内完成、详情抽屉完成/取消/重新打开/延期/备注；任务必须关联活动。
- **提醒**：一个任务多条提醒（开始/截止/自定义/逾期），保存时去重；触发时可按开关推送到自定义 Webhook（JSON：`event/task/activity/reminder/message`，由 Rust 侧 reqwest 发送，不受跨域限制），配置中心可一键发测试消息；任务完成或取消后未触发提醒自动失效，已触发记录保留；应用运行期每 20 秒调度一次，触发写入站内通知并按授权状态发送桌面通知；启动时补记错过的提醒。
- **提醒中心**：今日 / 即将 / 逾期 / 历史分组，按时间排序，单条标记处理与批量标记处理，跳转关联任务。
- **首页**：统计口径全部来自真实数据（PRD 第 9 节），完成率分母为 0 时返回 0%；完成率按近 7 天已完成/应处理计算；趋势图取近 7 天完成数；提醒日历标记活动起止与待处理提醒。
- **首页阶段推进**：三块倒计时「距开发 / 距测试 / 距上线」取各自最近一个未开始的阶段（活动名 + 日期，点击直达活动详情）；「当前阶段」看板把活动按实时状态分到 **开发中 / 测试中 / 上线中** 三列，显示业务图标、活动名与阶段剩余天数（未设结束时间显示「未设结束」，超期显示「超期 n 天」）；下方「即将到来」按未来 14 天窗口列出即将测试 / 即将上线 / 即将下线的活动与剩余天数（3 天内高亮，0 天显示「今天」）。仅配置总周期的老活动按「上线开始 = 总周期开始、下线 = 总周期结束」参与倒计时。
- **配置中心**：属性定义 CRUD（7 种字段类型、作用域、必填、选项）、属性模板（字段组合）、任务模板（模板项可增删排序、偏移天数与时间、启用/停用）、提醒偏好、通知授权状态、数据导出/导入/重置。
- **交互规范**：右侧悬浮玻璃抽屉统一 Header/Overview 独立滚动 Body/固定 Footer；ESC/遮罩关闭；有未保存修改时二次确认；关闭后焦点归还；Tab 焦点限制在抽屉内；空状态、无结果、成功/失败 Toast、危险操作二次确认。
- **全局快捷键**：`Ctrl+Alt+N` 唤起窗口并直接打开「新建任务」抽屉，名称框自动聚焦；首页日历点某天会跳到活动管理并按该日期筛选。
- **全新安装**：空库启动，首页展示“从零开始”引导（创建业务 → 创建活动 → 生成任务）与「载入示例数据」入口；统计全部为 0，空列表给出对应 CTA。
- **后台驻留**：点窗口关闭按钮（X）默认弹出「最小化到托盘 / 退出应用」选择，可勾选记住；托盘左键恢复窗口，右键菜单可「打开工作台 / 退出应用」；重复启动 exe 也会把已有窗口叫回来。需要彻底退出时也可用「配置中心 → 数据管理 → 退出应用」。
- **托盘角标**：有未读通知（或没有未读但有今日/逾期提醒）时，托盘图标换成带红点的版本，tooltip 显示具体条数；全部读完后自动还原。
- **开机自启**：配置中心开关控制，开启后登录 Windows 即以 `--autostart` 静默启动到托盘，不弹窗抢焦点。

## 5. 数据与规则要点

- 存储：SQLite 采用 13 张表（`businesses`、`activities`、`attribute_definitions`、`attribute_templates`、`task_templates`、`task_template_items`、`tasks`、`task_reminders`、`task_activity_logs`、`notifications`、`activity_attribute_values`、`preferences`、`app_meta`），外键只声明关系不做级联，删除由同步层按“子表先删”显式执行。
- 写入：内存 `reactive Database` 是唯一数据源，改动后 240ms 去抖做差异同步——按表比对 JSON，仅对变化的表执行 `INSERT … ON CONFLICT DO UPDATE` 与必要删除，父表先写、子表先删，外键始终成立。
- 启动：`initDatabase()` 读全库 → 空库时优先导入旧 `localStorage` 快照（一次性迁移）再退回示例数据；`main.ts` 等数据就绪后才挂载界面，首屏统计即真实值。
- 实体：`GameBusiness`、`Activity`、`AttributeDefinition`、`AttributeTemplate`、`ActivityAttributeValue`、`TaskTemplate`（含 `TaskTemplateItem`）、`ActivityTask`、`TaskReminder`、`TaskActivityLog`、`AppNotification`，字段与 PRD 第 6 节一致，均含 `id/createdAt/updatedAt`，软删除使用 `archivedAt`。
- 状态：任务主状态 `todo/doing/done/cancelled`，逾期为派生状态（`dueAt < now` 且未完成/未取消），不可手动设置；活动状态 `planning/developing/testing/online/offline/ongoing/ended/archived/cancelled`，创建/编辑时按时间自动推导，用户手动改过后以用户选择为准。活动可配置多段时间：活动总周期 + 开发 / 测试 / 上线阶段周期；配置了阶段周期时，状态按当前命中窗口显示开发中 / 测试中 / 上线中，全部结束后为已下线；仅有总周期时保持筹备中 / 进行中 / 已结束。
- 提醒失效：任务进入 `done`/`cancelled` 时，该任务所有 `pending` 提醒置为 `cancelled`，调度器跳过已完成任务。
- 时间：统一存 ISO（带时区），展示与输入一律走 `utils/date.ts` 的本地时区转换。

## 6. Assumptions（文档未定义处的取舍）

1. **读取全库入内存，写入去抖差异同步**：个人级数据量（千级行）下，一次性读全库比逐页查询更简单，也让既有响应式仓库与统计口径无需改写；写入按表比对差异，避免每次改动全量重写。数据量升到十万级时应改为按页查询 + 逐实体写。
2. **应用运行期提醒**：按 PRD MVP 限制，调度在应用进程内完成；关闭应用后不推送，界面已明示该限制与后续接入后台调度的位置。
3. **生成前微调任务**：PRD 标注“如产品实现支持”，本期未做逐条改名，创建后可在任务抽屉中修改，且不影响模板。
4. **主题**：仅实现浅色主题（UI 规范要求浅色优先），未开放深色切换。
5. **删除策略**：活动与业务使用归档（软删除），任务使用取消状态，均不做物理删除；配置中心的模板与属性字段为物理删除，并给出“不影响已生成任务”的确认提示。
6. **示例数据不随安装包分发**：全新安装是空库（没有任何业务 / 活动 / 任务），首屏给出“从零开始”三步引导；`src/data/seed.ts` 只在用户主动点「载入示例数据」时写入，用于体验与验收。老版本用户升级时，`localStorage` 里的旧快照仍会一次性迁移进 SQLite，不会丢数据。
7. **抽屉宽度**：常规 460–520px（规范要求 440/460/520），高度为视口 `-24px`，窄窗口下最大 90vw。

## 7. 验证记录

- `npx vue-tsc --noEmit`：通过（strict 模式，无未使用变量）。
- `npm run build`：通过。
- `npm test`：11 个用例全部通过（Vitest + jsdom）。
- `cargo check` / `tauri build --debug`：通过；启动后 `%APPDATA%/com.personal.workbench/workbench.db` 生成，13 张表与示例数据齐全（迁移 v1 + 首次落库）。
- 端到端（通过 WebView2 调试端口驱动真实桌面窗口）：新建活动 → 查库确认 `activities` +4 条 `tasks` +8 条 `task_reminders` 落库；完成任务 → `tasks.status/completed_at` 更新；新建模板 → `task_templates` 与 `task_template_items` 各新增一行；重启后界面与库内数据一致。
- 重置数据 → 13 张表按“子表先删”清空并重写示例数据，`pragma foreign_key_check` 为空，无残留行。
- 旧数据迁移：清空库文件后重启，`localStorage` 中的快照被完整导入 SQLite（业务 / 活动 / 任务均在），导入后自动清除该 key。
- GitHub 更新配置生成：`node scripts/configure-update.cjs --repo owner/repo` 产出 endpoint 正确、缺参数时以退出码 2 报错；CI 工作流未在真实 GitHub runner 上跑过（账号 Actions 被停用）。
- GitHub 更新源实测：`latest.json` 与安装包已发布在 Releases，`curl` 直取 200；安装 0.1.6 后点「检查更新」返回“已是最新版本”，说明地址、重定向、JSON 解析与版本比较均通。
- 单实例：再次运行 exe 时第二个进程 105ms 内退出，进程数保持 1，原窗口被取消最小化并聚焦，继续操作后 `tasks` 仍为 17 行、外键校验为空。
- 后台驻留（debug 与 0.1.3 正式安装版各验一次）：向主窗口发送关闭指令后进程存活、主窗口隐藏（只剩 WebView/通知辅助窗口），再次启动 exe 后同一 PID 的主窗口恢复；「退出应用」确认后进程结束。
- 关闭行为三态：默认「询问」时关闭会停在前端弹窗（窗口保持可见），选“最小化到托盘 + 记住”后窗口隐藏且 `localStorage` 记录 `tray`，再次关闭不再弹窗；切到「直接退出」后关闭即结束进程（0.1.4 正式版复验）。
- 开机自启（debug 版实测）：开关打开后 `HKCU\...\Run` 写入 `PersonalWorkbench = <exe> --autostart`，关闭后条目被移除；带 `--autostart` 启动时进程存活但主窗口不显示。
- 托盘角标：`set_unread_badge` 在 3 / 0 / 9 三档调用均返回成功（真机图标切换与 tooltip 需肉眼确认）。
- 全新安装：清空本地数据后启动，业务/活动/任务均为 0，首页出现“从零开始”引导卡；`npm test` 中「不写入任何业务数据」用例通过；安装目录只有 `personal-workbench.exe` 与 `uninstall.exe`，不含任何数据库文件。
- 浏览器实测（Chrome，1440×900 与 1280×800）：创建活动四步流程 → 生成 4 个任务 → 完成一个任务 → 刷新后数据仍在；必填校验拦截生效；无控制台报错。
- 截图核对：首页、活动列表与详情、任务列表与详情、提醒中心、业务列表与详情、配置中心各 Tab、创建/模板/延期抽屉。

## 8. 测试

`npm test` 覆盖 PRD 里“改坏了就会出事”的规则，不做 UI 快照：

| 用例组 | 断言内容 |
| --- | --- |
| 活动创建 | 按模板偏移天数生成任务、保持模板项顺序、开始/截止落在本地时间；活动可无归属业务 |
| 模板解耦 | 改模板名与模板项不回写历史任务；删除模板仅清来源引用，任务保留 |
| 状态与提醒 | 完成/取消任务后未触发提醒立即失效；重新打开清空完成时间并写日志；延期同步顺延挂在旧截止时间上的提醒；重复时间点提醒去重 |
| 统计口径 | 待完成/逾期数与任务集合一致，完成率落在 0–100；归档业务后不计入运营业务且历史活动仍可访问 |

## 9. 发布、自动更新与签名

### 9.1 更新链路

- 客户端：启动 4 秒后静默检查一次，只有发现新版本才提示；「配置中心 → 版本与更新」可手动检查、下载、安装并重启，进度与错误如实展示（浏览器预览显示“不支持”而不是假按钮）。
- 服务端只需要一个静态 HTTPS 地址，托管 `latest.json` 与安装包：

```json
{
  "version": "0.1.3",
  "notes": "更新说明",
  "pub_date": "2026-11-25T12:00:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "<安装包 .sig 文件内容>",
      "url": "https://releases.example.com/personal-workbench/PersonalWorkbench_0.1.3_x64-setup.exe"
    }
  }
}
```

- 发布步骤：

```bash
# 1. 提升 package.json / tauri.conf.json / Cargo.toml 的版本号
# 2. 构建（自动生成 .sig，createUpdaterArtifacts 在 tauri.release.conf.json 里）
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/workbench.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<你的密码>"
npm run tauri:build:updater

# 3. 生成清单并上传 exe + latest.json
UPDATE_BASE_URL=https://releases.example.com/personal-workbench \
UPDATE_NOTES="本次更新内容" npm run release:latest
```

- 更新源写在 `tauri.conf.json` 的 `plugins.updater.endpoints`，**编译进安装包**。换域名必须发一个新版本；已安装的旧版仍指向旧地址，建议保留旧地址的跳转。
- 签名密钥：`npx tauri signer generate -w %USERPROFILE%\.tauri\workbench.key`。私钥只在本机/CI secret 中，泄露等于任何人都能发布“合法”更新；当前仓库使用的公钥已写入 `tauri.conf.json`。

### 9.2 代码签名（Authenticode）

```bash
WINDOWS_SIGN_CERT=C://keys//codesign.pfx WINDOWS_SIGN_PASSWORD=*** npm run sign:windows
```

- 脚本自动定位 Windows SDK 的 `signtool.exe`，对 `target/release/personal-workbench.exe` 与 `bundle/nsis/*.exe` 逐个签名，带 SHA256 时间戳，并对结果做一次 `verify /pa`。
- **受信任的签名需要购买 OV/EV 代码签名证书**，这是唯一能消除 SmartScreen“未知发布者”的方式；证书无法在本地凭空生成。
- 本项目实测过完整签名流程（自签名证书）：签名写入成功、时间戳有效，`Get-AuthenticodeSignature` 显示证书链不受信任——这是自签名证书的预期结果，换成真实证书即通过。
- 未签名的安装包功能不受影响，只是首次运行会出现 SmartScreen 提示。

### 9.3 用 GitHub Releases 做更新源

不打算自建发布服务器时，GitHub Releases 可以直接当更新源（仓库需为**公开**，私有仓库下载资产要 token，而 updater 不带鉴权）。

**当前仓库**：[asdljl/personal-workbench](https://github.com/asdljl/personal-workbench)（公开），已发布 v0.1.6，安装包与 `latest.json` 在 Releases 里。

**更新地址**（编译进安装包）：

```
https://github.com/asdljl/personal-workbench/releases/latest/download/latest.json
```

**一条链路两处生效**：

| 场景 | 命令 |
| --- | --- |
| 打 tag 自动发布（需 Actions 可用） | `git tag v0.1.7 && git push origin v0.1.7` |
| Actions 不可用时手动发布 | `npm run build:github -- --repo owner/repo` → `GITHUB_TOKEN=*** npm run release:publish` |

> 本仓库账号的 GitHub Actions 当前被停用（`Actions has been disabled for this user`），v0.1.6 是通过 `release:publish` 上传的。在账号 Settings → Actions 里恢复后，`.github/workflows/release.yml` 即可接管；两种方式产出的资产一致。

CI 见 `.github/workflows/release.yml`：Windows runner 上 `npm ci` → `npm test` → 生成更新配置 → `tauri-action` 构建 NSIS、签名、创建 Release，并上传安装包与 `latest.json`（`includeUpdaterJson` + `updaterJsonPreferNsis`）。

**首次接入步骤**：

```bash
# 1. 建仓库并推送（公开仓库；也可在网页端新建后添加 remote）
git init && git add -A && git commit -m "chore: init personal workbench"
gh repo create personal-workbench --public --source=. --remote=origin --push
# 或：git remote add origin https://github.com/<owner>/personal-workbench.git && git push -u origin main

# 2. 配置更新签名密钥（两个 secret，私钥内容不要提交到仓库）
gh secret set TAURI_SIGNING_PRIVATE_KEY < %USERPROFILE%\.tauri\workbench.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD

# 3. 打 tag 触发发布
git tag v0.1.6 && git push origin v0.1.6
```

**注意**：

- GitHub 的 `latest` 只指向「已发布且非预发布」的 release，草稿或 prerelease 不会被更新检查看到。
- 仓库改名/转移会让旧版安装包里写死的 endpoint 404，需要保留旧地址跳转，或发一个新版本把地址换掉。
- 每次发版前先改三处版本号（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`），CI 用 `tauri.conf.json` 的版本作为 tag 与安装包版本。
- 手动发布脚本可重复执行：同名资产存在会跳过，草稿发布会自动转正式。

### 9.4 已验证与未验证

| 项目 | 结果 |
| --- | --- |
| 更新清单获取与解析 | ✅ 本地 HTTPS/HTTP 服务实测 |
| 签名校验与防篡改 | ✅ 清单声明 0.1.2、签名属于 0.1.1 时被拒绝并报错 |
| 下载与进度 | ✅ 界面上报百分比，落盘到临时目录 |
| 安装器调用参数 | ✅ 日志确认 `/P /UPDATE /R /ARGS`，与手动执行一致 |
| 安装包升级 | ✅ 脱离测试宿主后执行同一安装包，文件版本从 0.1.0 → 0.1.2 |
| 应用内“点击安装 → 自动重启”闭环 | ⚠️ 未在本机跑通：自动化宿主会在主进程退出时回收其子进程，安装器随之中断；正常从开始菜单启动不处于该宿主 |
| 生产配置指向占位域名 | ✅ 界面如实报错 `error sending request for url (https://releases.example.com/...)`，不谎报“已是最新” |

> 建议上线前在一台普通机器上按 9.1 走一遍：装旧版 → 发布新版 → 点“检查更新 → 下载并安装”，确认自动重启后版本变化。

## 10. 未完成 / 已知限制

- 列表级骨架屏未做：首屏只有“正在打开本地数据库”启动态，列表读取是毫秒级，没有假加载。
- 虚拟滚动未做：个人级数据量下分页阈值远未达到，列表为一次性渲染。
- 未接入服务端：跨设备同步、云端备份恢复、后台调度属于 PRD 的 P2，当前数据只在本机 `workbench.db`，换机靠「导出 JSON / 复制库文件」。
- PRD 标注“如产品实现支持”的「生成前逐条调整任务」未做，生成后可在任务抽屉修改。
- 深色主题、日历高级视图（周/日、拖拽）未实现。
- 驻留托盘期间进程常驻（含 WebView，约占 100–200 MB 内存），这是“关闭不退出”的代价；托盘与开机自启只做了 Windows 桌面版，macOS/Linux 未适配。
- 托盘角标是红点而非数字（16px 托盘图标放数字不可读），具体条数放在 tooltip 里。
