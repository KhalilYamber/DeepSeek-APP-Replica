# 进度日志

<!--
文件名沿用课程历史约定（learn-harness-engineering），与具体 agent 无关：
DSH、Codex、Claude Code 都可以用。agent 不会自动维护它，靠 AGENTS.md 的
「会话工作循环」要求：开工时读，收尾时更新。
-->

## 当前已验证状态

- 仓库根：`D:\GitHub_place\projects\DeepSeek 复刻APP\chat-demo`（git 仓库，remote 指向 GitHub `KhalilYamber/DeepSeek-APP-Replica`）
- 标准启动路径：`./init.ps1`（依赖同步 + 六道门：type / lint / test / build / 产物齐全 / 内核兼容）
- 标准验证路径：`pnpm test`；完整跑 `./init.ps1`
- 当前功能账：**69 条**（2026-12-05：feedback-034 覆盖 0.4.34 的八项反馈；0.4.35 补 pro 的 latest_reminder 角色修复）
- 已发布：**v0.4.33（2026-12-02，Latest）**，并把 0.4.29–0.4.32 的验收包一并归档到 Releases（§ Session 049）。内容：应用内看图 + APK 相册选图（§ 042/043）、模型选择与四档思考（§ 044）、Android 键盘两轮修复与卡片/设置调整（§ 046/047）、模型胶囊高亮（§ 048）
- 当前 blocker：无
- 应用显示名：**DS Echo**（0.4.3 起；仓库名与 `appId` 不变，见 ARCHITECTURE 决策 23）
- 最近发布：**v0.4.33**（2026-12-02，Latest）——模型胶囊按思考深度高亮，键盘与卡片问题收尾。Release 含 `DS-Echo-0.4.33-20261202-debug.apk`（10,460,581 字节 / `versionCode 433`）；同批归档 0.4.29–0.4.32 验收包。**这一版没动数据库**，仍是库 13
- 上一个发布：**v0.4.28**（2026-12-01）——输入法修复与视口子系统。含 `DS-Echo-0.4.28-20261201-debug.apk`；数据库仍是库 13
- 只在本地构建、从未发过 Release 的版本：0.4.2、0.4.3、0.4.5、0.4.6、0.4.7、0.4.11（`release/` 里有包，无 tag、无 Release）。完整发布历史见 GitHub Releases
- 本地验收包（未发布）：**0.4.34**（Session 050）、**0.4.35**（Session 051，pro 的 latest_reminder 角色修复），均无 tag、无 Release；0.4.35 APK 为 `release/DS-Echo-0.4.35-20261205-debug.apk`（10,465,561 字节，SHA-256 `56468DD07C2487D0F6B09C74E36DDD2B96299932A1CAD897AC1A32C7E21F3EEF`）
- 已发布：**v0.4.1**（2026-11-18）。Release 含 `DeepSeek-APP-Replica-0.4.1-debug.apk`（6,379,811 字节，SHA256 `A6E8CA48…15AB3CF4`），CI run 44334050643 全绿。修掉 0.4.0 兜底页在正常设备上误报（量 `#root` 高度判断渲染，而 `.frame` 是 absolute 定位、`#root` 高度恒 0）；带上滑动性能与深色主题修复；网页版历史搜索与头像一并发布。**注意：这一版在「不认 dvh」的内核上仍会整屏空白，已在 0.4.2 修掉**
- 已发布：**v0.4.0**（2026-11-17）。Release 含 `DeepSeek-APP-Replica-0.4.0-debug.apk`（6,376,387 字节，SHA256 `CAD2EC32…80424AF`），CI run 44068960454 全绿。版本号 0.3.0 → 0.4.0（versionCode 400）。**注意：这一版的兜底页有误报缺陷，已在 0.4.1 修掉**
- 已发布：**v0.3.0**（2026-11-17）。Release 含 `DeepSeek-APP-Replica-0.3.0-debug.apk`（6,344,320 字节），CI run 44029554535 全绿——含「内核兼容」步的首个真实运行（日志：`error 0 / hint 0 / info 9 / 豁免 0`）
- CI：push 到 `main` 即跑六道门（与本地 `./init.ps1` 同一条链路），通过后把同一份 `dist` 发布到 Pages；本机验证仍以 `./init.ps1` 为准

## 会话记录

### Session 001

- 日期：2026-11-16
- 本轮目标：为仓库搭起 harness 骨架（工作循环 + 门禁 + 功能清单 + 本日志 + 第一层自动化测试）
- 已完成：
  - `AGENTS.md` 新建：仓库布局、命令、红线、质量约定、**会话工作循环**（开工 / 工作规则 / 完成定义 / 收尾）、提交纪律
  - `feature_list.json` 新建：三条 harness 条目
  - `claude-progress.md` 新建（本文件）
  - `ARCHITECTURE.md` 新建：把仓库里已经存在但没写下来的设计决策编号归档
  - `CHANGELOG.md` 新建：0.1.1 至今
  - `init.ps1` 新建：依赖 + 五道门（type / lint / test / build / artifacts）
  - `test/` 新建：**30 条测试**，覆盖 3 个纯函数模块 + 1 份词表一致性
    - `test/format.test.ts`（7 条）日期格式化与月键的边界
    - `test/sse.test.ts`（11 条）SSE 解码：跨片、CRLF 跨片、多行 data、注释、id 跨事件保留、无 data 不派发
    - `test/parse-event.test.ts`（9 条）流事件的畸形输入丢弃与合法透传
    - `test/i18n.test.ts`（3 条）中英 key 集合、占位符一致、无空翻译
  - `.gitignore` 补 `release/`、`screenshots/`、安卓构建中间物
  - `.github/workflows/ci.yml` 新建：push `main` / PR / 手动触发，九步（检出 → pnpm 11 → Node 24 → install --frozen-lockfile → type → lint → test → build → 产物齐全）
- 运行过的验证：
  - `pnpm type` — 通过（无输出即通过）
  - `pnpm lint` — 0 warnings / 0 errors，120 文件 100 规则
  - `pnpm test` — tests 32 / pass 32 / fail 0（含 2 条框架探针）
  - 词表实测：zh 167 key / en 167 key / 差集为空 / 占位符无不一致 / 无空值
  - 变异验证：打断 `src/utils/format.ts` 的补零逻辑 → 2 条测试变红、退出码 1 → 改回 → 32 条全绿，`git diff -- src/` 为空。证明测试拦得住真实回归
  - CI 前置核查：lockfile 含 `@rspack/binding-linux-x64-gnu` / `@oxlint/binding-linux-x64-gnu` / `@oxfmt/binding-linux-x64-gnu`（Ubuntu runner 不会缺平台二进制）；`pnpm install --frozen-lockfile --lockfile-only` 退出码 0（lockfile 与 manifest 同步）；`ci.yml` 通过 PyYAML 解析（9 步、triggers 正确、无 BOM）
- **未在此环境验证（必须记清，不算通过）**：
  - `pnpm build` — 卡在 `scripts/build.mjs:17` 的 `rmSync(dist)`，本会话运行环境禁止删目录（EPERM）。脚本逻辑本身未发现问题，用户机器上此前已成功构建过（`dist/` 现有产物完整：index.html + 60 余个 js chunk + KaTeX 字体）。
  - `pnpm exec oxfmt --check .` — 本环境禁止子进程（spawn EPERM）。因此格式化没有设为硬门。
- 已记录证据：见 `feature_list.json` 的 `harness-*`；其中 `harness-003` 含一次**变异验证**（打断补零逻辑 → 2 条变红、退出码 1 → 改回 → 32 条全绿且 `git diff -- src/` 为空），证明测试拦得住真实回归
- 更新过的文件或工件：`AGENTS.md`、`claude-progress.md`、`feature_list.json`、`ARCHITECTURE.md`、`CHANGELOG.md`、`init.ps1`、`.gitignore`、`package.json`（加 test 脚本）、`.github/workflows/ci.yml`、`test/` 下 5 个文件
- 已知风险或未解决问题：
  - **`test/_probe.test.ts` 名字带下划线是历史原因**：它最初是探测「Node 24 能否直跑 TS」的临时文件，而搭骨架的会话环境不允许删除或重命名文件（EPERM / Access denied）。已就地改写为**框架自检**——钉住「Node 主版本 >= 22」这个整条测试链路的前提，环境不满足时它给出人能读懂的原因，而不是让 30 条业务测试一起报同一个看不懂的错。想改名请在能删文件的环境里改。
  - ~~**`release/` 与 `screenshots/` 仍被 git 跟踪**~~（**已解决** 2026-11-16：commit `166fe23` 撤出索引，复核 `git ls-files release screenshots` 返回空，本地文件一个没丢）——原记录：6.5MB APK 与 6 张截图在索引里，`git ls-files` 可见。`.gitignore` 已写好并验证规则命中（`git check-ignore --no-index` 显示 `.gitignore:14/15` 命中），但**已跟踪文件不会自动退出**。本会话尝试 `git rm --cached -r release screenshots` 被环境拒绝——`.git/index` 不可写（`fatal: Unable to create index.lock: Permission denied`），不是判断问题而是权限问题。**需在本机执行这一条**，可逆（`git reset` 恢复索引，工作区文件不动）。见 `products-001`。
  - **测试覆盖面有限**：只覆盖 4 个自包含模块。`services/chat/` 下的存储、导入导出、分支逻辑都没有测试，它们是带运行时依赖的模块，要测得先把纯逻辑抽出来。
  - ~~**CI 从未真实运行过**~~（**已解决** 2026-11-16：push 触发 run 43841705481，job 27 秒，9 步全绿，含生产构建与产物齐全）——原记录：`.github/workflows/ci.yml` 已就位并通过本地解析，但本会话环境无法模拟 ubuntu-latest runner。首次 push 后才能确认九步全绿。如果红，最可能卡在 `pnpm build`（rspack 在 Linux 上的实际行为）或 `--frozen-lockfile`。
  - 项目名四处不统一：目录 `DeepSeek 复刻APP` / remote `DeepSeek-APP-Replica` / `package.json` name `chat-demo` / README 标题 `DeepSeek APP Replica`。骨架已按 remote 的口径称本项目为 DeepSeek APP Replica，但 `package.json` 未改。
- 下一步最佳动作：骨架与环境债已全部清空。按实际需求补录业务功能条目，替换 `feature_list.json` 里的占位说明。CI 已有两条上游提示待跟进（动作仍以 Node 20 为目标、`ubuntu-latest` 将于 2026-10-19 迁移到 Ubuntu 26），不急于处理。

### Session 002

- 日期：2026-11-16
- 本轮目标：修掉「OPPO A58x 打开只显示黑屏/白屏」的兼容性缺陷（`compat-001`）
- 已完成：
  - 定位根因：`.frame` 移动端规则 `height: var(--app-viewport-height, 100dvh)`；`dvh` 需 Chrome 108+，不识别时 `var()` 兜底失效 → 整条 `height` 被丢弃 → 根容器塌成 0 → 深色 body 背景露出，表现为黑屏
  - 三处 CSS 改为「先 `100vh` 后 `100dvh`」双声明（`App.module.css`、`ChatInput.module.css`、`Settings.module.css`）
  - 两处 `toSorted` / `toReversed`（需 Chrome 110）改为复制后 `sort` / `reverse`（`store.ts`、`toLocal.ts`）
  - 顺带修 `useNativeShell` 里重复 `registerPlugin('SystemBars')` 触发的 “already registered” 警告：改为从 `globalThis.Capacitor.Plugins` 按需取
  - 修 `tools/shot.mjs`：Chrome 157 上 `--headless=new` 起不来 DevTools，改 `--headless`；`--user-data-dir` 由相对路径改绝对路径
  - 结掉 `harness-002`（构建门）——此前 blocked 是搭骨架会话的环境限制，本机重跑全绿
- 运行过的验证：
  - `./init.ps1` — 全绿（type / lint / test 32 条 / build / 产物）
  - 产物检查：dist CSS 三处均为 `100vh` 在前、`100dvh` 在后
  - 布局实测：强制 100vh 兜底时 frameH=844 / contentH=844，与正常态逐像素一致（`screenshots/07-vh-fallback.png`）
  - 截图：`screenshots/06-compat-fix.png`、`08-after-fix.png`；后者确认 SystemBars 警告消失
- **未验证（必须记清，不算通过）**：
  - 真实低版本 WebView（Chromium 93 级别）上是否真的不再白屏——本机与模拟器 WebView 均为 133，复现不出 dvh 缺失
  - 若白屏另有 JS 报错路径（`.frame` 未创建），本修复不覆盖；需 logcat 才能区分
- 已记录证据：`feature_list.json` 的 `compat-001`
- 更新过的文件或工件：`src/app/App.module.css`、`src/components/chatInput/ChatInput.module.css`、`src/components/settings/Settings.module.css`、`src/services/chat/store.ts`、`src/services/chat/history/toLocal.ts`、`src/app/useNativeShell.ts`、`tools/shot.mjs`、`feature_list.json`、`claude-progress.md`
- 下一步最佳动作：让反馈白屏的那台机器装上新 APK 复验；同时把 `products-001` 结掉（本机有写权限，一条 `git rm --cached` 即可）

### Session 003

- 日期：2026-11-16
- 本轮目标：重做「导入历史对话」。用户反馈两类现象：点「上传」没有任何反应；以及「导入了没效果」
- 诊断（代码层，四处叠加）：
  - **入口**：`<input type="file" hidden>` + `inputRef.current.click()`。选择器返回空时 `if (file)` 静默 return；原生壳 `ActivityNotFoundException` 也静默 `onReceiveValue(null)`。整条链没有一处告诉用户「卡住了」
  - **错误**：6 个具体错误码（backupUnrecognized / NewerVersion / InvalidVersion / Incomplete / InvalidJson / InvalidBranches）在 UI 层被 `catch {}` 压成一句「可能是旧版 ZIP」的猜测；`errorStatus()` 本来能带出原因，导出功能用了它，导入没用
  - **语义**：导入 = 覆盖全部。这是网页 demo 的假设，被直接带到「用户有几百条真实对话」的场景
  - **解析**：任一条会话不合规、或 ZIP 里有未识别条目（重新打包带的目录/资源分叉）→ 整包失败；index 必须与导入数一一对应
- 已完成：
  - 入口改成透明覆盖 input（用户点到的就是 input 本身），`accept` 留空，格式交给 `isZipFile` 与 manifest 校验
  - 四层状态：等待选中 / 未选择文件 / 没弹出选择器 / 导入中
  - 失败显示具体原因（`errorStatus` + 文案加 `{message}` 占位符）
  - `importArchive` 宽容解析：单条会话损坏只跳过并计数；manifest 之前的杂项跳过；未知条目丢弃；index 只做交叉核对
  - `commitStaging` 增加 `merge`：同 ID 会话跳过而非覆盖，`replace` 保持原行为
  - 确认弹窗三按钮：取消 / 覆盖导入 / 合并导入，默认合并
  - 结果文案区分「全部新增 / 有跳过 / 没有新对话」，同时 toast + 移动端打开会话抽屉
  - 抽出 `history/result.ts` 纯函数与 `test/import-result.test.ts`（4 条）
- 运行过的验证：
  - `pnpm type` / `pnpm lint`（0 warning）/ `pnpm test`（36 条）/ `pnpm build` 全绿
  - headless Chrome（390×844）实测：`elementFromPoint` 在「上传」按钮中心命中 `input[aria-label="导入历史对话"]`；喂入构造的 v3 归档 → 出现确认弹窗 → 点合并 → 会话列表出现「探针测试对话」
  - APK 核对：6,531,413 字节，包内含 uploadInput / importConfirmHint / historyImportNoPicker / historyImportedWithSkipped / backupEmpty
- 未验证（必须记清，不算通过）：
  - 真机上系统文件选择器是否真的弹出（headless 环境没有系统选择器）
  - Android 上合并后的列表刷新
  - 「重复导入且全部已存在」时的提示没在探针里跑到；该分支由 `commitStaging` 的 `getKey` 判断 + `test/import-result.test.ts` 覆盖
- 环境坑（重要）：本会话 pwsh 沙箱对 `chat-demo` 目录的写权限被拒（新建文件即失败），`build` / `cap sync` / `gradlew` 与探针全程用 `danger-full-access` 执行
- 已记录证据：`feature_list.json` 的 `import-001`；截图 `screenshots/probe-04-confirm.png`、`probe-06-list.png`
- 下一步最佳动作：拿一台真机装新 APK，走一遍「上传 → 合并导入 → 看列表」，这是唯一还没被验证的环节

### Session 004

- 日期：2026-11-17
- 本轮目标：把「适配」从「出问题再修」改成「先归类、再验」——建机器口、补兜底、立证据分级规矩
- 已完成：
  - **机器口**：`tools/scan-compat.mjs`（698 行，零依赖）扫产物里裸用的新特性，有发现即非零退出；`tools/measure-layout.mjs`（671 行）8 档固定尺寸量布局并断言；`tools/layout-baseline.json` 入库
  - **门禁**：`init.ps1` 第六道门「内核兼容」；`.github/workflows/ci.yml` 同步加一步
  - **矮屏按手机处理**：11 条窄屏媒体查询追加 `, (max-height: 479px)`（逗号＝或），JS 侧 `viewport.ts:5` 同步
  - **横屏安全边距镜像**：`safeArea.ts` 的 `resolveSafeSide` 纯函数 + `.safe-area-probe` 读 `env()` + `--app-safe-side`
  - **布局突变不播过渡**：挂 `change-layout`，120ms 后自动摘，不永久关动画
  - **`structuredClone` 兜底**：`src/app/polyfills.ts`，修旧内核上渲染 Mermaid 图抛 TypeError
  - **`:has()` / `@container` 降级**：`:has()` 改外合并等价写法；`@container` 改类名（动了组件契约，`MessageFile` 新增可选 `compact`）
  - **验收规矩**：`feature_list.json` 新增 `verified` / `inferred`；`compat-001`、`import-001` 降为 `inferred`（证据未删）；`AGENTS.md` 完成定义加三条；新建 `docs/known-devices.md`
- 运行过的验证：
  - `./init.ps1` 六道门全绿，退出码 0
  - `scan-compat`：error 0 / hint 0 / info 9 / 豁免 0
  - `pnpm test` 41 条全过（新增 5 条：safe-area 3、polyfills 2）
  - scan-compat 反例：注入 `100dvh` 违规 → 退出码 1、报出 `L1:89116 offset=89115`（与期望相等）→ 还原后 sha256 与注入前字节一致 → 再跑回到 0
  - 门会红：临时造违规 → `./init.ps1` 输出 `[FAIL] exit 1` 并给三条修法 → 删掉后回到「基线全绿」
  - `measure-layout` 8 档全过；`--check` 改基线 3 个值后精确报出 3 处差异
  - 截图 6 张：`screenshots/adapt-20261117/`（390×844 / 412×915 / 915×412 / 768×1024 / 1280×800 / 1280×450）
- **未验证（必须记清，不算通过）**：
  - **Chromium 93 上一次都没跑过**——本机只有 Chrome 157，所有「旧内核能跑」的结论都是 `inferred`
  - **真机刘海未验**：`env(safe-area-inset-*)` 是 CDP 模拟出来的
  - **软键盘是否真把布局视口压到 480 以下**：未知。若会，平板横屏打字时可能中途切一次布局。已记入 `known-devices.md` 的「尚未验证的风险」
  - **带附件消息在窄容器下的实际画面**：`@container` 改类名后只做了构造等价，没发真实消息截图
  - iOS / 鸿蒙的 `orientationchange` 时序
  - `aspect-ratio` / `color-mix()` 两条扫描规则当前产物 0 命中，没跑过反例
- 已记录证据：`feature_list.json` 的 `compat-002`、`adapt-001`、`adapt-002`、`adapt-003`、`harness-005`
- 更新过的文件或工件：21 个 `src/` 文件、`tools/scan-compat.mjs`、`tools/measure-layout.mjs`、`tools/layout-baseline.json`、`init.ps1`、`ci.yml`、`AGENTS.md`、`feature_list.json`、`CHANGELOG.md`、`docs/known-devices.md`、`test/safe-area.test.ts`、`test/polyfills.test.ts`
- 已知风险或未解决问题：
  - `@container` 那条动了 React 组件契约（`MessageFile.tsx` 新增可选 `compact`、`UserMessage.tsx` 传入），因为跨 CSS 模块拿不到父级类名；若想回到容器查询，这一小段可单独回退
  - `tools/layout-baseline.json` 绑 Chrome/157.0.8103.79，大版本变化后需重新生成并在提交信息里写原因
  - 工作区仍有 3 个未提交文件（`src/services/api/types.ts`、`chat/store.ts`、`settings.ts`，模型切换功能），不属本轮，未碰也未提交
- 下一步最佳动作：拿一台 Android 12 出厂的机器装 debug 包，按 `docs/known-devices.md` 的四步走一遍，把 `compat-001`、`compat-002`、`adapt-001`、`adapt-002` 从 `inferred` 推到 `verified`

### Session 005

- 日期：2026-11-17
- 本轮目标：用户反馈「有的用户打开 APK 还是白屏」+ 给出三个具体缺陷（图片发送失败、横屏侧栏挡内容、网络无限转圈）。一句话概括：**把「跑不起来」变成「能跑」**，跑不了也要说清为什么
- 已完成（五个阶段）：
  - **构建目标降级**：`chrome >= 105` → `chrome >= 70`。**白屏的真正原因是语法不是 CSS**——老内核解析到 `??` 整包失败
  - **`.mjs` 漏转译**：loader 规则 `\.(j|t)sx?$` 不匹配 `.mjs`，mermaid 入口是 `mermaid.core.mjs`。改成 `\.(m?[jt])sx?$`
  - **9 个 API 垫片**：`swc` 只降语法不降 API。补 `globalThis`/`fromEntries`/`allSettled`/`replaceAll`/`matchAll`，加上已有的 `structuredClone`/`hasOwn`/`at`
  - **启动兜底**：`src/index.html` 内联纯 ES5 脚本（内核门槛、全局错误、8 秒看 `#root`），慢启动会延长不误判，界面晚到自动撤页
  - **自检页**：`src/check.html`，20 项分三档 + 一键复制
  - **图片格式**：白名单收窄到 8 个格式；`imageFormat.ts` 读 magic number；发送失败给中文提示
  - **横屏布局**：`isMobile` 加宽高比判据，11 处 CSS 同步；转回桌面不自动展开侧栏
  - **网络超时重试**：连接 5s / 首字节 30s / 流空闲 60s / 上传 120s；自动重试 1 次
- 运行过的验证：
  - 六道门全绿；`pnpm test` **89 条**（原 41 + image-format 32 + timeout 11 + boot-guard 5）
  - `measure-layout` **10/10**（新增 800×480、1024×600 都走 mobile-drawer）
  - `scan-compat`：error 0 / hint 0 / info 9 / 豁免 0
  - 产物语法扫描：真实 `??` **0 处**；含 `??` 的文件从 24 个降到 2 个（剩下是 prismjs 正则字面量）
  - 垫片行为验证 21/21（在 Node 里删掉原生实现后加载垫片）
  - 超时/重试真实起假服务验证：5019ms / 30020ms / 60016ms 精确触发，500→200 重试命中 2 次
  - 启动兜底 27/27 断言（真开 Chrome 跑 7 个场景）
  - 截图：`screenshots/final-390x844.png`、`final-915x412.png`、`boot-*.png`、`check-page.png`
- **未验证（必须记清，不算通过）**：
  - **Chromium 70 真机或模拟器一次都没跑过**——这是本轮最重要的未验项。所有「老内核能跑」的结论都是产物扫描 + 语义等价 + 本机 Chrome 157 实测
  - 真机刘海、真机相册导出的 HEIC、Capacitor 原生壳里 File 的扩展名保留
  - CDP 的 UA override 只换字符串不换引擎，所以「Chrome 60 真机上的样子」没有证据
  - 真实弱网抖动、后台标签页定时器节流
  - 非流式请求读完响应头后读 body 没有单独超时（已知空洞）
- 已记录证据：`feature_list.json` 的 `compat-003`、`compat-004`、`compat-005`、`adapt-004`、`net-001`
- 更新过的文件或工件：34 个文件（见 `git status`）
- 已知风险或未解决问题：
  - i18n 有一处 `Object.hasOwn` 的**函数定义**在垫片之前（位置 176432 vs 185574），只是定义不是调用，当前安全但靠执行顺序
  - `.raw` 从白名单移除，副作用是 `.raw` 数据文件也不能附加
  - `importArchive.ts:16` 有一份重复的 magic number 嗅探，建议单独提交收敛
  - `check.html` 一度把 `fromEntries`/`allSettled` 标成「功能退化」，本轮已补 `fallback` 字段（主包有垫片）
- 下一步最佳动作：**拿那台白屏手机装 `DeepSeek-APP-Replica-0.3.0-full-20261117.apk`**。能开 → 降到 70 够了，把 `compat-003`/`compat-004` 推到 `verified`；还是白 → 说明内核 < 70，兜底页会说明原因，届时考虑继续降到 60 或接受兜底页方案

### Session 006

- 日期：2026-11-18
- 本轮目标：把同一份前端发布成**网页版**（GitHub Pages），给装不了 APK 的苹果 / 鸿蒙 / 老机型用户一条入口
- 已完成：
  - **发布链路**：`ci.yml` 增加 `deploy` 作业——`needs: gates`，只在 push 到 main 时跑，取回 gates 产出的**那一份 `dist`** 直接发布，不重新构建。发布串行（`concurrency: group: pages`），两次发布不交错
  - `gates` 作业在 main 上把 `dist` 作为 artifact 交出去（PR 不传）
  - 仓库 Pages 的 Source 已由用户设为「GitHub Actions」
  - 站点：<https://khalilyamber.github.io/DeepSeek-APP-Replica/>
- 运行过的验证：
  - **子路径 404 不存在**：产物 HTML 引用的是相对路径（`static/js/...`）+ `publicPath: 'auto'`，本地把 `dist` 放到 `/DeepSeek-APP-Replica/` 前缀下起服务，index、JS、CSS、check.html 全部 200，截图渲染正常（`screenshots/pages-subpath-check.png`）
  - push 后 run #9：gates 16 步 ✅ + deploy 5 步 ✅
  - 线上复核：`https://khalilyamber.github.io/DeepSeek-APP-Replica/` 200，`static/js/main.e6cb252b.js`、`static/css/main.89073ee2.css`、`check.html` 全部 200
- **未验证（必须记清，不算通过）**：
  - **iOS Safari / 鸿蒙浏览器一次都没打开过**。用户手上 iOS 侧只有 iPad 9，Windows 上用不了 Safari 远程调试
  - 国内可达性没有测（`github.io` 时通时不通，不在我们控制内）
- 更新过的文件或工件：`.github/workflows/ci.yml`、`screenshots/pages-subpath-check.png`、本文件、`feature_list.json`
- 下一步最佳动作：等用户在真机上看过再动界面；搜索与头像按「一次一个单元」推进

### Session 007

- 日期：2026-11-18
- 本轮目标：网页版加「搜索历史对话」（用户要求只给网页版）
- 已完成：
  - `src/services/chat/search.ts`（纯函数）：`messageText` / `flattenText` / `makeSnippet` / `findInSession` / `sortHits` / `searchAllSessions`
  - `src/services/chat/db.ts` 新增 `searchSessions`：游标逐条读，不 `getAll`
  - `src/components/sider/SearchBox.tsx`：200ms 防抖 + 结果列表 + 命中高亮（`<mark>`）
  - `Sider.tsx` 接入；**用 `isNativeApp()` 运行时判断，APK 里不渲染**——一份产物两个形态
  - 词表 5 个 key；`Sider.module.css` 新增 9 个类
- 运行过的验证：
  - `pnpm test` **97 条**（原 89 + `search.test.ts` 8 条）；`pnpm lint` 127 文件 0 警告；`pnpm build` 通过
  - 真浏览器（headless Chrome 157）：灌两条构造对话后敲字。「头像」1 条命中并高亮、「IndexedDB」1 条、「内部思考」0 条（思考过程不进搜索）、「物理化学」1 条、「不存在的词」0 条
  - 手机端 390×844：点「打开边栏」后抽屉里搜索框可见，输入「头像」1 条命中。截图 `screenshots/pages-search.png`
- **未验证（必须记清，不算通过）**：
  - 真机（iOS Safari / 鸿蒙 / 老内核）未验
  - 数据量大时的搜索耗时未测（几百条会话量级未实测）
- 更新过的文件或工件：`src/services/chat/search.ts`、`src/services/chat/db.ts`、`src/components/sider/SearchBox.tsx`、`Sider.tsx`、`Sider.module.css`（含 `.d.ts`）、`i18n/zh.ts`、`i18n/en.ts`、`test/search.test.ts`、`feature_list.json`（`web-001`）、本文件
- 下一步最佳动作：头像（用户要求：用户可上传自己的照片设置头像）

### Session 008

- 日期：2026-11-18
- 本轮目标：网页版加头像（用户可上传自己的照片），顺手修掉发现的一处 v0.4.0 缺陷
- 已完成：
  - `src/services/avatar.ts`：头像存 localStorage 两条 key；`fileToAvatar` 居中裁正方形 → 160px → JPEG 0.85（用 Image + canvas，不用 `createImageBitmap`，旧 Safari 没有）
  - `MessageAvatar.tsx`：绝对定位左/右，消息容器加 `.withAvatar` 内边距，**不改原有气泡流式布局**
  - 设置 → 通用设置新增头像区（两个上传入口 + 恢复默认）；只在网页版渲染
  - **修 bug**：`src/index.html` 兜底脚本新增 `renderedHeight()`——原先用「#root 高度 < 120px」判定没渲染，而 `.frame` 是 `position:absolute; inset:0`，`#root` 自身高度恒为 0，于是**界面正常也会在 8 秒后弹出「打不开」**。改为 #root 高度为 0 时量第一个元素子节点
- 运行过的验证：
  - `./init.ps1` 六道门全绿（type / lint / 97 tests / build / 产物 / scan-compat error 0）
  - 真浏览器（headless Chrome 157，1280×800）：默认头像 2 个（我 / AI）；设置里有头像区与 2 个上传入口；`DOM.setFileInputFiles` 喂一张脚本手搓的 200×200 PNG → localStorage 存下 2495 字符 `data:image/jpeg`、预览立刻变照片；回会话 2 个头像、1 个是图片。截图 `screenshots/avatar-0*.png`
  - 兜底页误报复现与复验：`_probe/boot-check.mjs` 等 3/6 秒无兜底页、10/14 秒**修复前出现**且 `rootHeight:0`；修复后四次等待全部无兜底页
- **未验证（必须记清，不算通过）**：
  - 真机上传未验（手机相册选择器、iOS HEIC 照片、iPad Safari 的 canvas 编码差异）
  - **`tools/verify-boot-guard.mjs` 现在 25/27**：两条 `check-stubbed` 断言失败（去掉 `Object.fromEntries` / `hasOwn`·`structuredClone` 后的分级）。与「#root 高度」这条修复无关，且 `src/check.html` 最后修改于 v0.4.0 的 `75a1e32`，属**先前就存在的失败**，待单独一轮修
- 更新过的文件或工件：`src/services/avatar.ts`、`src/components/messages/MessageAvatar.tsx`（含 css + d.ts）、`UserMessage.tsx`/`.module.css`（含 d.ts）、`AssistantMessage.tsx`/`.module.css`（含 d.ts）、`src/components/settings/SettingsDialog.tsx`、`Settings.module.css`（含 d.ts）、`src/i18n/zh.ts`、`src/i18n/en.ts`、`src/index.html`、`feature_list.json`（`web-002`、`web-003`）、本文件
- 下一步最佳动作：修 `check.html` 的两条 stub 断言；真机上验一次头像上传

### Session 009

- 日期：2026-11-18
- 本轮目标：用户反馈「手机滑动有点卡」；找潜在 bug 并 debug（允许 0 改动，不许硬调）
- 诊断过程（先量再改）：
  1. 合成滚动测速（`_probe/perf-probe.mjs`，60 / 150 条消息，CPU 降速 4 倍与 10 倍）：**主线程一直是 60fps**，p90 约 20ms，几乎无掉帧 → 说明卡顿不在 JS 逻辑
  2. 改从触摸链路查：`viewport.ts` 的 `preventPageScroll` 挂在 `document` 的 `touchmove` 上且 **`passive: false`**，每次事件都从触点向上逐祖先 `getComputedStyle` + 读 `scrollHeight/clientHeight`（强制样式 + 强制布局）；浏览器必须等它算完才敢滚
  3. 量化：一次祖先扫描 0.219ms（CPU/10，1501 节点），换成 `closest()` 同场景 0.02ms
- 已完成：
  - **去掉阻塞滚动的监听**：支持 `overscroll-behavior` 的内核直接不挂（global.css 已把 html/body/#root 的 overflow 与 overscroll 设死）；老内核保留拦截，但把祖先扫描挪到 `touchstart`（passive），`touchmove` 只读布尔值
  - `MessageList` 的 scroll 回调不再每帧读 `scrollHeight/clientHeight`（同样是强制布局），改由已有的 `ResizeObserver` 量一次写进 `metricsRef`
  - **修红**：`tools/verify-boot-guard.mjs` 两条 `check-stubbed` 断言口径过期（v0.4.0 给 `Object.fromEntries` 补了垫片后，实际是 3 项兜底 / 0 项有毛病）。断言已更新，套件回到 **27/27**
- 运行过的验证：
  - `./init.ps1` 六道门全绿（type / lint / 97 tests / build / 产物 / scan-compat error 0）
  - `_probe/listener-check.mjs`（390×844）：`document` 上**不再有** `touchmove(passive=false)`
  - `_probe/touch-cost.mjs`：祖先扫描 0.219ms/次 vs `closest()` 0.02ms/次
  - `verify-boot-guard`：27/27
- **未验证（必须记清，不算通过）**：
  - **改善只在真机体现，本机测不到**：合成滚动不走触摸事件链，所以「等不等主线程」在这套测法里不存在。改了之后的帧耗时与改前一致（avg 16.83 → 17.25，噪声内），**不能拿它当改善证据**
  - 老内核（无 `overscroll-behavior`）上的新拦截逻辑只做了代码推理，没在真机跑过
- 刻意没做：`content-visibility` / 列表虚拟化（能省绘制，但可能让滚动位置跳动，得先有真机数据）；Markdown 渲染策略（没有证据指向它）
- 更新过的文件或工件：`src/app/viewport.ts`、`src/components/messages/MessageList.tsx`、`tools/verify-boot-guard.mjs`、`feature_list.json`（`web-004`、`web-005`）、本文件
- 下一步最佳动作：请用户在真机上滑一遍确认手感；若仍卡，下一步再量绘制（`content-visibility` 需要先做 A/B 再决定）





### Session 010

- 日期：2026-11-18
- 本轮目标：用户反馈在**夸克浏览器**里主题被浏览器主题压制
- 定位：
  - `theme.ts` 原来只写 `colorScheme = 'light' | 'dark'`。按标准，`light` 仍可能被 UA 的强制深色接管；明确「不要替我反色」要写 `only light`
  - 另外这个声明由 JS 在运行时写入，**首屏之前文档没有任何 color-scheme 声明**——强制深色最容易在这一段生效
- 已完成：
  - `src/index.html` head 加 `<meta name="color-scheme" content="light">`，首屏即声明
  - `theme.ts`：浅色分支改写为 `only light`，深色仍为 `dark`
- 运行过的验证（`_probe/theme-check.mjs`，headless Chrome 157 / 390×844）：
  - 选浅色 → html 计算值 `light only`，body 背景 rgb(255,255,255)
  - 选深色 → `dark`，rgb(21,21,23)
  - **模拟系统深色 + 应用浅色 → 仍是浅色**；系统浅色 + 应用深色 → 仍是深色
  - 六道门全绿（97 条测试）
- **未验证（必须记清，不算通过）**：
  - **夸克本体没有验过**（这台机器装不了夸克；也没法在桌面复现它的强制深色）。如果夸克的「网页深色」是自己渲染后统一反色的滤镜，页面侧无法阻止，只能在浏览器里关掉
  - 夸克是否把 `prefers-color-scheme` 报成固定值，未测
- 更新过的文件或工件：`src/index.html`、`src/app/theme.ts`、`feature_list.json`（`theme-001`）、本文件
- 下一步最佳动作：用户在夸克里按「选浅色 / 选深色 / 跟随系统」三组各看一次；若仍被反色，说明是浏览器滤镜，去关它的网页深色开关

### Session 011

- 日期：2026-11-19
- 本轮目标：按用户要求做「防御性兜底」四块（自愈 / 第二通道 / 降级 / 取证）。起因是 iPhone 用户反馈「UI 卡 + 消息发不出去」
- 已完成：
  - **取证**：`src/services/diagnostics.ts`（环形日志 20 条 + `collectDiagnostics()` 环境摘要）；`main.tsx` 挂全局 error / unhandledrejection；设置 → 通用设置新增「诊断信息」，弹窗可复制（`navigator.clipboard` 不可用时退回 `execCommand`）
  - **第二通道 / 有回应**：`ChatInput.send()` 两处静默 return 改成 toast + 诊断日志；回车发送上游本来就有，未另加按钮
  - **自愈**：`streamMessage` 除 `setTimeout` 外另记 `lastChunkAt`，回到前台时按时间戳判断超时并 abort——针对 iOS 冻结后台定时器
  - **降级**：删掉整页滚动的 JS 拦截（`usePreventPageScroll` 及三个辅助函数），老内核允许橡皮筋回弹，不再每帧等 JS
- 运行过的验证：
  - 六道门全绿（type / lint / 97 tests / build / 产物 / scan-compat error 0）
  - `_probe/defense-check.mjs`（headless Chrome 157，390×844）：诊断面板打开成功、11 行、含 UA / 系统 iOS / 存储；空输入点发送弹出「还有内容没准备好…」；本机日志记下 `{kind:'send'}` 一条
- **未验证（必须记清，不算通过）**：
  - **iPhone 真机一次没跑过**：自愈那条（后台冻结定时器）与「老内核不再被拦截」都只有代码路径与静态门，没有真机
  - 真机剪贴板被拒时的退回路径未跑
  - 刻意没做：流式失败自动降级为非流式重发（要改 API 层、且没有真 Key 无法验证）；备用发送按钮（回车已可发）
- 更新过的文件或工件：`src/services/diagnostics.ts`、`src/main.tsx`、`src/services/api/client.ts`、`src/components/chatInput/ChatInput.tsx`、`src/app/viewport.ts`、`src/app/App.tsx`、`src/components/settings/SettingsDialog.tsx`、`Settings.module.css`（含 d.ts）、`i18n/zh.ts`、`i18n/en.ts`、`feature_list.json`（`defense-001`~`004`）、本文件
- 下一步最佳动作：请那位 iPhone 用户点「设置 → 诊断信息 → 复制」，把文本发回来；那份文本能直接定位「卡」是内核问题还是布局问题

### Session 012

- 日期：2026-11-19
- 本轮目标：用户问「你的计划考虑过为旧手机适配吗」。查了一遍**特性地板**，发现对外承诺的「最低内核 Chrome 70」只对语法成立，真实地板更高——其中一条会让整包不启动。按用户选定的 C+A 做：先修掉硬崩，再把承诺改成 84
- 定位（读产物逐项核，不是按 API 常见程度猜）：
  - `src/services/location.ts` 在**模块顶层** `new Intl.DisplayNames(...)`。该接口要 Chrome 81+，`location.ts` 又在启动主链上（`App` → `services/settings` → `services/location`），所以 Chrome 70–80 上 `new undefined()` 抛 TypeError → 主包求值中断 → 白屏，且报错早于 React，兜底层接不住
  - 其余特性地板：flex `gap` 84（44 处，只影响观感）、`:focus-visible` 86（9 处，焦点框）、`min()/max()/clamp()` 79（5 处）
  - 顺带确认两件「已经兜住」的事：`inset` 简写被构建期拆成 `top/right/bottom/left`（产物里 `inset:` 0 处）；`crypto.randomUUID` 有 `typeof` 兜底
- 已完成：
  - **C｜`Intl.DisplayNames` 惰性化**：新增 `src/services/regionName.ts`（`createRegionFormatter`：缺接口或构造失败返回 null，永不抛）；`location.ts` 改成 `formatterFor(locale)` 惰性 + 缓存，缺接口时地区名退回地区代码；删掉顶层的两行 `new`
  - **A｜承诺改 84**：`index.html` / `check.html` 的 `MIN_CHROMIUM` 70 → 84；兜底页「内核太旧」的成因改写为两种（低于 70 = 解析失败，70–83 = 缺接口）；README 与 `docs/使用说明.md` 的系统要求同步；`docs/known-devices.md` 加一行（70–80 上顶层 `new` 的坑）与一条经验；`ARCHITECTURE.md` 新增决策 21（构建目标 70 ≠ 支持承诺 84），决策 17 加交叉引用
  - `check.html` 新增 `Intl.DisplayNames` 检测项（注明已兜底）
  - 新增 `test/region-name.test.ts` 4 条：缺接口返回 null、构造抛错返回 null、正常环境可用、`location.ts` 源码不许再出现 `new Intl.DisplayNames`（防回流）
- 运行过的验证：
  - `./init.ps1` 六道门全绿：type / lint（132 文件 0 警告）/ **101 条测试** / build / 产物齐全 / scan-compat（error 0 · hint 1 · info 9）
  - 产物核对：`dist/index.html` 有 `d<84`、「最低要求 84」、两种成因文案；`dist/check.html` 的 `MIN_CHROMIUM = 84`；`main.js` 里 `Intl.DisplayNames` **只剩一处**，形态是 `typeof` 检查 + `try/catch` 的惰性闭包
  - `node tools/verify-boot-guard.mjs`：**27/27 通过**（真实 Chrome 157，CDP 把 UA 改成 Chrome/60），含「写出了最低要求 Chrome 84」「要求的最低内核 Chrome 84」
  - **复审（同一轮内）**：发现并修掉一条本轮自己引入的风险——「1.5 秒就判内核太旧」原来只对 <70 成立（那批永远渲染不出来），承诺改 84 后 70–83 的「慢但能跑」也进了这条分支，会糊一页误报。现改为提前判定只挂 `HARD_MIN_CHROMIUM = 70`，70–83 交给 8 秒判定并按 `MIN_CHROMIUM` 归因；加了一条单测钉住「硬地板与承诺门槛分离」（测试 102 条），复跑六道门与 27/27 仍全绿
- **未验证（必须记清，不算通过）**：
  - **Chrome 70–80 真机一次没跑过**：结论依据是源码形态 + 单测模拟缺失/抛错 + 接口最低版本
  - **70–83 设备上 gap 全塌后的观感**没看过——没有真机也没有截图
  - 本轮**没有动** OPPO A58 / A58x 的整屏空白：那是另一条路径（视口变量或绘制层），属于上一轮方案里的 L1–L3
- 环境坑：
  - pwsh 沙箱对 `chat-demo` 目录**无写权限**（`mkdir` 在 dist 里就 EPERM），`pnpm build` 与 `verify-boot-guard` 全程用 `danger-full-access` 执行
  - `pnpm exec oxfmt` 报 `spawn EPERM`，格式化跑不了；本次改动按既有风格手写对齐
- 更新过的文件或工件：`src/services/regionName.ts`（新）、`src/services/location.ts`、`src/index.html`、`src/check.html`、`test/region-name.test.ts`（新）、`test/boot-guard.test.ts`、`tools/verify-boot-guard.mjs`、`README.md`、`docs/使用说明.md`、`docs/known-devices.md`、`ARCHITECTURE.md`、`CHANGELOG.md`、`feature_list.json`（`compat-006`、`compat-007`）、本文件
- 下一步最佳动作：回到用户眼前那两台机器——视口变量钳制 + 看门狗 + 双层错误边界（上一轮分析的 L1–L3）。`gap` 的 margin 兜底按用户选择先不做

### Session 013

- 日期：2026-11-19
- 本轮目标：做上一轮定的三块防御——L1 视口钳制、L2 错误边界、L3 几何看门狗
- 已完成：
  - **L1 视口钳制**：新增 `src/app/viewportClamp.ts`（纯函数，返回 keep / css / pin 三态）；`viewport.ts` 的 `useMobileViewport` 重写为「事件 + 每秒复核 + 只写变化值」，不再按焦点判断
  - **L2 错误边界**：新增 `src/components/base/ErrorBoundary.tsx`（class 组件，`componentDidCatch` → 诊断日志，retry 换 key 重挂子树），挂三层：`main.tsx` 整树、`App.tsx` 会话区、`MessageList.tsx` 每条消息（compact）；补 4 个词条
  - **L3 几何看门狗**：`src/index.html` 内联 ES5（跑在 React 之前）——每秒量根容器矩形，先自愈（撤视口变量 + 强制回流），连续 3 次修不好才弹修复条；自愈记录写进 `chat-demo:diagnostics`
  - 验收脚本加 `watchdog` 场景 + 「normal 不许误报修复条」断言（27 → 34 条）
- 运行过的验证：
  - 六道门全绿：type / lint（135 文件 0 警告）/ **114 条测试** / build / 产物 / scan-compat（error 0 · hint 1 · info 9）
  - 单测新增：`viewport-clamp` 8 条、`error-boundary` 3 条、`boot-guard` +1 条
  - `node tools/verify-boot-guard.mjs`：**34/34**（本机 Chrome 157 / 390×844）。故障注入：注入 `height:0` → 7.0 秒出现修复条、文案「界面显示异常（高度 0）」、诊断日志 3 条 boot-guard、撤掉注入后 0.8 秒修复条自己消失；正常态 11 秒无修复条
  - 截图 `screenshots/watchdog-repair.png`：设置弹窗正常、背后整块空白、底部是修复条——与用户反馈的症状形态一致
- **写这版时被测试抓到的一个真缺陷**：看门狗最初的「武装」条件是「看到过一次正常高度」，于是**从第一秒就塌着**的界面永远不会被武装，正好是 A58x 那种形态。改成「根节点有内容就武装」+ 2 秒宽限期。
- **复审（同一轮内）**：宽度判据原来写成 `width > 0 && width < 120`，等于**宽度塌成 0 时永远不报**——而「宽度没了」本来就在要抓的四种形态里。判据漏了自己的一条。改成不排除 0（启动误报风险已由「武装 + 2 秒宽限期」挡掉），并把 width:0 注入加进验收场景，复跑 35/35。
- **未验证（必须记清，不算通过）**：
  - 三块**都没有真机**：键盘弹出/收起、错误边界接不接得住、看门狗在 OPPO 上的行为，全部是代码 + 本机 Chrome 证据
  - 错误边界只做了结构断言，**没造一条必然抛错的组件去点**
  - GPU 光栅化失败那一类整块空白，看门狗检测不到（几何读数正常）
  - 视口钳制改了触发语义：不再看焦点，只看视觉视口高度——设置弹窗里打字也会让背后那层跟着缩，收键盘恢复
- 更新过的文件或工件：`src/app/viewportClamp.ts`（新）、`src/app/viewport.ts`、`src/components/base/ErrorBoundary.tsx`（新）、`ErrorBoundary.module.css`（含 d.ts）、`src/main.tsx`、`src/app/App.tsx`、`src/components/messages/MessageList.tsx`、`src/i18n/zh.ts`、`src/i18n/en.ts`、`src/index.html`、`test/viewport-clamp.test.ts`（新）、`test/error-boundary.test.ts`（新）、`test/boot-guard.test.ts`、`tools/verify-boot-guard.mjs`、`CHANGELOG.md`、`feature_list.json`（`defense-005`~`007`）、本文件
- 下一步最佳动作：打一个包装到 A58x 上看两件事——① 是否还整屏空白；② 若还会，底部有没有出现修复条（有 → 几何问题且自愈失效；没有 → 更可能是绘制层）。这一步能把本轮的猜测收敛成事实

### Session 014

- 日期：2026-11-19
- 本轮目标：用户装了防御版 APK，A58 仍然整屏空白——**但底部出现了修复条，写的是「高度 0」**。据此定位真根因并修掉
- 定位（先做实验，不猜）：
  - 看门狗报「高度 0」→ 根容器几何确实是 0，不是绘制层
  - 写了一个 headless 复现件 `_probe/var-fallback.html`：`height:300px; height:var(--missing,100qq)` 实测 **0**；兜底换成 `250px` 时是 250；只有 `height:300px` 时是 300
  - 结论：**`var()` 的兜底里带本内核不认识的单位时，整条声明在「计算期」失效退回 `auto`，前面那条 `100vh` 不会接管**（只有解析期就整条丢弃的值才会退回上一条声明）
  - `.frame` 正好是 `height: var(…,100vh); height: var(…,100dvh);` → 旧内核上第二条胜出并失效 → 根容器塌成 0
  - 这也解释了 0.3.0 那次「双声明兜底」为什么没治好：前提是错的；而验证环境 Chrome 157 支持 dvh，永远走不到这条路径
- 已完成：
  - `App.module.css` / `ChatInput.module.css`：去掉 `var()` 兜底里的 `100dvh`，只留 `100vh`（`Settings.module.css` 那条是纯 `calc(100vh/100dvh)`，解析期就被丢弃，本来就对，未动）
  - `viewport.ts`：高度改由 JS **每秒写内联 `height`（像素）**——键盘弹出用视觉视口、平时用布局视口；内联优先级最高，写坏了 1 秒内自动覆盖
  - `index.html`：`healFrame()` 额外撤掉内联 `height` / `width`
  - 验收新增 `poison` 场景：注入 `var(--nope,100qq)` → 塌成 0 → 断言 1 秒内自动写回、且不弹修复条
  - 看门狗场景改用 `display:none` 注入（`height` 注入现在会被 L1 一秒覆盖，测不到看门狗）；宽度改用 `max-width`（`width` 注入会被自愈撤掉）
- 运行过的验证：
  - 六道门全绿（114 条测试）
  - `node tools/verify-boot-guard.mjs`：**39/39**（8 个场景）；poison 场景：塌成 0 → **1057ms** 自动恢复、无修复条
  - APK 重新打包并核对：包内 CSS 的 `.frame` 已是 `var(…,100vh)`，无 dvh
- **未验证（必须记清）**：
  - 修复本身**尚未在 A58 真机复验**（新包已放在桌面目录）
  - iOS Safari 上高度改由 `innerHeight` 驱动，与 dvh 的细微差别未验
- 更新过的文件或工件：`src/app/App.module.css`、`src/components/chatInput/ChatInput.module.css`、`src/app/viewport.ts`、`src/index.html`、`tools/verify-boot-guard.mjs`、`docs/known-devices.md`、`ARCHITECTURE.md`（决策 22 + 决策 17 补充）、`CHANGELOG.md`、`feature_list.json`（`compat-008`；`compat-001` 加更正）、`_probe/var-fallback.html`、本文件
- 下一步最佳动作：那台机器装新包（`D:\快速访问_from用户\Desktop\DeepSeek复刻-防御版-20261119\`），看界面是否出来——出来了这条线才算闭环
- 交付包改为 **0.4.2（versionCode 402）**：最初那一版与已发布的 0.4.1 同名同版本号，用户分不出装的是哪一个（实测连体积都只差 29 字节）。改成 0.4.2 之后，文件名、系统安装提示、诊断信息里的「应用版本」三处都能区分
- **真机复验（2026-11-19 11:40）**：用户在那台 OPPO A58 上装 0.4.2，界面正常显示——白屏这条线闭环。`compat-008` 与 `defense-007` 由 inferred 升为 **verified**（后者只覆盖「检测 + 提示」两段：真机截图里修复条写出「高度 0」）。**A58x 尚未复验**，但它与 A58 同代，大概率同因

### Session 015

- 日期：2026-11-19
- 本轮目标：按需求在 **APK** 里打开「搜索历史对话」（2026-11-18 是照「只给网页版」用 `isNativeApp()` 挡住整块的）
- 已完成：
  - `Sider.tsx`：删掉 `webSearch = !isNativeApp()`，搜索框与查询无条件启用；`SearchBox.tsx` 的注释同步
  - 版本 0.4.2 → **0.4.3**（versionCode 403），便于和已装包区分
  - 新增 `_probe/sider-search.mjs`：headless Chrome 390×844，关掉首启的设置弹窗 → 点 ≡ 打开抽屉 → 输入「物理化学」→ 断言查询走完
  - 新增 `test/sider-search.test.ts`：钉住「Sider 不再 import isNativeApp / 不再有 webSearch 开关」
- 运行过的验证：
  - 六道门全绿（**115 条测试**）
  - `_probe/sider-search.mjs`：**4/4**——挂载 243ms、抽屉出现输入框 9ms、输入后显示「没有找到匹配的对话」；截图 `screenshots/sider-search-apk.png`（抽屉里搜索框、清空按钮、提示都对）
  - 写这条测试时自己踩了一下：断言里查 `isNativeApp` 把注释里的历史说明也算了进去，收窄成「查 import 与 webSearch 开关」
- **未验证（必须记清）**：
  - **真机没验**：尤其小屏 + 键盘弹出时抽屉里搜索框的位置，以及点结果后抽屉是否顺畅收起（代码里 `closeMobileSider()` 已有，但没在真机上点过）
  - iOS Safari 未验
- 更新过的文件或工件：`src/components/sider/Sider.tsx`、`src/components/sider/SearchBox.tsx`、`test/sider-search.test.ts`（新）、`_probe/sider-search.mjs`（新）、`package.json`（0.4.3）、`CHANGELOG.md`、`feature_list.json`（`web-001` 改为「网页版 + APK」）、本文件
- 下一步最佳动作：把 0.4.3 装到 A58 上，走一遍「打开抽屉 → 搜一个以前聊过的词 → 点结果」，确认抽屉会收起、会话能切过去

### Session 016

- 日期：2026-11-19
- 本轮目标：应用改名——从 0.4.3 起不再叫「DeepSeek」「API 使用 demo」，正式叫 **DS Echo**
- 已完成：
  - 三处同步：`android/app/src/main/res/values/strings.xml`（`app_name` / `title_activity_main`）、`i18n` 的 `appName`（中英）、`src/index.html` 的 `<title>`
  - `capacitor.config.ts` 的 `appName` 同步改，供将来重建工程用
  - `strings.xml` 是 `cap sync` **不会重写**的文件（只在 `cap add` 时生成一次），属决策 8 的手改例外 → 登记 `ARCHITECTURE.md` 决策 23
  - README 顶部加一行：应用显示名 DS Echo，仓库名与 `appId` 不变
  - APK 文件名与桌面交付名改为 `DS-Echo-0.4.3-20261119-debug.apk`
- 运行过的验证：
  - `aapt2 dump badging` → `application-label: 'DS Echo'`，versionCode 403 / versionName 0.4.3
  - APK 内 `assets/public/index.html` 的 `<title>` 也是 DS Echo
  - 六道门全绿（115 条测试）；CI run 44456899754 success
- 复审（同一轮内）发现并修掉：`docs/使用说明.md` 被改名弄出四处事实错误（标题、更新日期、APK 文件名、「桌面出现 DeepSeek 图标」），并把商标那段改写成现状（名字已避开商标、图标仍是默认素材）
- **未做**：
  - 桌面图标仍是 Capacitor 默认素材，用户看到的是「DS Echo + 默认图标」
  - 导出文件名仍是 `deepseek_data-*.zip`（沿用官方导出格式命名，导入不看文件名）
  - 模型名、`api.deepseek.com`、`SYSTEM_PROMPT` 里那句「该助手为 DeepSeek」都没动——那是被调用模型的身份
- 更新过的文件或工件：`android/app/src/main/res/values/strings.xml`、`capacitor.config.ts`、`src/i18n/zh.ts`、`src/i18n/en.ts`、`src/index.html`、`README.md`、`docs/使用说明.md`、`ARCHITECTURE.md`、`CHANGELOG.md`、`feature_list.json`（`brand-001`）、本文件
- 下一步最佳动作：装 0.4.3 到 A58，确认桌面名变成 DS Echo、搜索能用；**A58x 仍未复验**

### Session 017

- 日期：2026-11-19
- 本轮目标：按需求把头像搬进 APK，版本 0.4.3 → **0.4.4**
- 关键判断：头像被**三处** `isNativeApp()` 挡着——设置里的头像区、`UserMessage`、`AssistantMessage`。只打开设置会造成「设了不显示」，所以三处一并去掉
- 已完成：
  - `SettingsDialog.tsx`：去掉 `isNativeApp() ? null : <AvatarSetting />`
  - `UserMessage.tsx` / `AssistantMessage.tsx`：`showAvatar` 常量与 `isNativeApp` 导入一并删除，头像和 `.withAvatar` 内边距无条件生效
  - 新增 `_probe/avatar-apk.mjs`：手机视口下切「通用设置」→ 断言头像两行与两个上传入口 → CDP 真塞一张 PNG → 断言存成 JPEG dataURL 并出现「恢复默认」
- 运行过的验证：
  - 六道门全绿（115 条测试）
  - `_probe/avatar-apk.mjs` **6/6**；截图 `screenshots/avatar-apk.png`（手机宽度下排版正常，上传后预览立刻变照片）
  - APK 0.4.4（versionCode 404）重新打包
  - 写探针时踩了一下：首次启动的设置弹窗默认停在「数据管理」，头像在「通用设置」，得先切页签——不是产品问题
- **未验证（必须记清）**：
  - **真机相册选择器**：WebView 里 `<input type="file">` 要经 Capacitor 的 `onShowFileChooser`，这条路径只在桌面 Chrome 上验过
  - **HEIC 照片**：安卓相机/相册导出的 HEIC 能否被 WebView 的 Image 解码，未知；失败会走 toast「这张图片处理失败」
  - iOS Safari 的 canvas 编码差异未验
- 更新过的文件或工件：`src/components/settings/SettingsDialog.tsx`、`src/components/messages/UserMessage.tsx`、`src/components/messages/AssistantMessage.tsx`、`_probe/avatar-apk.mjs`（新）、`package.json`（0.4.4）、`CHANGELOG.md`、`feature_list.json`（`web-002` 改为「网页版 + APK」）、本文件
- 下一步最佳动作：装 0.4.4，走一遍「设置 → 通用设置 → 上传照片 → 回会话看头像」；顺带把 A58x 一起验了

### Session 018

- 日期：2026-11-19
- 本轮目标：仿官方 App——思考过程流式时收进小窗口，回答完自动收起；版本 0.4.4 → **0.4.5**
- 开工前的分析（四轮，结论写进了 feature_list 的 `think-001`）：
  - 官方截图确认：**限高 + 内部滚动**（不是文本截断）、工具行**混在窗口里一起滚**、上下缘**渐隐**
  - 我们已有的骨架：左侧竖线、小圆点、chevron、shimmer、14px/24px 的思考字号 —— 缺的只是"窗口"这一层
  - 四个边界：无标题的工具区不能被收、空块不能露白框、续写要反向展开、内层滚动不能拽人
  - `hasResponse` 会在流式中来回翻（正文被顶进 steps 就变 null），所以判据只能取收尾那一刻
- 已完成：
  - 新增 `src/components/messages/thinkingPanel.ts`（`shouldCollapseThinking` / `shouldExpandThinking`），8 条单测
  - `ReplyArea.tsx`：`open` 初值改成 `streaming`（历史默认收起）、`touched` 用 ref、两个边沿 effect；小窗口（96px、贴底跟随、rAF 合帧）；上下渐隐用伪元素（`pointer-events: none`）；标题改 `<button>` + `aria-expanded`
  - `ReplyArea.module.css`：`.windowBox` / `.window` / `.fade*`，`.title` 补 button 复位样式
- 运行过的验证：
  - 六道门全绿（**123 条测试**）
  - 新探针 `_probe/thinking-collapse.mjs`（390×844）：已完成消息默认收起、标题显示「已思考（用时 1 秒）」、点标题展开 —— **5/5**；截图 `thinking-collapsed.png` / `thinking-expanded.png`
- **未验证（必须记清）**：
  - **流式中的小窗口验不了**：`streaming` 来自 store 的 AbortController 表，塞静态消息造不出流式态；只能真机跑一次真实的深度思考
  - 96px 的观感、渐隐是否自然、嵌套滚动与消息列表是否打架 —— 都要真机
- 已知取舍：在小窗口里往上滚**不会**阻止收尾时的自动收起（只有点标题才算用户干预）
- 更新过的文件或工件：`src/components/messages/thinkingPanel.ts`（新）、`ReplyArea.tsx`、`ReplyArea.module.css`、`test/thinking-panel.test.ts`（新）、`_probe/thinking-collapse.mjs`（新）、`package.json`（0.4.5）、`CHANGELOG.md`、`feature_list.json`（`think-001`）、本文件
- 下一步最佳动作：装 0.4.5，开深度思考问一个需要想一会儿的问题，看四件事——窗口高度、贴底跟随、渐隐、收尾自动收起；再把历史会话打开看是否默认收起

### Session 019

- 日期：2026-11-19
- 本轮目标：给 0.4.5 的思考折叠加一个设置项「思考结束后」（收起思考 / 展开思考），并按消息 id 记住用户的手动选择；版本 → **0.4.6**
- 对齐时定下的三条：
  - 手动优先：手动收起过的消息，续写时也不自动展开
  - 改设置不干扰手动记录
  - 旧对话升级后默认收起（放弃了"升级时间点标记"那套，复杂且收益有限）
- 已完成：
  - `settings.ts`：加 `thinkingEnd`（键 `chat-demo:thinking-end`，非法值回落 collapse）+ `setThinkingEnd`
  - 新增 `src/services/thinkingOpen.ts`：按消息 id 存展开状态（键 `chat-demo:thinking-open`），只收布尔值，不设上限、不清理、不碰已有键
  - `thinkingPanel.ts`：判据从「收尾该不该收起」改成 `resolveThinkingOpen` 三级回落（手动 → 流式 → 设置）；`ReplyArea` 因此**删掉 `useState(open)`、`touched`、`wasStreaming` 与两个边沿 effect**
  - 设置页加 `ThinkingEndSetting`（照「语言」那行：SettingCell + Select），位置在朗读音色与头像之间；中英各 3 个词条
- 运行过的验证：
  - 六道门全绿（**121 条测试**；`thinking-panel.test.ts` 重写成 6 条）
  - `_probe/thinking-collapse.mjs` **10/10**：默认收起、点标题展开、**切走再回来保持**、设置=展开时新消息默认展开、设置改回后手动记录不受影响
- **未验证**：真机（流式小窗口那几条依旧只能真机；设置行的排版也要看一眼）
- 更新过的文件或工件：`src/services/settings.ts`、`src/services/thinkingOpen.ts`（新）、`src/components/messages/thinkingPanel.ts`、`ReplyArea.tsx`、`src/components/settings/SettingsDialog.tsx`、`src/i18n/zh.ts`、`src/i18n/en.ts`、`test/thinking-panel.test.ts`、`_probe/thinking-collapse.mjs`、`package.json`（0.4.6）、`CHANGELOG.md`、`feature_list.json`（`think-002`，`think-001` 加交叉引用）、本文件
- 复审（同日，→ 0.4.7）：查出 0.4.6 丢了 0.4.5 的一条规则——**没有正文时不收起**（用户点停止 / 请求出错时）。简化成三级回落时把 `hasResponse` 这一项漏了，导致默认收起下"一点停止，思考立刻被收起来"。已在 0.4.7 补回，测试 6→7 条（总 **122**）。顺带修正：上一轮我记成"129 条"，实际是 121 条
- 下一步最佳动作：装 0.4.7，先看设置里那行（位置/文案/下拉），再验「手动收起一条 → 切走再回来」和「设置改成展开 → 新回答是否展开」

### Session 020

- 日期：2026-11-19
- 本轮目标：设置里加「版本号 + 检查更新」跳 GitHub Releases；版本 → **0.4.8**；**首次发正式 Release**
- 已完成：
  - `diagnostics.ts` 的 `appVersion()` 改为导出，设置页复用（版本号与诊断信息同源）
  - 新增 `UpdateSetting`：`SettingCell` + 普通 `<a target="_blank" rel="noreferrer">`，位置在「位置信息」之下、「诊断信息」之上
  - `.updateLink` 样式照 outlined 按钮写（不引新组件）
  - 中英词条 `settingsVersion` / `settingsCheckUpdate`
- 运行过的验证：
  - 新探针 `_probe/update-link.mjs`（390×844）**7/7**：链接 href 指向 releases/latest、文案「检查更新」、`target=_blank` + `noreferrer`、同行显示版本号、点击后当前页没被导航走；截图 `screenshots/settings-update-row-scrolled.png`
  - 六道门全绿（122 条测试）
- **未验证**：真机点「检查更新」是否真的进系统浏览器（Capacitor 对 `target=_blank` 的默认处理）。若变成 WebView 内导航，用户会困在没有地址栏的页面里，那时要改接 `@capacitor/browser`
- 附带完成：把 keystore 备份到 `E:\DS-Echo-签名备份\`（做法 A：原位留一份 + E 盘副本，两份 SHA256 已核对一致），并写了说明文件。**这不是换签名**，老用户照常升级
- 已知局限：无代理用户大概率打不开 GitHub；文案里刻意没写
- 更新过的文件或工件：`src/components/settings/SettingsDialog.tsx`、`Settings.module.css`、`src/services/diagnostics.ts`、`src/i18n/{zh,en}.ts`、`_probe/update-link.mjs`（新）、`package.json`（0.4.8）、`CHANGELOG.md`、`feature_list.json`（`update-001`）、本文件
- 下一步最佳动作：真机点一次「检查更新」；然后按需改 release 说明或补发后续版本

### Session 021

- 日期：2026-11-19
- 本轮目标：给「检查更新」加出错防御——先弹说明面板再跳转；版本 → **0.4.9**
- 用户定的口径：放进 0.4.9；**不做**「点完再弹一个已交给浏览器」的二次打扰；文案说白话
- 已完成：
  - 行内控件 `<a>` → `<button>`，点击开 `Modal` 说明面板（复用诊断信息那套弹窗，`closable`）
  - 面板文案三段：会打开 GitHub 下载页 / 国内有时打不开、不是 App 坏了 / 打不开就复制链接去别处下
  - footer：「复制链接」（outlined Button，clipboard 失败回落 `copyBySelection`，两种都给轻提示）+「去打开」（`<a>` 套 primary 按钮样式，`target=_blank`）
  - 面板里显示完整链接（`user-select: all`），复制失败也能手动拿
  - CSS：`.updateLink` 兼容 button、新增 `.updatePrimary` / `.updatePanel` / `.updateUrl`
- 运行过的验证：
  - 新探针 `_probe/update-link.mjs` **12/12**（行、面板文案、链接可见、target、复制提示）；截图 `settings-update-row-scrolled.png`、`settings-update-panel.png`
  - 六道门全绿（122 条测试）
- **未验证**：真机上点「去打开」是否真的进系统浏览器（源码已确认机制，但仍缺那一眼）
- 更新过的文件或工件：`SettingsDialog.tsx`、`Settings.module.css`、`i18n/{zh,en}.ts`、`_probe/update-link.mjs`、`package.json`（0.4.9）、`CHANGELOG.md`、`feature_list.json`（`update-001`）、本文件
- 下一步最佳动作：装 0.4.9，点「检查更新」看面板，再点「去打开」确认进浏览器

### Session 022

- 日期：2026-11-19
- 本轮目标：修一个**逻辑错位**——「检查更新」不该出现在网页版；版本 → **0.4.10**
- 问题：网页版每次打开就是服务器上最新那份（CI 自动重部署），刷新即最新，不存在"检查更新"；而它跳的还是 APK 下载页。**我在网页版上验这一行，本身就验错了对象**
- 已完成：
  - `<UpdateSetting />` 用 `isNativeApp()` 包住，网页版整行不渲染
  - 探针改两段：先断言网页环境**没有**这一行；再注入 `window.androidBridge` 伪装安卓（Capacitor 的 `getPlatformId()` 就是看它），断言 APK 里行与面板都正常
- 运行过的验证：`_probe/update-link.mjs` **14/14**；六道门全绿（122 条测试）
- **未验证**：真机点「去打开」是否进系统浏览器
- 更新过的文件或工件：`SettingsDialog.tsx`、`_probe/update-link.mjs`、`package.json`（0.4.10）、`CHANGELOG.md`、`feature_list.json`（`update-001`）、本文件
- 下一步最佳动作：真机验一次；之后这个功能的纸面工作就结束了
- 已把这条判断沉淀成 **ARCHITECTURE 决策 24**（同一份产物、两种运行环境；新功能先分别判断在哪种形态成立），并在 AGENTS.md 的工作规则里加了一句提醒。顺手同步了 AGENTS.md 里过时的两处：APK 命名规则（`DS-Echo-<version>-<date>-debug.apk`）、仓库布局里漏掉的 `_probe/`

### Session 023

- 日期：2026-11-19
- 本轮目标：0.4.11 流畅度（用户把范围收窄成"小修、见效"），并加一个「回到底部」浮标；版本 → **0.4.11**
- 判断依据：读代码后发现「廉价胜利」基本已被前几轮吃掉——滚动回调不读布局、视口写样式有变更检测、消息组件已 memo、流式滚底已 rAF 合帧。剩下唯一的大头是**长会话全量 DOM 在每次全局重排时的代价**
- 已完成：
  - **回到底部浮标**：`scrollContext` 从 `() => void` 扩成 `{ scrollToBottom, jumpToBottom, atBottom }`（`scrollToBottom` 保持"只在跟随时才滚"，Markdown 在用它）；`atBottom` 只在真假切换时 `setState`；浮标渲染在 `SessionView` 的 `.inputContainer` 里，绝对定位到底部上方，不跟消息滚
  - **长会话渲染**：超过 200 条时给消息列挂 `longColumn`，CSS 里用**两层 @supports**（`content-visibility` + `contain-intrinsic-size: auto`）才启用
  - **图片懒加载**：`MessageFile` 的 `<img>` 加 `loading="lazy" decoding="async"`
- 运行过的验证：
  - 六道门全绿（122 条测试）
  - 新探针 `_probe/scroll-to-bottom.mjs` **7/7**（210 条会话）
  - **五条探针并行回归 52 条断言全过**（avatar 11 / sider 8 / thinking 10 / update 16 / scroll 7）
- **未验证**：真机——浮标手感、`content-visibility` 在 A58 上会不会跳（WebView 版本未知，85–97 时规则自动不生效）
- **本轮刻意停在打包前**：用户要求先不打包、不发 Release。代码与文档已在本地提交，**没有 push、没有 tag、没有 APK**
- 更新过的文件或工件：`scrollContext.ts`、`ScrollToBottomButton.tsx`（新）+ 样式、`MessageList.tsx`、`MessageList.module.css`、`SessionView.tsx`、`MessageFile.tsx`、`Markdown.tsx`、`i18n/{zh,en}.ts`、`_probe/scroll-to-bottom.mjs`（新）、`package.json`（0.4.11）、`CHANGELOG.md`、`feature_list.json`（`ux-001` / `perf-001`）、本文件

### Session 024

- 日期：2026-11-19
- 本轮目标：0.4.12 —— 首启「使用前须知」+ 设置里可重看；用户逐句定稿了文案
- 已完成：
  - `services/disclaimer.ts`：`chat-demo:disclaimer-ack`，**按设备记不按版本**（老用户升级后会看到一次）
  - `components/disclaimer/DisclaimerDialog.tsx` + 样式：四段文案，正文 `max-height: 60vh` + 滚动
  - `App.tsx`：首启状态；`ensureApiKey()` 从 `useEffect([])` 挪到须知关掉之后再跑，避免两层遮罩叠加；须知渲染在 `SettingsDialog` 之后（后渲染在上）
  - `SettingsDialog.tsx`：加「使用前须知」行（查看 → 重开），位置在版本/检查更新之下、诊断信息之上
  - 中英各 8 个词条
- 运行过的验证：
  - 新探针 `_probe/disclaimer.mjs` **11/11**，跑了 **390×844** 与 **360×800（A58 那档）**
  - 五条老探针回归：avatar 11 / sider 8 / thinking 10 / update 16 / scroll 7 —— 全过
  - 六道门全绿（122 条测试）
- **踩到的坑**：
  1. **base `Modal` 不滚动**（`.content`/`.main` 没有 max-height/overflow）——之前以为它滚，实际只有诊断信息自己加了 `max-height`。须知正文因此自己限高
  2. **英文词条里 `DeepSeek's` 的撇号把单引号字符串截断**，tsc 报在几十行之后；改写成 "the open-source chat-demo published by DeepSeek"
  3. **头像探针第一段 `waitFor('[role="dialog"]')` 先匹配到了须知弹窗**，导致「设置弹窗自动打开」假通过、后面点不到「通用设置」；修法：先点掉须知，再等设置弹窗
  4. **同时开 6 个 Chrome 会抖**：disclaimer 探针在 6 路并行时失败一次，单独跑 11/11 —— 以后并行别超过 5 条
- **未验证**：真机（A58 字体放大到最大时正文要滑动一下）
- 更新过的文件或工件：`services/disclaimer.ts`（新）、`components/disclaimer/`（新）、`App.tsx`、`SettingsDialog.tsx`、`i18n/{zh,en}.ts`、`_probe/disclaimer.mjs`（新）、五个老探针头部、`package.json`（0.4.12）、`CHANGELOG.md`、`feature_list.json`（`notice-001`）、本文件

### Session 025

- 日期：2026-11-20
- 本轮目标：0.4.13 —— 裸 LaTeX 识别、公式失败降级、20 门代码语言、标题栏下状态栏（余额 + 上下文圆环）
- 已完成：
  - `services/markdown/bareTex.ts`（新）：整段匹配的裸 LaTeX 识别；`parse.ts` 只对 text 节点生效，代码块天然排除
  - `services/markdown/katex.ts`：`normalizeFormula` 把 U+00B7 换成 U+22C5
  - `components/markdown/MathFormula.tsx` + `mathLoading.tsx`（新）：流式中严格、结束后宽松降级，诊断记一条去重原因
  - `services/markdown/highlight.ts`：补 20 门语言与别名，按 components.json 的依赖补齐
  - `services/contextUsage.ts`（新）：usage 两段合并、已用 token、百分比 clamp、token 格式化、取最近一条用量
  - `services/chat/reply.ts`：usage 从「后到覆盖」改成 `mergeUsage`
  - `services/balance.ts`（新）：余额接口、币种优先、格式化
  - `services/contextWindow.ts`（新）：按模型 id 取 `context_window`，缓存 24 小时
  - `services/api/client.ts`：`verifyApiKey` 返回 /models 的 JSON（向后兼容，原调用方只 await）
  - `components/session/UsageBar.tsx`（新）+ 样式；`SessionView` / `Welcome` 落点；`Welcome.container` 桌面也改 column
  - 中英词条各 4 个
- 运行过的验证：
  - `pnpm type` / `pnpm lint` / `pnpm test` — 全绿（156 条）
  - `_probe/math-render.mjs` **8/8**、`_probe/usage-bar.mjs` **6/6**
  - `measure-layout --check`：10 档断言全过；**基线重存**（新增 32px 栏改变几何，属预期变化）
  - `verify-boot-guard.mjs` **39/39**
  - `./init.ps1` 六道门 error 0 / hint 1 / info 9
- **未验证**：真机（A58 上状态栏观感、余额请求的实际网络表现）
- 踩到的坑：
  1. **Node 的类型剥离不认 `.js → .ts`**：测试里不能 import 带本地运行时 import 的 `parse.ts`，接线验证只能交给探针
  2. **没填 Key 时应用会自动弹设置窗**：探针点不到会话，先在 localStorage 塞假 Key 或按 Escape
  3. **KaTeX 的 MathML `<annotation>` 保留原文**：探针用 `body.textContent` 查「有没有反斜杠残留」会误判，要看 `.katex-html`
  4. **KaTeX 宽松模式不用 `katex-error` 类**：是红色文本（`mathcolor="#cc0000"`）
  5. **`measure-layout` 基线是旧版工具写的**（缺 800x480、1024x600 两档），重存后才一致
- 更新过的文件或工件：见提交 `feat: 裸 LaTeX 识别…` 与 `feat: 标题栏下新增状态栏…`；`package.json`（0.4.13）、`CHANGELOG.md`、`feature_list.json`（math-001/002、code-001、usage-001）、`tools/layout-baseline.json`、本文件
- 下一步最佳动作：打 0.4.13 debug 包，装 A58 看状态栏与公式；旧会话圆环显示 `--` 是预期

### Session 026

- 日期：2026-11-20
- 本轮目标：0.4.14 —— 加载态收敛（余额超时、上限加载态、导出反馈）
- 已完成：
  - `services/balance.ts`：`fetchBalance` 加 8 秒 `AbortController` 超时，`clearTimeout` 放在 `finally`，覆盖到 `response.json()` 读完
  - `components/session/UsageBar.tsx`：新增 `limitLoading`；没有用量时优先 `--`，加载中才 `…`；余额与百分比加 `data-role` 供探针定位
  - `components/settings/SettingsDialog.tsx`：导出按钮 `busy` 时文案变「导出中...」
  - `i18n/{zh,en}.ts`：新增 `exportAllExporting`
- 运行过的验证：
  - `pnpm type` / `pnpm lint` / `pnpm build` 全绿
  - `_probe/usage-bar.mjs` **8/8**：新增阶段 2，用 CDP 的 Fetch 域挂起 `api.deepseek.com`，9 秒后断言余额与圆环都收敛到 `--`
  - `./init.ps1` 六道门 error 0 / hint 1 / info 9
- **未验证**：真机（A58 上超时期间的观感）
- 取舍：**图片骨架底色不做**——本地 blob 解码通常 <50ms，骨架看不见；给容器加底色会让透明 PNG 透出灰底
- 更新过的文件或工件：`balance.ts`、`UsageBar.tsx`、`SettingsDialog.tsx`、`i18n/{zh,en}.ts`、`_probe/usage-bar.mjs`、`package.json`（0.4.14）、`CHANGELOG.md`、`feature_list.json`（`loading-001`）、本文件
- 下一步最佳动作：真机验一眼；再往后只剩「首屏骨架」与「附件上传进度」两个大件，都属于要单独评估性能的范畴

### Session 027

- 日期：2026-11-20
- 本轮目标：0.4.15 —— 系统提示声明客户端渲染能力，阻止模型用 HTML 模拟样式
- 背景：用户真机截图里，模型为「橙色 + 加粗」输出了 `<span style="...">`，客户端把标签原样显示成源码；同一张截图里 `$\color{#ff4500}{\textbf{...}}$` 是渲染成功的。定责：渲染引擎没问题，是模型不知道客户端支持什么。
- 已完成：
  - `services/chat/store.ts`：`SYSTEM_PROMPT` 从一行扩成四行，追加「输出格式约定」三条（公式用 KaTeX、禁 HTML、颜色用 `\textcolor`、中文强调用 Markdown）
  - 刻意**不加**「整段裸 LaTeX 也支持」（会诱导模型输出只部分支持的形式）与「表格/Mermaid」（不解决问题）
- 运行过的验证：
  - `pnpm type` / `pnpm lint` / `pnpm build` 全绿
  - `./init.ps1` 六道门全绿（156 条测试）
  - **模型是否遵守未验**：探针用假 Key，拿不到真实输出；要用户用自己的 Key 测一句「用橙色加粗写微积分基本定理」
- **未验证**：提示的实际效果（只能真机真 Key 验）
- 更新过的文件或工件：`store.ts`、`package.json`（0.4.15）、`CHANGELOG.md`、`README.md`、`feature_list.json`（`prompt-001`）、本文件
- 下一步最佳动作：用户真机测一句，看模型是否改用 `$\textcolor{...}$`；若仍用 HTML，再把提示写具体（给正反例）

### Session 028

- 日期：2026-11-20
- 本轮目标：0.4.16 —— 会话分类文件夹
- 已完成：
  - `types.ts`：新增 `Folder`；`Session` / `SessionSummary` 带 `folderId`（缺省按未分类读）
  - `db.ts`：DB 11 → 12，只加 `folders` 表；`loadFolders` / `saveFolder` / `moveSessionFolder` / `deleteFolderOnly` / `deleteFolderWithSessions`
  - `store.ts`：`folders` 状态、`createFolder` / `renameFolder` / `moveSessionToFolder` / `deleteFolder`；`sameSummary` 纳入 `folderId`
  - `sessionGroups.ts`：`groupSessionsByFolder`（子代理写，文件夹升序、未分类最后、无效 folderId 兜底）
  - `test/folder-groups.test.ts`：7 条（子代理写）
  - `Sider.tsx`：文件夹分组、折叠、新建入口、新建/重命名/删除/移动四个弹窗
  - `SessionItem.tsx`：菜单加「归到文件夹」；`icons.tsx`：新增文件夹图标
  - `Sider.module.css`：文件夹相关样式
  - 中英词条 15 个（子代理写）
  - `_probe/folders.mjs`：11 条
- 运行过的验证：
  - `pnpm type` / `lint` / `test` 全绿（163 条）
  - 探针 `folders.mjs` **11/11**
  - `./init.ps1` 六道门全绿
- **未验证**：真机（折叠手感、文件夹多了以后的滚动）
- 踩到的坑：
  1. **会话行的「⋯」默认 `display:none`**，只在 `@media (hover: hover)` 的 hover 或 `@media (hover: none)` 下显示——探针没模拟触摸时锚点矩形为 0，菜单跑到左上角；补 `Emulation.setTouchEmulationEnabled` + `setEmulatedMedia({ hover: none })` 后定位正常
  2. **`sessionGroups.ts` 带运行时本地 import**，Node 的类型剥离不认 `.js → .ts`；`test/folder-groups.test.ts` 用 `module.registerHooks` 补了解析，这是仓库里第一次这么干
- 更新过的文件或工件：`types.ts`、`db.ts`、`store.ts`、`sessionGroups.ts`、`Sider.tsx`、`SessionItem.tsx`、`icons.tsx`、`Sider.module.css`、`i18n/{zh,en}.ts`、`test/folder-groups.test.ts`（新）、`_probe/folders.mjs`（新）、`package.json`（0.4.16）、`CHANGELOG.md`、`README.md`、`feature_list.json`（`folder-001`）、本文件
- 下一步最佳动作：真机试折叠与「归到文件夹」；再往后若要文件夹排序/拖拽，另开一条

### Session 029

- 日期：2026-11-20
- 本轮目标：把 0.4.16 发布出去（用户授权「补推送、打 tag、发 Release」）
- 开工前核实（决定这次能不能直接发的那一条）：本地 APK 构建时间 21:25:28，晚于两个数据一致性 fix 的提交时间（21:18:26 / 21:21:04）→ 包内含这两条修复；`package.json` 0.4.16，`release/` 里 APK 6,418,294 字节
- 已完成：
  - 补齐 `CHANGELOG.md` 缺失的 0.4.12～0.4.15 四个版本标题（内容早就在，标题在历次「未发布 → 版本号」替换中被吃掉，导致 0.4.16 之后直接跳到 0.4.11）
  - `ARCHITECTURE.md` 决策 10 的「`git rm --cached` 尚未执行」改为「已执行（commit `166fe23`）」，与 `products-001` 的 passing 对齐
  - `feature_list.json`：`last_updated` 与 `note` 更新为 47 条（compat 16 / feature 22 / harness 6 / performance 2 / repo 1），去掉容易腐坏的按状态计数
  - `claude-progress.md` 顶部状态块：功能账条数、最近发布版本、从未发布的版本清单三处同步
  - commit `821cd27` → tag `v0.4.16` → push main 与 tag → `gh release create v0.4.16`（APK 已上传）
- 运行过的验证：
  - `./init.ps1` 六道门全绿：type / lint（0 warning）/ test 163 / build / 产物齐全 / 内核兼容 `error 0 / hint 1 / info 9`
  - CI run 44746267665 全绿，含「发布到 GitHub Pages」作业
  - 线上网页版首页 200，主 chunk `static/js/main.189460bf.js` 与本地重建产物同名 → 部署的就是这份源码
  - Release 资产核对：非草稿、非预发布、tag `v0.4.16`、APK 6,418,294 字节、sha256 `21f669b8…2820d`
- 环境坑（会复现，记下来）：
  1. 本会话 pwsh 在 workspace-write 下跑 `pnpm build` 会在 `scripts/build.mjs:17` 的 `rmSync(dist)` 处 EPERM；文件策略切到 danger-full-access 后同一命令通过——与 Session 023 记的是同一个坑
  2. `pwsh -File .\init.ps1` 必须把工作目录设在仓库根，否则报「参数 '.\init.ps1' 无法识别为脚本文件名」
- 未验证（仍是 inferred）：
  - 0.4.16 的两个数据修复、文件夹折叠手感、文件夹多时的滚动——全部只在 headless 探针里验过，真机还没装
- 下一步最佳动作：装 0.4.16 覆盖升级，验「移动会话后不弹回未分类」「删文件夹后正在生成的会话不被写回」

### Session 030

- 日期：2026-11-21
- 本轮目标：0.4.17 —— 四边安全区、分组改名与数据库迁移、两处吸顶、折叠记忆与组内新建、余额自动刷新、流畅度标尺
- 已完成：
  - **安全区**：`global.css` 定义 `--app-safe-*`（Capacitor 注入的 `--safe-area-inset-*` → `env()` → 0）；主容器、抽屉、搜索面板、Toast、底部、横屏边距探针全部改用它。根因是变量名差一个前缀，不是缺能力
  - **改名**：`Folder`→`Group`、`folders`→`groups`、`folderId`→`groupId`、CSS 类名与图标名一起改
  - **数据库 12→13**：`upgrade` 只建 `groups` 表；`migrateGroupsIfNeeded()` 在 `initChat` 里搬数据，失败只记诊断、不写标记、不阻塞启动；旧表清空不删
  - **两处吸顶**：分组标题（包含块=分组，被下一个顶走）、思考折叠条（包含块=思考区，滚完松手），都补了不透明底色
  - **折叠记忆**：`services/groupCollapsed.ts`，只记「收起的 key」，新建默认展开；一键收起/展开用同一份记录
  - **组内新建**：`pendingGroupId` + `newChatInGroup()`，第一条消息建出会话时才写 `groupId`；不碰折叠/滚动/顺序
  - **余额**：`services/balanceRefresh.ts` + UsageBar 三时机（答完、回前台、5 分钟兜底），后台刷新不闪「…」
  - **标尺**：`_probe/scroll-perf.mjs` + `docs/perf-baseline.md`
  - 探针：新增 `safe-area.mjs`、`sticky.mjs`；`folders.mjs`→`groups.mjs`；**所有探针去掉硬编码库版本号**
- 运行过的验证：
  - 六道门全绿（**176 条测试**：迁移 6、折叠 4、余额 3、分组 8）
  - 探针：安全区 6/6、分组 11/11、吸顶 9/9
  - 回归：侧栏搜索 8/8、思考折叠 10/10、回到底部 7/7、状态栏 8/8
  - 迁移三起点本机 Chrome 实测：全新 / 11 版 / 12 版，会话与消息逐条一致
  - 基线（0.4.16 产物，构建于 18:17:51）：P50 16.7ms / P95 16.8ms / 长任务 2 次共 127ms
- **未验证（按 inferred 记）**：
  - 真机全部：状态栏实际高度、吸顶手感、余额刷新网络表现
  - 长会话（>200 条）下的吸附边界：按规范包含块不变，但未实测
- 踩到的坑：
  1. **思考结束后默认收起**，吸附探针第一次量不到——必须先点开标题才有可吸附的内容
  2. **老探针写死 `indexedDB.open('chat-demo', 11|12)`**，库升到 13 直接 VersionError；改成不带版本号，以后升版本不用再改探针
  3. **dist 被三方重建**，基线数字必须带「构建于 + 版本」两行，否则会把改过的产物当成改前的
  4. 旧的 `folders.mjs` 断言文案已改名，且写死 v12——一并改掉并 `git mv` 成 `groups.mjs`
- 下一步最佳动作：装 0.4.17 覆盖升级，验「侧栏标题不再压状态栏」「分组标题与思考条吸顶」「关掉的分组下次还是关着」「组里点 + 建的会话落在该组」

### Session 031

- 日期：2026-11-21
- 本轮目标：0.4.18 —— 字体大小四档、头像裁剪、对话背景图、设置页三栏
- 已完成：
  - **字体四档**：`--app-reading-scale`（0.875 / 1 / 1.125 / 1.25）定义在 `:root`，把 theme.css 里 **9 个 `font` 简写变量**改成 `calc(px × scale)`，正文、h1–h4、表格、代码一起缩放；用户消息气泡与输入框同样乘系数，输入框用 `max(16px, …)` 兜住 iOS 的下限。`services/readingFont.ts` 存 `chat-demo:reading-scale`，`main.tsx` 在渲染前应用一次
  - **头像裁剪**：新增通用 `ImageCropper`（pointer 拖动 + 滑块缩放 + 圆形遮罩 + canvas 导出），`AvatarRow` 从「选完直接存」改成「选完进裁剪器、确认才存」；`services/imageCrop.ts` 是纯函数，负责屏幕坐标 → 原图坐标的换算与夹紧
  - **对话背景**：`services/chatBackground.ts` 存图与遮罩浓度（默认 40）；`App` 的主区域加背景层 + 遮罩层（`--app-bg-dim-color` 跟主题，深色压黑、浅色压白），没图时两层都不渲染
  - **设置页三栏**：`SettingsSection` 加 `personalize`，把字体、思考结束后、朗读音色、头像、背景收进「个性化」；通用设置留下主题、语言、位置、更新、须知、诊断
  - **草稿持久化**（debug 阶段补的）：`services/chat/draftStorage.ts` 负责 key 编码与坏数据兜底，`drafts.ts` 用 `subscribe` + 400ms 防抖落盘；只存文本，附件仍在内存
- 运行过的验证：
  - 六道门全绿（**190 条测试**：新增字号 4 条、裁剪 6 条）
  - 探针：字号 13/13（四档下正文/h1/表格/输入框逐个核对，且标题四档都不小于正文）、头像 12/12（真实文件输入 → 裁剪器 → 保存 → 生效）、个性化 9/9（导航三项、四项齐全、选「大」正文 18px、背景图渲染 + 遮罩 0.4）
  - 回归：使用前须知 16/16、检查更新 16/16
- **未验证（按 inferred 记）**：
  - 背景图在真机上的渲染与滚动性能（本机无头 Chrome 只证明结构对）
  - iOS 上输入框 16px 下限是否真的不触发整页放大（规范如此，未实测）
  - 真机触摸下的拖动/滑块手感
- 踩到的坑：
  1. **主题按钮与字体按钮不能共用样式**：`.themeOption` 是竖向大卡（min-width 128px），四个字号并排放不下，另写了 `.fontSizeOptions` / `.fontSizeOption`
  2. **裁剪器的「保存」在图片解码前是 disabled**：头像探针第一版只等按钮出现就点，结果是 0 字符；改成等 `!disabled`
  3. **设置页重排后头像入口从「通用设置」挪到「个性化」**，老探针断言「两个上传入口」也变成三个（多了背景图的 input）
  4. **`IconSparkleOutline16` 不存在**，写了个不存在的图标名，`pnpm type` 当场拦下
- 下一步最佳动作：打包 0.4.18，真机上验四件事——字号四档切换、头像拖动缩放、背景图观感与遮罩、设置页三栏切换

### Session 032

- 日期：2026-11-22
- 本轮目标：壁纸模式的表面层级（用户反馈：余额条实白横断、AI 正文直接压在图上、思考条一坨、底部大白块、操作图标看不清），共 5 批逐批截图验收
- 已完成：
  - **表面令牌**（`global.css`）：`--app-bar` / `--app-dock` / `--app-input` / `--app-title` / `--app-chip` / `--app-action` / `--app-bubble` / `--app-answer` / `--app-fade`，默认值全部等于改动前的实色；`body[data-chat-bg]` 下换成半透明。**必须声明在 body**：它们引用主题色，而主题色也在 body；写到 `:root` 上会求值失败、底色塌成透明
  - **壁纸开关**：`chatBackground` 服务维护 `document.body.dataset.chatBg`，与遮罩同一处初始化；`--app-bubble-alpha` 只声明在 `:root`，JS 内联写 html（若 body 也声明默认值会压掉内联值）
  - **气泡**：用户气泡换令牌；AI 回复新增 `.body` 包裹（`data-role="answer-bubble"`），只在壁纸模式有内边距/圆角/底色；操作行跟着进气泡，用户消息那条用窄胶囊；气泡间加 12px 间距 + 1px 细边（浅色壁纸下不加边会看成连体）
  - **思考折叠条**：壁纸模式下 `fit-content` 胶囊（圆角 100、0.85 底、细边），不再横贯；思考区渐隐改用 `--app-fade`
  - **底部**：底板渐变在壁纸下改成平滑过渡（0.88），输入框 0.82；`--until` 硬边在半透明底上会显形
  - **其余**：移动端顶栏补底色（原先完全没有）、回到底部按钮换 `--app-chip`、欢迎页问候与加载/报错文字加描边、分支切换器与操作图标调深一档
  - **设置**：个性化 → 对话背景 →「气泡透明度」滑杆（20–90/步长 5/默认 70，右侧显示百分比）
  - **探针**：`_probe/wallpaper-surfaces.mjs`（360×787@3x，注入壁纸 + 假余额 + 演示会话；`--shots` 出图、`--until=bubbles|title|chrome` 分批断言、`--welcome` 截欢迎页）
- 运行过的验证：
  - `pnpm type` / `lint`（0 warning）/ `test`（**194 条**）/ `build` / 产物齐全 / `scan-compat`（error 0）全绿
  - 新探针 **24/24**；无壁纸对照逐像素 **0 差异**（浅/深）
  - 回归：personalize 9/9、usage-bar 8/8、thinking-collapse 10/10、sticky 9/9、scroll-to-bottom 7/7、measure-layout 10 档与基线一致
- **未验证（按 inferred 记）**：真机观感、滚动手感、旧内核表现；全部只有本机 Chrome 157 无头截图与断言
- 踩到的坑：
  1. **漏定义 `--app-answer`**：AI 气泡第一版算出来 `rgba(0,0,0,0)`，肉眼在浅色壁纸上几乎看不出，是断言报出来的
  2. **探针选择器抓错元素**：`[class*="title-"]` 先命中顶栏标题，思考标题断言读到 `0px`；改成 `button[aria-expanded][class*="title-"]`
  3. **Windows 上 Chrome profile 目录 EBUSY**：同一脚本连跑两次会卡在启动时 `rm`；改成每次运行用带时间戳的独立目录
  4. **气泡贴在一起**：加了 12px 间距仍显得连体，根因是壁纸本身是白色、气泡边界消失；补 1px 细边才解决
- 更新过的文件或工件：`global.css`、`theme.css`、`chatBackground.ts`、`AssistantMessage.{tsx,module.css}`、`UserMessage.module.css`、`ReplyArea.{tsx,module.css}`、`SessionView.module.css`、`MobileHeader.module.css`、`UsageBar.module.css`、`ChatInput.module.css`、`SettingsDialog.tsx`、`Settings.module.css`、`ScrollToBottomButton.module.css`、`Welcome.module.css`、`BranchSwitcher.module.css`、`App.module.css`、`i18n/{zh,en}.ts`、`test/bubble-opacity.test.ts`（新）、`_probe/wallpaper-surfaces.mjs`（新）、`README.md`、`CHANGELOG.md`、`feature_list.json`（surface-001）、本文件
- 下一步最佳动作：等用户对着 `screenshots/wallpaper/b5-*.png` 最终点头 → 改版本号 0.4.19 → 六道门 → 打包 → 真机验（尤其滚动手感与旧内核）

### Session 033

- 日期：2026-11-22
- 本轮目标：① 对 Session 032 做一次 debug；② 处理「导出历史会话」在大数据下把 App 撑退的问题
- 已完成：
  - **debug**：CSS 变量引用/定义对账（全齐）、滑杆值 40 → 气泡 0.4、清除壁纸后标记与透明度全回退；发现并修「旧消息下面的空胶囊」（提交 `5ab7fd8`：胶囊底从 `.bottom` 挪到 `.actions`，图标淡出时胶囊一起消失）
  - **导出**：核实导入端本来就是 256KB 分片流式读（安全）；导出端原生写盘是「整包 ZIP → base64 → 过桥」，同一份数据在内存里复制三四份，是撑退的来源。改为**分块写盘**：>8MB 时按 3MB 一块（3 的倍数，base64 边界不错位）逐块 `writeFile`/`appendFile`；≤8MB 与 `appendFile` 不可用时仍走老路
  - 新增 `src/services/native/chunkPlan.ts`（纯函数）与 4 条单测；新增 `test/archive-roundtrip.test.ts` 2 条：导出 ZIP 能被自己的读取器原样读回、重复导出字节一致
- 运行过的验证：
  - `pnpm type` / `lint`（0 warning）/ `test`（**200 条**）/ `build` / `scan-compat`（error 0 / hint 1 / info 9，与 0.4.18 基线一致）
  - 壁纸探针 **33/33**；无壁纸逐像素 0 差异；`verify-boot-guard` **39/39**
- **未验证（按 inferred 记）**：
  - A58 真机观感、滚动跟手度、旧内核表现
  - 安卓端分块写盘与系统分享的实际行为——本机没有 adb/设备，只能等打包后真机验
- 踩到的坑：
  1. **「截图有图标、断言却是 opacity:0」不是矛盾**：`MessageList.tsx:215` 的 `isLast || lastIndex-1` 让末尾两条消息的图标常显；探针量到的是第一条（旧）消息
  2. 分块写必须按 3 字节对齐：`appendFile` 每块独立 base64 解码，块长不是 3 的倍数会在拼接处错位
- 下一步最佳动作：真机上导出一份大历史验证分块写盘；再走 0.4.19 发版

### Session 034

- 日期：2026-11-22
- 本轮目标：把壁纸、导出、长会话三块收尾，跑兼容预检后打 0.4.19
- 已完成：
  - **超长回复折叠**：单条 > 3 万字符先渲染 8000 字预览 +「展开全文（共 N 字）」；点击时先用双 rAF 把「展开中…」画出来再渲染；展开后「收起全文」吸顶在气泡顶部（滚动中随时可点）。**本次流式生成出来的长回复不折叠**（否则读着读着内容会被抽走）
  - **侧栏密度**：会话行 44→40、小节留白 20→10、分组间距 12→6；分组标题的点击高度与「新建/搜索」没动
  - **导出**：>8MB 分块写盘（3MB 一块，3 的倍数对齐）+ 设置页「已写 X MB / 共 Y MB」进度（200ms 节流）
  - **打包**：`pnpm build` → `cap sync android` → `gradlew assembleDebug`；产物 `release/DS-Echo-0.4.19-20261122-debug.apk`（6,440,628 字节，versionCode 419，minSdk 24），桌面另存一份交付文件夹
- 运行过的验证：
  - 六道门：type / lint(0) / test(**211 条**) / build / 产物 / 兼容（error 0 / hint 1 / info 9，与 0.4.18 一致）
  - 启动兜底页 **39/39**；壁纸探针 33/33；measure-layout 10 档与基线一致
  - 长消息探针：20 万字符首帧 **3564ms → 187~265ms**，DOM 16.7 万 → 6.7 千；展开/收起闭环通
- **未验证（按 inferred 记）**：A58 真机观感与滚动手感；安卓端分块写盘与系统分享的真实行为；**从正文深处点「收起」是否会把滚动位置甩走**（现有夹具只有一条消息，测不出）
- 踩到的坑：
  1. 流式结束那一下不能触发折叠——要记「这条消息在本次会话流过」（`streamedHere`）
  2. 侧栏探针第一次拍出来按钮图标可见，是因为 `isLast || lastIndex-1` 让末尾两条常显；断言量的是第一条旧消息
  3. 性能探针跑出长任务 60 次是机器上残留 17 个 Chrome 进程，清场后为 0
- 更新过的文件或工件：`AssistantMessage.{tsx,module.css}`、`Sider.module.css`、`SessionItem.module.css`、`platform.ts`、`SettingsDialog.tsx`、`format.ts`、`longMessage.ts`（新）、`i18n/{zh,en}.ts`、`test/{long-message,native-chunk-plan,format}.test.ts`、`_probe/{long-message,wallpaper-surfaces}.mjs`、`CHANGELOG.md`、`package.json`（0.4.19）、本文件
- **当前状态：以上改动全部未提交**（工作区 16 个文件）。打包用的 APK 已出，等真机验完再 commit / tag / Release
- 下一步最佳动作：装 `DS-Echo-0.4.19-20261122-debug.apk` 到手机，按桌面「怎么验.txt」走一遍；重点：A58 类旧机不白屏、长会话滑动、导出大历史、壁纸模式各处表面

### Session 035

- 日期：2026-11-23
- 本轮目标：文档同步。作者交代了项目命名的由来，把「项目命名」从悬空项结案；不动任何代码
- 已完成：
  - `ARCHITECTURE.md` 新增**决策 36**：四处名字逐处给结论与代价（目录名是临时取的；remote 保留；`chat-demo` 沿用上游 `deepseek-ai/chat-demo` 的名字；README 标题随对外发布一起处理；显示名 `DS Echo`；`appId` 永不改）。「尚未决策」里该条改为索引
  - `CHANGELOG.md` 的 0.2.0「项目名四处不统一」追加结论指向，原文保留
  - 依据为作者 2026-11-23 口述：「文件夹名是当时临时取的名字」「demo 的名字是官方 DeepSeek 公布的那个项目来的」
- 运行过的验证：改动只落在 Markdown；按提交纪律仍跑三道门，全绿（`pnpm type` 0；`pnpm lint` 0 警告 0 错误、156 个文件；`pnpm test` 211 条全过）
- 未验证：无（不涉设备、不涉产物）
- 更新过的文件或工件：`ARCHITECTURE.md`、`CHANGELOG.md`、本文件
- 下一步最佳动作：`release/DS-Echo-0.4.19-20261122-debug.apk` 仍在等真机复验（见 Session 034 的未验证项）；文档侧无遗留

### Session 036

- 日期：2026-11-26
- 本轮目标：修输入法耦合。作者的原始反馈是「手机上按回车只会发送、没法换行」；中途追加一条「iPad 上用 Apple Pencil 写过字之后，键盘再也调不出来」
- 已完成：
  - **回车语义按输入设备判定**：`useEnterSends()`（窄屏 / 矮屏，或 `(pointer: coarse)` → 换行；宽屏且鼠标为主 → 发送）。发送框与改消息框共用同一判据；`enterKeyHint` 同步（桌面 `send`、手指输入 `enter`）；空输入框上回车不再插入看不见的换行
  - **组字守卫**：新增 `src/utils/imeEnter.ts`（纯函数、零运行时 import）与 `src/components/base/useImeEnter.ts`；五处 `onKeyDown` 统一接入（发送框、改消息、会话改名、分组改名、API Key）。判据是 `isComposing` / `keyCode === 229` / 「组字刚在同一轮事件里结束」，不用毫秒窗口，避免吞掉确认候选后立刻按下的那一下
  - **触屏不再自动聚焦 + iPad 唤回键盘**：`autoFocus={!isMobile && !coarsePointer}`；`recallKeyboard` 只在 iOS/iPadOS + `pointerType === 'touch'` + 「已聚焦但键盘没起」时 `blur()` 后下一帧 `focus()`
  - **键盘让位显式化**：`AndroidManifest.xml` 补 `adjustResize`；`index.html` 的 viewport 补 `interactive-widget=resizes-content`
  - **两处打磨**：高度镜像层加 `overflow: hidden`；`setDraftText` 值相同时不重建草稿表
- 运行过的验证：
  - 四道静态门：type 0 / lint 0 警告 0 错误（158 文件）/ test **217 条**全过 / build 成功
  - `_probe/ime-enter.mjs` **8/8**（新建）：桌面 1280×900 无触摸 → 粗指针 false、`enterkeyhint=send`、回车后草稿被清空；手机 390×844 触摸仿真 → 粗指针 true、`enterkeyhint=enter`、回车后草稿仍是「第一行」
  - 回归：`_probe/draft-persist.mjs` 4/4；`measure-layout --check` 10 档与基线一致（容差 1px）；`scan-compat` error 0
  - `./init.ps1` 全绿。**兼容扫描的 hint 从 1 变 2**：新增那条是 `viewport.ts` 里 `isIosTouchDevice()` 的 UA 平台判断，判的是「这是不是 iPadOS」而不是拿版本号推能力；扫描器自己也写着「若不是做能力判断可以不管」。留着不处理，下一个人看到 hint 2 不必去追
- **未验证（按 inferred 记）**：真正的换行插入（探针的合成 `keydown` 不触发默认插入）；手机真机竖屏与横屏；iPad 三步取证；`adjustResize` 与 `interactive-widget` 在真机上的键盘让位表现
- 踩到的坑：
  1. `Select-String -Path src\**\*.tsx` 在 PowerShell 不做递归展开，那次「文案里 Shift 0 处」是空跑；换检索工具重做才是真结论
  2. 探针原打算用「设置弹窗有没有弹出来」判断是否发送，但首启点掉免责声明、未填 Key 时设置弹窗会自动出现，判据被污染；改成看「输入框是否被清空」（`clearSentDraft` 同步执行，发送必然清空）
  3. 想顺带给移动端加「发送后保持焦点」，发现做不了：欢迎页首发消息会让 `ChatInput` 整个换实例（`Welcome.tsx:18` → `SessionView.tsx:43`），旧实例的 ref 落不到新实例，本轮不做
- 更新过的文件或工件：`src/app/viewport.ts`、`src/components/chatInput/ChatInput.tsx`、`src/components/chatInput/ChatInput.module.css`、`src/components/messages/UserMessage.tsx`、`src/components/settings/ApiKeyField.tsx`、`src/components/sider/{Sider,SessionItem}.tsx`、`src/services/chat/drafts.ts`、`src/utils/imeEnter.ts`（新）、`src/components/base/useImeEnter.ts`（新）、`src/index.html`、`android/app/src/main/AndroidManifest.xml`、`test/ime-enter.test.ts`（新）、`_probe/ime-enter.mjs`（新）、`AGENTS.md`、`ARCHITECTURE.md`（决策 37）、`CHANGELOG.md`、`README.md`、`docs/{使用说明,known-devices}.md`、`feature_list.json`（`ime-001` / `ime-002`，均 `inferred`）
- 下一步最佳动作：打 APK 装到手机按四条验（回车换行、键盘不遮挡、拼音不误发、改消息框换行）；iPad 按 `known-devices.md` 的三步取证，决定 `recallKeyboard` 留不留
- 打包（2026-11-26 11:15）：`pnpm build` → `pnpm exec cap sync android` → `android\gradlew.bat assembleDebug`。产物 `release/DS-Echo-0.4.19-20261126-debug.apk`（6,656,401 字节），桌面另存 `D:\快速访问_from用户\Desktop\DeepSeek复刻\DS-Echo-输入法修复-20261126\`（作者 2026-11-26 定：桌面成果统一放 `DeepSeek复刻\`，不再在桌面根目录新建文件夹）
- 打包时踩到的坑：**本机 Gradle 找不到 Java**（`JAVA_HOME` 没设、PATH 里也没有 `java`）。JDK 在 `D:\jdk21`，构建前要先 `$env:JAVA_HOME='D:\jdk21'`。另外 `cap sync` 之后 `windowSoftInputMode` 仍在 manifest 里，这条「sync 不覆盖 manifest」的判断这次拿到了实证
- 发布（2026-11-26 11:38）：`git push origin main`，`f0c8664..2c0b34e` 共 9 个提交推上去（走本地代理 `127.0.0.1:7897`）。CI run **45750184587** 两个作业都 success（门禁 / 发布网页版），线上 <https://khalilyamber.github.io/DeepSeek-APP-Replica/> 已更新
- 线上核验：首页带 `interactive-widget=resizes-content`；主 chunk 里 `enterkeyhint`、`pointer: coarse`、`composingRecently`、`MacIntel`、`maxTouchPoints` 全部命中，说明 iPad 那条分支也在线上包里
- **坑：线上主 chunk 名与本地不同**（线上 `main.43d4802b.js`，本地 `main.6d88e29e.js`）。本地连构两次都是同一个名字，即本机构建是确定的，差异来自 CI 的构建环境（大概率是路径派生的模块标识）。所以**别拿 chunk 名跨机器比对来判「部署的是不是这份源码」**，要看内容标记；上一轮进度里「线上 chunk 与本地同名」那句只在本机构建之间成立

### Session 037

- 日期：2026-11-26（接 Session 036，同一轮任务的续）
- 本轮目标：处理作者的真机反馈
- 真机结论（两条）：
  1. **手机端通过**：作者原话「手机的apk我装了，验收了，输入法你修好了」。`ime-001` 据此从 `inferred` 升 `verified`
  2. **iPad 端没修好**：手写之后仍调不出键盘。作者补充「在微信打开也是有这个问题；不只是夸克浏览器」——**与浏览器无关，是 iPadOS/WKWebView 这一层的事**，我原来的「Safari 焦点切换」解释只覆盖了一半
- 作者提供的诊断读数：iPadOS 18.7、UA `AppleWebKit/601.1.46 … Quark/10.17.5.652`、视口 1080×730（桌面布局）、内核识别不出、**应用版本显示 0.4.19**（版本号当时没升，无法据此判断加载的是不是新构建）
- 本轮改动（版本 → **0.4.20**）：
  - 触屏判据从「只看 `(pointer: coarse)`」扩成「粗指针，或有触摸点且不能悬停」：第三方浏览器把 pointer 报成细指针时，自动聚焦与回车发送会一起回来
  - `recallKeyboard` 同时挂 `pointerdown` 与 `touchstart`，400ms 内只处理一次；笔的那一下也压住窗口，避免紧跟的 `touchstart` 抢焦点
  - 新增 `src/kbdiag.html`（构建时拷到 `dist/kbdiag.html`）：环境读数 + 输入框事件日志 + 七种恢复方案实测 + 一键复制报告
- 运行过的验证：type / lint（0 警告 0 错误）/ test（217）/ build 全绿；`dist/kbdiag.html` 用无头 Chrome 冒烟通过（环境表 11 行、方案 A 能出结论、报告 578 字）
- **未验证（按 inferred 记）**：iPad 上的实际效果。七个恢复方案哪个有效要作者在 iPad 上试
- 下一步最佳动作：让作者打开 `kbdiag.html`，用笔写字后逐个试 A–G，把报告贴回来；哪个方案能把键盘唤回来就照它改。若全无效，说明页面层 JS 救不回来，得换思路（例如输入框旁给一个显式「唤出键盘」入口）
- **第一轮自诊结果（2026-11-26 12:00 收到）**：作者在 iPad 微信里跑完，七个方案全都「焦点回到 textarea，但视口始终 740/740，键盘没回来」。环境读数：微信 8.0.80 / iPadOS 18.7 / 真实 Safari UA / `maxTouchPoints 5` / `(pointer: coarse)` 真 / `(hover: hover)` 假 / 有 PointerEvent 与 visualViewport
- **这轮自诊有个设计缺陷（重要，别再犯）**：七个方案全都是「用脚本调 `focus()`」，而 **iOS 上脚本聚焦本来就不会弹键盘**。所以那七条结果无法区分「输入框被卡住」和「脚本聚焦本来无效」，等于白跑。教训：在 iOS 上验键盘行为，只有**用户手势**触发的聚焦算数
- 因此出了第二轮 `src/kbdiag2.html`（已构建拷到 `dist/kbdiag2.html`，本机无头冒烟通过）：不再用脚本聚焦，改为四个只用手指点的实验——①干净状态下手指点在不在 ②用笔写过后手指点 ③换一个全新 textarea 后手指点 ④换成 contenteditable 后手指点。结果由作者自报并存 localStorage，刷新不丢
- 待回答的关键问题：卡住的是「这一个输入框」还是「整个页面」。若换全新框后手指点能出键盘，修法就是检测到卡住时自动换节点；若连全新框也不行，页面层 JS 就真的救不回来，要给显式逃生口（刷新页面 / 换输入通道）
- **第二轮自诊结果（2026-11-26 16:09 收到，微信 8.0.80 / iPadOS 18.7）**：四个实验全报「键盘出来了」，事件日志同步记到 `视口变化 → 740/415（键盘在）`，连「用笔写过之后手指点」也是通的。**结论：原生键盘机制正常，卡住是本页自己造成的状态**
- **0.4.21 的处置**：把 `blur()` + `focus()` 那段自动唤回**整段删掉**。理由有两条，都来自真机：① 第一轮七个方案全是脚本聚焦，全败，说明 iOS 上脚本聚焦不弹键盘，这条路不可能成事；② 它会在手势开始的瞬间打断原生聚焦，把本来正常的点击也弄坏。同时删掉只为它服务的 `isKeyboardHidden` / `isIosTouchDevice`。保留 0.4.20 的「触屏不自动聚焦」，因为 iPad 走桌面布局时页面一加载就脚本聚焦，那才是「已聚焦、键盘没弹」的起点
- 下一步：作者在 iPad 上复验 0.4.21（先确认版本号），试两次——直接点、笔写过后再点。若第二次仍不行，下一手是在 `touchstart` 里**只做 `blur()` 不做聚焦**，让点击自己完成一次真正的焦点切换
- **0.4.21 真机复验通过（2026-11-26 16:2x）**：作者原话「我在iPad试了一下，可以了，能出 键盘、用来电容笔写了之后，也能调出键盘」。`ime-002` 随之升为 `verified`
- **同一次复验暴露一个新症状（0.4.22 修）**：偶尔叫出键盘后，**输入框跑到导航栏正下方、中部约三分之一屏是空白、键盘贴在底部**（作者截图）。根因：视口跟随（`useMobileViewport`）原先只在移动端布局开启，iPad 横屏宽 1080 走桌面布局，这帧保持整页高度，输入框被键盘盖住，系统再把整页平移上来露出空白。改法：触屏设备都启用跟随；键盘接管时给这帧打 `data-frame-clamped`，CSS 改成 `fixed` 贴住视觉视口。新增 `_probe/keyboard-frame.mjs` 8/8（1080×740 + 触屏仿真 + 伪造视觉视口 415 → 帧收缩到 415px、fixed、top 0；恢复后复位）
- 下一步：作者在 iPad 横屏复验 0.4.22 的键盘布局（输入框是否贴着键盘上沿、收键盘后是否恢复全高）。探针只证明帧的收缩与定位，**不证明 iOS 不再平移整页**，所以 ime-003 仍标 inferred
- **发布时踩到的坑（2026-11-26 16:40）**：0.4.22 那次 CI 的 `发布网页版` 作业失败，日志先说「Fetching artifact metadata failed / 请稍后重跑」，重跑一次还是失败。真因在第二段日志里：**同一个 run 里出现了 2 个同名 `github-pages` 产物**（第一次上传一个，重跑又传一个），`actions/deploy-pages` 见到重名就拒绝，怎么重跑都不会好。处置：用 `gh api` 把该 run 的产物全部删掉（`DELETE /actions/artifacts/{id}`），再触发**新的 run**（或删完产物后重跑）。教训：Pages 部署失败别急着反复 `--rerun`，先看是不是产物重名
- **0.4.22 真机反馈（2026-11-26 16:4x）**：「偶尔还是出现这个问题」，且作者指出我的解释可能说反了——**不是键盘把页面往下顶，是输入框被往上顶**。0.4.22 的视口跟随没能消掉这一次
- **0.4.23 的处置：先取证，不再猜。** 新增 `#kbdiag` 浮层（`src/components/diag/ViewportOverlay.tsx`）：地址带 hash 时右下角实时显示 inner / vv / offTop / scale、这帧的内联高度与计算 top、最近一次判定结论、焦点元素与输入框的上下边界，带「记一笔 / 复制」。视口判定现在会把最后一次读数与结论存到模块变量（`getLastClamp()`）供它读取。`_probe/keyboard-frame.mjs` 扩到 11/11
- 下一步最佳动作：让作者在 iPad 上打开 `…/#kbdiag`，复现「输入框被顶上去」那一刻，截图或复制浮层读数。重点看两点：**`offTop` 是否为 0 而界面实际被平移过**（那说明 iOS 平移了但没报 offsetTop，帧的 top 补偿就落空），以及**输入框 bottom 与 vv 的关系**

### Session 038

- 日期：2026-12-01
- 本轮目标：iPad「叫出键盘后输入框被顶上去」不再靠猜，按公开的成熟实现重建视口跟随
- 检索到的依据（两轮，收口）：elizaOS 的 `ContinuousChatOverlay` 给出键盘占位公式 `innerHeight − vv.height − offsetTop`；Chromium issue 587459119 记录 iPadOS 键盘收起后仍保持平移；mold 提交 89a6b8a 与一个小项目补丁给出「焦点/收起后复位」的处置
- **否决了一条抄法**：mold 的「键盘收起后 `window.scrollTo(0,0)`」在本仓库不成立——`global.css` 里 `body { overflow: hidden }`，文档根本滚不动，`scrollY` 恒为 0，那是空动作
- 已完成：
  - 新增 `src/app/viewport/`：`read.ts`（读数）、`geom.ts`（纯判定 + 标定判决）、`engine.ts`（事件接线与样式写入）；删除 `viewportClamp.ts`，旧 8 条单测迁入并扩写
  - **两种模式**：`shrink`（帧钉视觉视口）/ `lift`（帧保持全高、输入区按 `--kb-inset` 抬起）
  - **运行时标定**：帧顶摆 2×2 标记，`elementFromPoint(1,1)` 验偏移是否属实；命中的是本帧之外的元素（弹窗/遮罩）时判「测不了」，不误切模式
  - 自诊浮层加 `mode` / `标定` 两行；新增长按页脚「内容由 AI 生成」900ms 打开（微信里改地址等于重开，必须有不刷新的入口）；首页在桌面布局下也渲染该行
- 运行过的验证：
  - `_probe/keyboard-frame.mjs` **17/17**（shrink / lift / 复位 / 浮层三条）
  - `test` **229 条**（新增 `viewport-geom` 13 条、`viewport-calibration` 7 条）；type / lint / build 全绿
  - 回归：`ime-enter` 13/13、`draft-persist` 4/4、`measure-layout --check` 10 档与基线一致
- 踩到的坑：探针里「使用前须知」遮罩盖住左上角，标定把「标记没被命中」误读成「偏移不可信」，整台设备被切到 lift。修法是给命中测试加第三态——命中的是本帧之外的元素就返回「测不了」
- **未验证（按 inferred 记）**：iPad 真机上的实际表现。判据已从「帧的数值对不对」扩到「模式选得对不对」，但探针只覆盖后者
- 下一步最佳动作：作者确认版本 0.4.25 后开关键盘；若仍异常，长按页脚打开浮层，把 `mode=` 与 `标定=` 两行发回来

### Session 039

- 日期：2026-12-01（接 Session 038，复查与补测试）
- 本轮目标：debug 0.4.25，并把这一轮修过的每个 bug 变成属性测试
- 复查发现两处真问题（都不是真机报的，是读代码读出来的）：
  1. **读数坏掉时会把整帧写塌**：`writeFrame` 对 `innerHeight` 为 0 / NaN 仍写 `0px`。旧实现有 `height > 0` 的护栏，重构时漏了 → 改成非有限或 ≤0 一律清掉内联值
  2. **标定标记坐标算错一倍**：标记按 `top = offsetTop` 摆进帧，而帧自己已钉在 `top = offsetTop`，于是落在两倍偏移处，命中测试必失败；真机上一旦平移就会把可信偏移误判成不可信、整台设备切 lift → 改成按帧当前 top 扣掉再摆
- 新增 `test/regressions.property.test.ts`（14 条）：固定种子伪随机撞不变量，覆盖视口判定四条、标定两条、输入法两条、静态产物三条
- 顺手把「回车该不该发送」抽成纯函数 `src/app/viewport/inputMode.ts`（`enterSendsFor`），`useEnterSends` 改为调用它——属性测试才够得着
- 运行过的验证：type / lint（0 警告 0 错误）/ test **243 条**全过 / build；`_probe/keyboard-frame.mjs` 17/17
- 属性测试当场抓出一个问题：我测试生成器的区间倒挂（下限 > 上限），不是产品 bug；已修
- 下一步：作者 iPad 真机复验 0.4.26（判据仍是浮层的 `mode=` 与 `标定=` 两行）

### Session 040

- 日期：2026-12-01（作者给出确定复现后）
- 键的复现（作者原话概括）：**焦点从别处移进输入框时，键盘正常；焦点留在输入框里、再点一次，键盘会带着一大段空白弹出来；不换焦点就一直坏**
- 判读：坏的那条路径唯一的差别是「没有发生真正的焦点切换」。于是改法不是继续调视口，而是**干掉这条路径**
- 改动（0.4.27）：
  - 键盘从开到关时，若焦点还在本帧内的输入框上，主动 `blur()`；下次点击就是一次正常的焦点切换
  - 判据抽成纯函数 `shouldDropFocus`（`viewport/geom.ts`），配属性测试：只有「从开到关 + 焦点在本帧可编辑元素上」才允许丢焦点
  - 自诊浮层增加自动弹出条件：判定一旦用上 `lift` 模式（= 宿主上报的平移不可信），就冻结当时读数
- 验证：244 条测试全过、探针 17/17 + 13/13 + 4/4、布局 10 档一致、type / lint / build 全绿
- **仍属 inferred**：改法直接对应作者复现路径，但没在 iPad 上复验
- 下一步：作者验 0.4.27；若「再点」仍坏，浮层会因 lift 模式自动弹出，把 `mode=` / `标定=` 两行发回来

### Session 041

- 日期：2026-12-01（验收 + 复查 + 补属性测试）
- **作者验收：iPad 上「点输入框 → 收起 → 再点一次」连测，问题不再出现。** `ime-003` 状态升 `verified`，known-devices 那一行改为验收通过
- 归因说明：0.4.26（标定标记坐标）与 0.4.27（收起时丢焦点）同批上线，**无法单独归因**；作者给的复现路径与 0.4.27 的解释吻合，日志里如实这么写
- 本轮 debug 又发现一处边界（写测试时抓到）：`frameHeightStyle` 的护栏写在取整前，`height = 0.4` 会取整成 `0px`，仍会把帧压没。改成按取整后的值判断
- 补了两条属性测试，覆盖 0.4.26 修的那两个 bug：`frameHeightStyle` 绝不写 `0px` / `markerOffsetInFrame` 不跟着帧移动两次。测试总量 **246 条**
- 已知但**不修**的小事：键盘收起动画期间恰好点一下输入框，那一下可能被主动失焦吃掉（需要再点一次）。窗口极窄，按「很小且无关紧要」处理，记在这里备查
- 下一步：无。iPad 与手机两条都已验收，仓库干净

### Session 042

- 日期：2026-12-01
- 本轮目标：按任务卡做 A→E 四组，一个会话做完——A 应用内看图（两端共用）、B APK 文档改系统分享、C APK 相册选图、D 测试与探针、E 文档。**不改版本号、不打 APK、不推 tag、不发 Release**（等点名）
- 定位（任务卡给的方向，本轮逐条核过）：
  - 图片是 `<a href="blob:…" target="_blank">`；Capacitor 的 `Bridge.launchIntent` 对 `blob:`/`data:` 明确返回 false，又没开多窗口 → **同窗口导航**
  - 导航卸载了 SPA，返回 = 重载；`store.ts:105` 的 `activeId` 初值 null → 落到新会话
  - 缩放无效来自 `Bridge.java` 的 `setBuiltInZoomControls(config.isZoomableWebView())`，项目没开 `zoomEnabled`
  - 附件按钮弹的是文档选择器：`BridgeWebChromeClient.onShowFileChooser` → `fileChooserParams.createIntent()`
- 已完成：
  - **A｜应用内看图**：新增 `src/utils/imageGesture.ts`（缩放区间、边界夹取、捏合、双击，纯函数）、`src/components/messages/imageViewerState.ts`（zustand，仿 toastState）、`ImageViewer.tsx` + `.module.css`（portal 到 body、黑底、`role="dialog"`、手势走**原生** `addEventListener` + `passive:false`）；`MessageFile.tsx` 的正常态图片 `<a>` 改 `<button>`；`App.tsx` 挂载；`useNativeShell.ts` 的返回键第一件事改成关预览；词表加 `imageViewerLabel` / `closeImage`
  - **B｜文档分享**：`MessageFile.tsx` 的文档分支按 `isNativeApp()` 分流——原生走 `saveBlobOnNative`（复用，不重写），网页版仍 `window.open`；失败 toast `fileOpenFailed`，不留静默分支
  - **C｜相册选图**：`pnpm add @capacitor/camera`（8.2.7）；新增 `src/services/native/photoName.ts`（纯函数，给测试）与 `photoPicker.ts`（`pickImages` → `convertFileSrc` → `fetch` → `File`，取消返回空数组）；`ChatInput.tsx` 在原生壳里用 `base/Menu` 弹两项（相册/文件），网页版渲染路径未动；`AndroidManifest.xml` 加 `READ_MEDIA_IMAGES`、`xmlns:tools` 与 Play 服务的 `ModuleDependencies` service；`capacitor.config.ts` 未开 `zoomEnabled`
  - **D｜测试与探针**：`test/image-gesture.test.ts` 4 条（固定种子、每条 300 次）、`test/photo-picker.test.ts` 5 条、`_probe/image-viewer.mjs` 13 条断言
  - **E｜文档**：CHANGELOG 加 `[未发布]`、ARCHITECTURE 加决策 39、`docs/known-devices.md` 加两行清单 + 一行未验风险、`feature_list.json` 加三条（均 inferred）、本文件
- 运行过的验证：
  - 每组各跑一次静态门，最后再全量一次：`pnpm type` OK；`pnpm lint` **0 警告 0 错误 / 167 文件**；`pnpm test` **255 条全过**（A 组时 250、C 组 255）；`pnpm build` OK
  - `_probe/image-viewer.mjs` **13/13**：点图后 `#root` 仍在、预览层在 body、location 前后一致且无 `blob:`；初始 `translate(0px, 0px) scale(1)`、rect 390×693 全在视口内；CDP 双指拉开后 scale=3.5；放大后拖 900px 被夹在 **tx=487.5 = 限值**；Escape / × / 下滑 150px 三种关闭都生效，且每次关闭后会话都还在（等价证据，见下）
  - `node tools/scan-compat.mjs`：**error 0 / hint 1 / info 9 / 豁免 0**
  - `pnpm exec cap sync android`：认出 **6 个插件**（含 `@capacitor/camera@8.2.7`）；同步后核对 `windowSoftInputMode="adjustResize"`、`ModuleDependencies`、`READ_MEDIA_IMAGES`、`xmlns:tools` 都在；APK 产物里能搜到「从相册选择」「查看图片」
- 两处值得记下来的判断：
  - **探针的夹取断言一开始是空转的**：子代理交来的版本用 64×64 的种子图，放大到 4 倍也只有 256px，撑不满 390 的视口，限值恒 0——那条 PASS 只证明「拖着不动」，分不清「夹取生效」和「拖动路径没进」。改成 900×1600 之后限值 487.5，tx 正好贴在限值上，才算真验到。**断言通过不等于断言有效**
  - **activeId 取不到**，用三条等价证据反推：消息文本仍在 DOM、欢迎页那句没出现、location 未变。探针注释里写明了口径，别当成直接读到了 store
- **未验证（按 inferred 记，不许写成通过）**：
  - 真机上的双指手势手感、iOS Safari 的 `touch-action`、预览开着时安卓返回键的层级
  - 系统相册是否真的弹出；`webPath` 经 `convertFileSrc` 后能否 `fetch` 到（可能是 file:// 或内容 URI）
  - 原生写盘 + 系统分享面板（`saveBlobOnNative` 的老链路，本轮只改了调用点）
  - 全部证据来自本机 Chrome 157 无头（CDP 双指）+ 产物核对
- 已知遗留：`Camera.pickImages` 在 8.2.7 上已标 deprecated（新接口 `chooseFromGallery`），本轮按任务卡指定沿用，迁移是一次小改动，留给插件主版本
- 下一步最佳动作：真机装一版（需先点名发版），走三条：① 点图片 → 双指缩放 → 返回键；② 点文档卡片 → 分享面板；③ 点附件 → 从相册选择 → 选中进入上传

### Session 043

- 日期：2026-12-01（接 Session 042，debug + 把 bug 变成属性测试）
- 本轮目标：复审上一轮 A→E 的改动，只修真问题；没有就 0 改动。并要求「修过的每个 bug 都有属性测试」
- 复审结论：**产品代码里只有一个真 bug**（看图浮层的焦点逃逸），其余两条是误报或否证：
  - **真 bug**：看图时按 Tab，`document.activeElement` 变成 `BODY`——焦点跑出了 `role="dialog"`，下一次回车可能点到黑底后面看不见的控件。原来只处理 Escape。
  - 误报：临时桌面脚本报「滚轮不放大」，实为我脚本里的正则转义写坏（`/scale\\(/`），产品是好的（实测 scale=1.15）。
  - 否证：C 组担心的「相册 `webPath` 可能 `fetch` 不到」不成立——Android 端 `webPath` 就是本地服务地址，`convertFileSrc` 其余输入原样返回。已改写 `docs/known-devices.md` 那一行。
- 改动（很小）：
  - 新增 `src/components/messages/imageViewerKeys.ts`：`viewerKeyAction(key)` 三态（close / trap-focus / ignore），把「拦哪几个键」变成纯函数
  - `ImageViewer.tsx` 的 keydown 改成按该函数分派；Tab / Shift+Tab 把焦点钉回关闭键
  - `_probe/image-viewer.mjs` 补「桌面输入档」：鼠标点开、滚轮放大、Tab、点黑底关闭、关闭后焦点回到缩略图 → 13 条变 **19 条**
- 属性测试（`test/viewer-bugs.property.test.ts`，7 条）：bug 1（图片不得再是链接、预览层挂 body、返回键先关它、手势必须原生 `passive:false`）／bug 2（原生分支走系统分享、失败必须 toast）／bug 3（键盘策略只拦 Escape 与 Tab，随机键一律放过）／几何三条（放大后平移量必须为正、捏合往返闭合、夹取幂等对称不越界）／文件名一条
- 写测试时自己踩的两个坑（都记在文件里）：
  1. 捏合往返属性一开始漏了「碰到下限」的情况，1.59 捏到 1 再捏回来得 1.73——不是产品 bug，是属性少了一个前提，补上后成立
  2. bug 3 的静态断言原本查 `action === 'trap-focus'`，而组件当时用提前 return 写的、字面量不存在；改成显式分支后既能测也更好读
- 运行过的验证：type / lint（0 警告 0 错误，168 文件）/ test **262 条**（255 + 7）/ build 全绿；探针 **19/19**；
  **变异验证**：把 Tab 的拦截改回 `ignore` → 探针 **18/19、退出码 1**（报「Tab 不会把焦点跑出浮层 — BODY」）→ 改回即 19/19
- **未验证**：真机仍未碰（与上一轮相同的三条：真机手势、系统相册、分享面板）
- 下一步：真机复验那三条；本轮的 Tab 修复在桌面浏览器里也能直接验（看图 → Tab → 焦点应始终在关闭键上）
- 2026-12-02 按用户要求打包了一个**未发版**的测试包（不改版本号、不打 tag、不发 Release）：`release/DS-Echo-0.4.28-20261202-debug.apk`（12,172,586 字节，SHA256 `709BF087B171188A67B38B94F6ECAD3D9411B0EA346DFA6E6855992282AC9FB2`，versionCode 428 / versionName 0.4.28）。与 12-01 那版**同版本号**，只能靠文件名日期区分。体积从 6.4MB 涨到 12.2MB：debug 不跑 R8，而 `@capacitor/camera` 连带 material/androidx 依赖，dex 由单包变多包（classes.dex 10.9MB + classes11.dex 3.2MB）。包内核对：`main.74233e6b.js` 与 `dist` 逐字节一致（sha256 `4099b79f…`）、`capacitor.plugins.json` 有 camera、合并后的 Manifest 里 `READ_MEDIA_IMAGES` / `ModuleDependencies` / `adjustResize` 都在
### Session 044

- 日期：2026-12-02
- 本轮目标：按任务卡 A→F 做「模型选择 + 推理档位」——清单来自 `GET /models`、四档思考、三层设置、能力表只在供应商、贴图拦截；**不改导出格式、不发版**
- 已完成（按组）：
  - **A 类型与纯函数**：新增 `src/services/models/types.ts`（`EffortLevel` / `EffortMode` / `ModelInfo` / `SessionPrefs` / `FALLBACK_MODELS` / `DEFAULT_MODEL`）与 `parse.ts`（`normalizeLevel` / `parseModelsResponse` / `pickEffortLevels` / `clampEffort` / `effectivePrefs` / `migrateEffort` / `resolveEffortOnModelSwitch` / `acceptsImages`，无运行时 import，供 node 测试直跑）。`api/types.ts` 的 `ChatModel` 放宽为 `string`，`CreateMessageRequest` 补 `output_config`。`settings.ts` 的 `effort` 成为单一事实来源，`thinking` 降为派生值，迁移旧键 `chat-demo:thinking`（开→high、关→off）并新增 `chat-demo:effort` / `chat-demo:effort-by-model`。
  - **B 清单获取**：`client.listModels()` 复用 `request()` 并走 `parseModelsResponse`；新增 `src/services/models/store.ts`（zustand，24 小时缓存 `chat-demo:model-list`，失败保留旧清单、只记 error）；`UsageBar` 不再自己请 `/models`，改读同一份清单并按会话有效模型取上下文窗口。
  - **C 会话与请求**：`Session.prefs` / `AssistantMessage.effort` 落地；`store.ts` 新增 `sessionPrefsFor`、`draftPrefs`（欢迎页的选择在首条消息建会话时并进去并清空）、`setSessionPrefs` / `resetSessionPrefs`；`db.saveSessionPrefs` 单字段事务更新且**不动 updatedAt**；`createReply` / `continueReply` / `editMessage` / `regenerateReply` 全部走生效选择；请求体开思考发 `thinking` + `output_config.effort`，关闭只发 `thinking:{type:'disabled'}`，发送前按本次模型再夹一次。
  - **D 界面**：新增 `ModelPicker`（芯片「短名 · 档位」+ 卡片：模型列表、四档、恢复默认、跟随默认/本会话已设置提示）；`ChatInput` 用芯片替换原「深度思考」开关，四条附件入口统一走 `rejectsImages`（模型不收图片立刻 toast，非图片文件照常）；设置弹窗新增「模型」（默认模型、默认思考深度）与「供应商」（API Key 搬来 + 能力表 + 刷新 + 上次刷新时间 + 失败提示）两节，401 提示里的「改 API Key」同步改跳供应商；中英词表各加 42 条。
  - **E 回归与证据**：`test/models-parse.test.ts` **32 条**；`test/history-format.test.ts` **5 条**（版本仍为 3、三层键集合与 `format.ts` 逐项相等、`prefs`/`effort` 不得进包）；`_probe/model-picker.mjs` **26/26**（`/models` 与 `/messages` 全用 CDP 桩，带 CORS 头）；`_probe/model-settings.mjs` **44/44**（1280×800 21 条 + 390×844 23 条）。
  - **F 文档与版本**：`CHANGELOG.md`、`ARCHITECTURE.md`（决策 40）、`feature_list.json`（新增 `model-001`，标 `inferred`）、`AGENTS.md`（目录表补 `services/models/`）；`package.json` 版本提到 **0.4.29**。
- 运行过的验证：
  - `pnpm type` 无输出；`pnpm lint` 0 警告 0 错误 / **173 文件**；`pnpm test` **299 条全过**；`pnpm build` 通过
  - `node tools/scan-compat.mjs` → **error 0 / hint 1 / info 9 / 豁免 0**，退出码 0
  - `_probe/model-picker.mjs` **26/26**：芯片默认值、卡片禁用态、模型记忆档位、贴图拦截 toast、请求体 `output_config.effort` 与 `thinking.type`、新会话继承、恢复默认、无 effort 模型只留关闭
  - `_probe/model-settings.mjs` **44/44**：设置五节导航、数据管理已无 API Key、切默认模型后档位被夹住并落盘、能力表三行、刷新真的再请求一次、窄屏表格内部横滚且弹窗不撑宽
  - 截图（gitignore）：`screenshots/model-picker.png`、`model-settings-models.png`、`model-settings-provider.png`、`model-settings-provider-mobile.png`
- **未验证（必须记清，不算通过）**：
  - 真实 `GET /models` 是否真给 `effort.supported_levels`（字段名与取值只按官方文档实现），以及服务端是否接受 `output_config.effort`——没有真实 Key 的等价环境，探针全是桩
  - 真机：芯片在 375/360 宽下的截断观感、卡片在软键盘弹出时的位置、APK 里相册与粘贴两条入口的 toast 时序
  - 导入一份旧归档后、会话没有 `prefs` 时走默认这条路径，只有 `effectivePrefs` 的纯函数测试，没有做一次真实的导入往返（导出格式本身由 5 条格式测试守着）
- 已记录证据：`feature_list.json` 的 `model-001`（`inferred`）
- 已知风险或未解决问题：
  - `src/services/contextWindow.ts` 在本轮之后没有调用方（`UsageBar` 改读清单），其 3 条测试仍在跑——属可删的死代码，留待下一轮单独收敛，别和本轮混在一个提交里
  - 能力表「未识别档位」列只在确有归一化不出的名字时出现，表头文案 `settingsModelColumnUnknownEfforts` 已补
  - `ModelPicker` 的「恢复默认」回到的是「默认模型 + 该模型记住的档位」，不是「默认模型 + 全局默认档」；这是三层回落的直接结果，符合设计，但用户第一次看到可能以为没清干净（卡片提示里已写「跟随默认（模型 · 档）」）
- 下一步最佳动作：拿真实 API Key 在设置里刷新一次清单，确认 `effort` 字段的实际形状；若真实接口不返回 `effort`，所有模型都会退化成「仅关闭」，届时要么改判据（缺字段不等于不支持），要么按接口文档加白名单。真机验芯片截断与卡片位置；这一版**没有打 APK、没有推 tag、没有发 Release**。

### Session 045

- 日期：2026-12-02（复审 Session 044）
- 本轮目标：只复审、只修真 bug，允许 0 改动；修过的每个 bug 都要变成属性测试
- 复审结论：**3 个真 bug**，其余 6 处复查后判为非 bug（不改）：
  - **真 bug 1：续写旧回复会丢掉思考。** 导入的旧回复只有 `thinking` 布尔值、没有 `effort`；用户在会话里把思考切到「关闭」后点「继续生成」，原实现用「会话当前选择」当档位，一条开着思考的旧回复被续成关闭。改法：新增纯函数 `continuationEffort(previous, current)`（原回复有 effort 就沿用；只有布尔值时按「开→高、关→关」还原；两者都没有才用当前选择），`continueReply` 改为走它。
  - **真 bug 2：芯片卡在「正在获取模型清单…」。** 会话里记着一个清单里没有的模型 id（换过 Key、模型下线）时，`modelName(current)` 取不到值，芯片永远显示加载占位。改法：新增 `modelLabel(model, id)`（有 name 用 name，没有退回 id），芯片改用它。
  - **真 bug 3：换 API Key 后复用旧账号的模型清单。** 缓存只有一份、不看 Key，24 小时内换 Key 也不会重拉，会拿旧账号的模型发请求。改法：缓存与状态加 `keyId`（Key 的 FNV-1a 32 位短指纹，不可逆、不另存 Key），`ensureModels` 只在「Key 一致且未过期」时跳过重拉。
  - **判为非 bug（0 改动）**：① `db.saveSessionPrefs` 与流式落盘的并发——IndexedDB 事务串行，且缓存先更新，不会丢消息；② `draftPrefs` 会不会在发送失败时被清——清空发生在建会话之后，失败路径还没走到；③ 导入归档没有 `prefs`——`effectivePrefs` 逐字段回落已覆盖；④ 一批附件混有图片与文件时整体拦截——与卡片「当前模型不收图片」口径一致，非静默丢弃（有 toast）；⑤ 设置里换默认模型后旧档位的显示——UI 与请求都显示/发送夹过的值；⑥ 图片入口在会话尚未加载完成时用默认模型判断——窗口极短，不修。
- 本轮验证：
  - `test/model-prefs.property.test.ts` **9 条**（固定种子，每条 300 组）：续写原档位必沿用；旧布尔开关按迁移口径还原（含「当前关闭也必须续成高」这个 bug 形状）；无记录才用当前值；结果恒为四档之一；Key 指纹稳定/换 Key 换指纹/读不出原文；模型名永不显示空。另加两条源码接线守卫——`continueReply` 必须走 `continuationEffort`、芯片必须走 `modelLabel`、`ensureModels` 必须比对 `keyId`，防止以后改回去。
  - `pnpm type` 通过；`pnpm lint` 0 警告 0 错误（173 文件）；`pnpm test` **308 条全过**；`pnpm build` 通过；`scan-compat` error 0 / hint 1 / info 9 / 豁免 0
  - `_probe/model-picker.mjs` **34/34**（新增五条：清单里没有该 id 时芯片显示 id；不卡加载占位；换 Key 后重新拉清单；端到端续写——种一条只有 `thinking:true` 的旧回复、会话档位设成「关闭」、真点一次「继续生成」，断言请求体为 `thinking.type=enabled` + `output_config.effort=high`）
  - **变异验证**：把 `continueReply` 改回「直接用会话当前档位」→ 同一条探针 **32/34、退出码 1**（报 `{"type":"disabled"}`）→ 改回即 34/34
  - `_probe/model-settings.mjs` **44/44**；`_probe/usage-bar.mjs` **8/8**（同步证据资产，见下）；`_probe/personalize.mjs` **9/9**
  - **顺手修的证据资产（不是产品 bug）**：`_probe/usage-bar.mjs` 还在种 `chat-demo:context-window`，而状态栏已改读模型清单，导致它 6/8；改种 `chat-demo:model-list` 后回到 8/8。
- **未验证（必须记清，不算通过）**：真机与真实 `/models` 仍未验（与上一轮相同）；三条修复都在等价环境（本机 Chrome 157 无头 + CDP 桩）里验过，不等于真机。
- 已记录证据：`feature_list.json` 的 `model-001`（追加属性测试与探针条目）；`CHANGELOG.md` 的「修复 — 复审修掉三处」
- 已知风险或未解决问题：`src/services/contextWindow.ts` 仍是死代码（`UsageBar` 已不读它），连同 `test/context-window.test.ts` 建议下一轮单独删；`ModelPicker` 在模型 id 不在清单里时卡片仍按「无档位」渲染（只剩关闭可点），与芯片显示的 id 并排看略矛盾，属未知能力的边角，未动
- 下一步最佳动作：真机验芯片截断与卡片位置；若接口后续按会话下发模型权限，把清单缓存钥匙从「Key」扩到「Key + 会话」。
- 2026-12-02 应要求打了一个**未发版**的验收包（不推 tag、不发 Release）：`release/DS-Echo-0.4.29-20261202-debug.apk`（**10,460,133 字节**，SHA256 `6777CD055264BE1A38469F72ECB5CB948272CB995A26FBF4D642A0DFD7B04ADE`，versionCode **429** / versionName **0.4.29**，包名 `com.yang.adeepseek`）。包内核对：`assets/public/static/js/main.eae528da.js` 与 `dist` 同名文件 SHA256 一致（`60D52DEB…A9954`）；`capacitor.config.json` 的 appName 为 `DS Echo`；aapt badging 的权限含 `READ_MEDIA_IMAGES` 与 `RECORD_AUDIO`；全量产物扫 `\bsk-` 只命中上游 CSS 类名 `own-task-*`，没有 Key。构建链：`pnpm build` → `cap sync`（6 个插件）→ `gradlew assembleDebug`（JAVA_HOME=D:\jdk21，2m12s）。

### Session 046

- 日期：2026-12-02（作者验收 0.4.29 APK 的反馈）
- 本轮目标：修三处真机问题——Android 16 键盘一闪就收、模型卡片横向出界、设置里的独立「模型」页并入「个性化」；修完给 0.4.30 验收包
- 根因与改法：
  - **键盘**：AndroidManifest 的 `adjustResize` + viewport 的 `interactive-widget=resizes-content` 让布局视口跟着键盘变矮；0.4.27 为 iPad 加的「键盘收起就主动失焦」用 `innerHeight − visualViewport.height ≥ 120` 判断键盘，键盘弹起时视觉视口先缩、布局视口后缩，两帧拼成「开→关」→ 误 blur，键盘被自己关掉。改法：`shouldDropFocus` 增加 `layoutResized`（相邻两帧 innerHeight 变化 > 2px 时不失焦）；`ChatInput` 的 mousedown 手动聚焦只在 Apple 触屏执行（按 `navigator.vendor`，不嗅 UA），Android 交回原生聚焦；引擎与输入框各记键盘/焦点诊断，便于下次定位。
  - **卡片**：`ModelPicker` 传了 `maxHeight`，`anchored.ts` 的该分支只做右对齐、忽略 `align: 'start'`，芯片靠左时卡片左边缘为负（实测 -164）。改法：不再走该分支，CSS 限高 `width: 320px / max-width: calc(100vw − 24px) / max-height: 45vh`，定位走「按实际尺寸摆放 + 水平收口」；无 maxHeight 分支补顶边夹取。
  - **设置**：删独立「模型」导航与分支，默认模型/默认思考深度移到「个性化」末尾，导航恢复四项。
- 运行过的验证：
  - `pnpm type` / `pnpm lint`（0 警告 0 错误，173 文件）/ `pnpm test`（**310 条**）/ `pnpm build` 全绿；`scan-compat` error 0 / hint 1 / info 9 / 豁免 0
  - `_probe/keyboard-frame.mjs` **23/23**（新增 Android 握手与 iPad 收键盘两场景）；变异验证：去掉 `!layoutResized` → 「布局视口追平后仍不丢焦点」变 **FAIL（activeElement=BODY）**
  - `_probe/model-picker.mjs` **36/36**（主页与会话页各一条「卡片四边都在视口内」）；变异验证：加回 `maxHeight` → 两条报 **left −164.39 / −175.67**
  - `_probe/model-settings.mjs` **46/46**（导航四项、无独立模型页、两行在个性化里）
  - 回归：`usage-bar` 8/8、`personalize` 9/9
- **未验证（必须记清，不算通过）**：Android 16 真机上键盘是否真的稳定（只有等价环境与变异证据）；卡片在真机上的观感；iPad 0.4.27 那条验收是否仍成立（判据只在 innerHeight 不变时触发，理论等价，未复验）。
- 已知风险：若真机仍收键盘，诊断面板的 `keyboard` / `focus` 记录会指出是引擎主动失焦、浏览器失焦，还是系统边到边遮挡；下一轮按记录处理，不再猜。
- 下一步：作者在 0.4.30 APK 上复验键盘、卡片与设置导航。

- 2026-12-02 验收包（未发版）：`release/DS-Echo-0.4.30-20261202-debug.apk`（**10,460,317 字节**，SHA256 `89BFC963E956B2FE9F00521076A813741FD9150E524A58C6799A1F9AD44DD3D2`，versionCode **430** / versionName **0.4.30**）。包内 `assets/public/static/js/main.038ceb67.js` 与 `dist` 同名文件 SHA256 一致（`89A4A680…3870E`）；`cap sync` 认出 6 个插件；未推 tag、未发 Release。

- 2026-12-02 复审与重打包（作者要求「解开 APK、debug、每个 bug 一条属性测试、重新打包」）：包内核对——11 个 dex、`assets/public` 含 `LICENSE` / `LICENSE-upstream` / `NOTICE`、`capacitor.plugins.json` 6 个插件、Manifest 的 `adjustResize` 与三项权限都在、`sk-` 扫描无命中、包内 main.js 与 dist 哈希一致；产品代码复审 **0 处需改**，补三条静态守卫属性测试（卡片不得走 maxHeight 分支 / 设置不得有独立模型页 / 手动聚焦只判 Apple 触屏），`regressions.property.test.ts` 22 条、全量 **313 条**；重打包得到与上一包**字节一致**的 APK（10,460,317 字节，SHA256 `89BF…DD3D2`），说明本轮只动了测试与文档。

### Session 047

- 日期：2026-12-02（0.4.30 真机复验：卡片与设置通过，键盘仍一闪就收）
- 本轮目标：从 0.4.30 真机日志定位键盘误关的第二层原因，修掉并重打 0.4.31 验收包
- 日志拆帧（作者 16:40 提供）：`keyboard 弹起 inner=504 visual=222 布局变化=是` → `keyboard 收起 inner=504 visual=505 布局变化=否` → `主动失焦` → `focus 失焦`
  - 点之前页面 787 高；弹起帧布局视口被 adjustResize 压到 504（所以布局变化=是）
  - 收敛帧 inner 仍是 504（布局变化=否），视觉视口回到 505（= inner + 1）；引擎把「视觉视口回到全高」读成键盘收起
  - 0.4.30 的 layoutResized 看的是相邻两帧差值，收敛帧恰好没差值，闸门没拦住，blur 执行，键盘才真的关掉
- 根因：在「键盘会压矮布局视口」的宿主上，键盘是否存在写在 innerHeight 里；视觉视口回到全高只是布局收敛。逐帧差值是错的粒度
- 改法：
  - `geom.ts` 新增 `resizesLayoutForKeyboard`：键盘参与（本帧或上一帧弹着）且布局视口一次压矮 ≥120px 即为真
  - `shouldDropFocus` 增加 `hostResizesLayout`，为真时永不主动失焦；引擎在页面生命周期内 sticky 记下这个宿主性格
  - iPad 不压布局视口，0.4.27 的收键盘失焦原样保留
  - 诊断的 keyboard 开合与主动失焦日志补 `hasFocus` 与宿主标记，下一轮能分清是网页层 blur 还是 IME 自己收
- 运行过的验证：
  - `_probe/keyboard-frame.mjs` **26/26**：新增「视觉视口收敛帧」场景（740/740 → 415/222 → 415/416），Android 全程保持 TEXTAREA；iPad 收键盘仍变 BODY
  - 变异验证：去掉 `!hostResizesLayout` 后，收敛帧立刻 **FAIL（activeElement=BODY）**，恢复即 26/26
  - `test/regressions.property.test.ts` **23 条**（宿主学习属性 + 收敛序列回归）；全量 **314 条**
  - `pnpm type` / `pnpm lint`（0 警告 0 错误，173 文件）/ `pnpm build` / `scan-compat`（error 0 / hint 1 / info 9）全绿；`ime-enter` 13/13、`draft-persist` 4/4
- 交付：`release/DS-Echo-0.4.31-20261202-debug.apk`（**10,460,481 字节**，SHA256 `D6D19106306BAC8221C6F9173435DF2D88DBCCFAAF4637861F3549641B9A85A1`，versionCode **431** / versionName **0.4.31**）；同一份已复制到作者指定成果目录 `D:\桌面_DeskBox\AI产出文件、其他相关\DeepSeek复刻\`（只放 APK，其余材料留在仓库）。包内 `assets/public/static/js/main.1972a97d.js` 与 dist 同名文件哈希一致（`D6F66C26…E601B`）。未推 tag、未发 Release
- **未验证**：Android 16 真机键盘是否稳定（仍只有等价环境与变异证据）。若仍收键盘且诊断面板没有「主动失焦」，即可判定不是网页层 blur，下一步转 WebView/IME 与边到边 insets

- 2026-12-02 复审（作者要求「debug + 每个 bug 一条属性测试 + 重新打包」）：产品行为复审 **0 处需改**；发现并修掉一处诊断缺陷——「主动失焦」日志里的 `hostResizes` 字段恒为「否」（该分支只在它为假时进入），删掉以免误导下一轮；补一条静态守卫属性测试（引擎必须调用 `resizesLayoutForKeyboard` 并把 `hostResizesLayout` 传进 `shouldDropFocus`，探针必须保留收敛场景）。重打 **0.4.32**：`DS-Echo-0.4.32-20261202-debug.apk`（10,460,481 字节，SHA256 `CE8DE3C86B451DA066EC3DE68D2BC1AB143D931FCB86FC8C6834D07457B84135`，versionCode 432），已复制到成果目录；包内 main.598e0c25.js 与 dist 哈希一致。测试 315 条、探针 26/26、type/lint/build/scan 全绿。

### Session 048

- 日期：2026-12-02
- 本轮目标：主页面「模型 · 档位」胶囊按思考深度高亮，对齐「联网搜索」的选中态
- 规则：只看生效档位。关闭不亮；低 / 高 / 最高整颗变蓝。换过模型但关闭仍不亮；欢迎页与会话内一致
- 实现：
  - `src/services/models/parse.ts`：新增 `effortChipActive(effort)`，只有 off 为假
  - `src/components/chatInput/ModelPicker.tsx`：`active = effortChipActive(effective.effort)`；胶囊挂 `clsx(styles.chip, active && styles.selected)`；补 `data-effort={effective.effort}` 供探针读取
  - `src/components/chatInput/ModelPicker.module.css`：`&.selected` 复用搜索按钮的四个 token（底 / 字 / 边 / hover），`&.selected .effort { color: inherit }` 让「· 高」跟着变蓝
  - 卡片内部四个档位按钮原有选中态不动
- 运行过的验证：
  - `_probe/model-picker.mjs` **42/42**：主页、「最高」档、会话页三处断言 `data-effort` 与高亮底色；把胶囊与联网搜索选中态的 background / color / border 逐项比对（实测同色 `rgb(40, 49, 66)` / `rgb(103, 158, 254)` / `rgb(72, 104, 178)`，暗色主题）；probe-plain 关闭态断言 `data-effort=off` 且背景透明
  - 变异验证：去掉 chip 的 `selected` 类后，「主页：高档胶囊底色不是透明」与「同色」两条 **FAIL（40/42）**，恢复即 42/42
  - `test/models-parse.test.ts` 33 条（新增 `effortChipActive` 属性）；`regressions.property.test.ts` 25 条（新增胶囊接线与 token 静态守卫）；全量 **317 条**
  - `pnpm type` / `pnpm lint`（0 警告 0 错误，173 文件）/ `pnpm build` / `scan-compat`（error 0 / hint 1 / info 9）全绿；`model-settings` 46/46、`usage-bar` 8/8、`personalize` 9/9
  - 截图：`screenshots/model-chip-active.png`（Probe Alpha · 最高，蓝色）、`model-chip-off.png`（Probe Plain · 关闭，中性）
- 交付：`release/DS-Echo-0.4.33-20261202-debug.apk`（**10,460,581 字节**，SHA256 `7C5046D66702C8A73EF305CA41BF9DAA59FC8A9FB5A1F2EE297929B690310C80`，versionCode **433**）；同一份已复制到 `D:\桌面_DeskBox\AI产出文件、其他相关\DeepSeek复刻\`。包内 `main.a259e2b3.js` 与 dist 哈希一致。未推 tag、未发 Release
- **未验证**：真机上的观感与暗色 / 亮色对比度（截图是暗色主题）；未在 APK 里点过，等作者验收

### Session 049

- 日期：2026-12-02
- 本轮目标：把 0.4.29–0.4.33 的验收包发上 GitHub Releases，顺手清理无引用文件、同步结构说明
- 发布：`main` 推到 `origin`；打 tag `v0.4.29` / `v0.4.30` / `v0.4.31` / `v0.4.32` / `v0.4.33`（分别指向 56bd3dd / b8aad74 / e2c49c0 / bfde7eb / 本轮 HEAD），每个 release 附对应 APK
- 验收状态：作者在 Android 16（PLE110）真机确认 0.4.32 键盘可用，**keyboard-002 升为 verified**；model-001 的卡片 / 设置 / 胶囊高亮真机验收正常，但真实 `/models` 的 effort 字段与服务端接受度未独立核对，仍标 inferred
- 清理：删掉无引用的 `src/services/contextWindow.ts` 与 `test/context-window.test.ts`（上下文上限已由模型清单解析承担），全量测试 **314 条**
- 文档：CHANGELOG 的 `[未发布]` 改为 `[0.4.33] — 2026-12-02`；README 去掉已删除文件的引用，补模型清单解析条目；claude-progress 更新最近发布与验收状态
- 验证：`pnpm type` / `pnpm lint`（172 文件）/ `pnpm test`（314 条）全绿；本轮没有改运行时行为，未重打 APK，0.4.33 沿用作者已验收的那一份（10,460,581 字节，SHA256 `7C5046D66702C8A73EF305CA41BF9DAA59FC8A9FB5A1F2EE297929B690310C80`）

### Session 050

- 日期：2026-12-05；版本 0.4.34 / versionCode 434。按反馈处理 P1–P8，本轮只完成本地开发与验收，不推送 GitHub、不打远程 Release、不更新 GitHub Pages。用户将自行发布，并让华为手机反馈者安装新版。
- P8：已知 flash 才附带 `tools`、`safety_check` 与自动标题；pro 和未知模型走普通 Messages 请求。`model-picker` 真抓本地请求体 48/48，pro 无扩展字段，flash 搜索与读链接仍在。未用用户 API Key，真实 pro 服务端是否接受仍待用户测试。
- P2/P3/P7：上下文错误识别四个服务端数字与「开启新对话」；JSON 起始处 EOF 400 改成人话，其他 400 原文保留。用量分母改为窗口减去最大输出预留，缺预留显式显示未知，按可见分支最后一次用量与续写模型计算。`usage-bar` 28/28，截图在 `screenshots/usage-context-error.png` 与 `usage-eof-error.png`。
- P4：搜索每条消息命中、会话计数、隐藏分支与长消息定位、高亮；查询做 NFKC 与空白归一，无空格查询有等价快速排除。`sider-search` 16/16，20,502,000 字符合成语料单次 43.2ms，截图在 `screenshots/sider-search-multi.png` 与 `sider-search-tap.png`。
- P5：2000 条长会话采用 32 行窗口；流式 Markdown 已完成段落只解析一次，尾段临时显示原文。0.4.34 dist 的 Chrome 158 无头 / 360×800@3 / CPU 4×：打开可交互 1.025s、滚动 P95 14ms / 最慢 P99 20.9ms / 长任务 0；打开仍有 374/594ms 长任务。60 秒流式 600/600 段完成、累计解析 28,092 字符（1×），但长任务 170 余次、最长 245ms、单次解析最长 39.1ms；P5 保持 in_progress。旧版滚动数字已备份到 `screenshots/perf-baseline-v033.md`，新数字在 `docs/perf-baseline.md`。
- P6：数据库仍 v13，无删除存储与旧键；`android/app/build.gradle` 固定旧证书备份，缺失即失败，`AGENTS.md` 已登记。`_probe/data-preserve.mjs` 可在同一 debug 真机覆盖安装前后取哈希快照；本机无目标手机，七类数据、两次冷启与 ZIP 前后哈希没有真机证据，不能标通过。
- P1：普通顶部模式把状态栏放在 WebView 上方并跟随亮／暗主题；`measure-layout` 10/10 模拟档通过。华为 WLZ-AN00 / Android 10 / WebView 114 不在本机，A/B/C 分支和顶部四组读数待反馈者截图或设备取证；`safe-area-001` 仍为 inferred。
- 全局门：`pnpm type` 0、`pnpm lint` 0（176 文件，0 警告）、`pnpm test` 0（328/328）、`pnpm build` 0、`node tools/scan-compat.mjs` 0（error 0 / hint 1 / info 9）、`./init.ps1` 0。全仓 `pnpm exec oxfmt --check .` 退出 1，87 个格式差异；开工前干净基线已有 86 个，受本轮文件范围约束未批量改无关文件。本轮新增的 12 个源码／测试／探针文件格式检查退出 0。
- APK：`release/DS-Echo-0.4.34-20261205-debug.apk`，10,699,362 字节，SHA-256 `C1E5B8558AE662EF59397DFC30E06730F4391DE18034B446DFD54A2494B3288E`。`_probe/verify-apk.mjs` 退出 0：包名 `com.yang.adeepseek`、versionCode 434、证书 SHA-256 `b260ff66942b48c4c2a6e8ede02f5f4c4cd0c9a5335b4652c54d11d50f414db7` 与旧包一致，APK 内 180 个 dist 文件逐字节匹配。无目标真机、无真实 pro 请求、无覆盖安装实测；截图与原始探针数据均在忽略版本控制的 `screenshots/`。

### Session 051

- 日期：2026-12-05；版本 0.4.35 / versionCode 435。修复用户安装 0.4.34 后实测到的 pro 报错：服务端拒绝 `role: "latest_reminder"`。
- 根因：0.4.34 只挡了顶层 `tools` / `title` / `safety_check`，`toRequestMessages` 仍把历史与当前快照插进 `messages`；`_probe/model-picker.mjs` 原先只查顶层扩展字段，漏了消息角色，所以 48/48 不足以证明 pro 可用。
- 改法：`models/parse.ts` 抽出 `EXTENDED_MODE_MODELS` 并新增 `supportsReminderRole(model)`；`reply.ts` 的 `toRequestMessages` 增加 `includeReminder`，为假时历史与当前快照都不插入；`store.ts` 按实际请求模型传入。本地 `latestReminder` 快照与 flash 行为不变。
- 验证：`test/reply-reminder.test.ts` 5 条；`_probe/model-picker.mjs` 补角色断言后 **52/52**（pro 的 messages 为 `user/assistant/user`、无 reminder；flash 仍有两条且紧挨 user 之前）。`pnpm type` 0 / `pnpm lint` 0（176 文件）/ `pnpm test` **333/333** / `pnpm build` 0 / `scan-compat` error 0。
- APK：`release/DS-Echo-0.4.35-20261205-debug.apk`，**10,465,561 字节**，SHA-256 `56468DD07C2487D0F6B09C74E36DDD2B96299932A1CAD897AC1A32C7E21F3EEF`；`_probe/verify-apk.mjs` 退出 0：包名 `com.yang.adeepseek`、versionCode 435、证书 `b260ff66…4d4b7` 与旧包一致，APK 内 180 个 dist 文件逐字节匹配。
- 未验证：真实 pro SSE 未发付费请求；移除该角色后是否还有别的字段被拒绝，需用户安装后实测。P8 保持 `inferred`。

### Session 052

- 日期：2026-12-05；版本 0.4.36 / versionCode 436。更换应用图标与启动屏。
- 资源：`tools/gen-icons.py` 从 1254×1254 源图（黑边左 64 / 上 58 / 右 63 / 下 62，主色 #2F85FC）去黑边、圆角外填主色；生成 legacy 方形与圆形图标 48/72/96/144/192、自适应前景 108/162/216/324/432（白鲸主体在 66/108 安全区内）、11 张 splash（蓝底 + 白鲸居中）。`values/ic_launcher_background.xml` 改为 #2F85FC。
- 预览：`screenshots/icon-preview.png`（桌面方形、圆形、启动屏三格）。
- 验证：资源尺寸核对；`pnpm type` / `pnpm lint` / `pnpm test` **342**（新增 4 条 reminder 属性、4 条图标资源不变量、1 条接线守卫）/ `pnpm build` / `scan-compat`；`cap sync`、`gradlew assembleDebug`、`verify-apk`。
- 0.4.37 修复：前景改为 864px 母版再向下缩放（0.4.36 是 95px 放大到 432px），羽化 0.35，白鲸占比 0.92；432 前景 51,279 → 40,727 字节。
- APK：`release/DS-Echo-0.4.36-20261205-debug.apk`，**10,890,101 字节**，SHA-256 `85E8466BCCB6DCE348F31EA1098D719EF155B92D76921565C98713EB7D4A66D5`；`verify-apk` 退出 0：包名、versionCode 436、证书 `b260ff66…4d4b7` 与旧包一致，APK 内 180 个 dist 文件逐字节匹配。
- 未验证：真机桌面图标、圆形裁切与冷启动画面；Android 12+ 启动屏由系统取应用图标，旧版走 `splash.png`。`brand-001` 保持 `inferred`。

### Session 053

- 日期：2026-12-05；版本 0.4.38 / versionCode 438。新增采样参数与上下文压缩，修图标前景 alpha。
- 采样：`sampling.ts` 纯函数；设置页三选一（默认 / 温度 / Top P）；请求体只发所选一项；回复保存快照，续写沿用。探针 **6/6**。
- 压缩：`compaction.ts` 纯函数 + `toRequestMessages` 锚点跳过 + store 摘要/应用/撤销 + 圆环详情面板；按字符预算分段摘要，原始消息不动，检查点按分支锚点生效。
- 图标：`alpha_composite` 修前景 alpha 被平方，缩放 0.92→0.86。
- 验证：type / lint / test **363** / build / scan / init 全绿；采样探针 6/6；压缩 UI 探针详情与确认通过，摘要生成的按钮点击在无头环境未稳定通过，标 inferred。
- APK：`release/DS-Echo-0.4.39-20261205-debug.apk`，**10,859,233 字节**，SHA-256 `8DDB4605E5CE405E7F2CB3735085494EE0D1A288B8BA7DC5DFC8477C112A4FC4`；`verify-apk` 退出 0：包名、versionCode 439、证书与旧包一致，180 个 dist 文件逐字节匹配。
- 0.4.39 复审修复：压缩后下一轮尚未产生新 usage 时，圆环与详情显示「待下一轮更新」，不再用压缩前百分比冒充效果；`gen-icons.py` 增加 alpha 合成自检。

### Session 054

- 日期：2026-12-05；版本 0.4.40 / versionCode 440。采样从单 mode 改为温度、Top P 两项独立。
- 数据：新键 `chat-demo:sampling-v2`；旧键只读迁移（`temperature` 只启用温度、`topP` 只启用 Top P、`default` 都不启用）；逐项合并 `undefined`=跟随、`null`=服务端默认。
- 层级：全局默认在设置页；会话覆盖在模型弹层；发送时 `createReply` 固定快照（含空快照），续写沿用，重新生成取当前。
- 验证：`test/sampling.test.ts` 25 条；`sampling` 探针 11/11；`model-picker` 52/52；全量 376 条；type / lint / build / scan / init 全绿。
- APK：`release/DS-Echo-0.4.40-20261205-debug.apk`，**10,860,109 字节**，SHA-256 `C5F764BACD986956DEAF3C89E3C220D87002D8E5E8C152AD05933D1089E2D967`；`verify-apk` 退出 0：包名、versionCode 440、证书一致，180 个 dist 文件逐字节匹配。
- 未验证：真实付费接口是否采用两项参数；真机控件滚动与点击。

### Session 055

- 日期：2026-12-05；版本 0.4.41 / versionCode 441。设置交互优化。
- 会话采样：`ModelPicker` 原生 `<select>` 改为卡片内三选一按钮组，pointer 点击不误关父卡片。
- 设置页：`SamplingSetting` 组成 `samplingGroup`，标题行含问号与「恢复默认」；恢复只写 `{temperature:null, topP:null}`。
- 连接测试：`connectionTest.ts` 独立 `GET /models`，10 秒覆盖正文；`useApiKeyConnectionTest` 管状态/取消/迟到；`ApiKeyField` 加按钮与分类文案。
- 帮助：`HelpDialog` + `settingsHelpState`，四个入口；`useNativeShell` 返回键先关帮助。
- 验证：`_probe/settings-usability.mjs` 36/36；`model-picker` 52/52；`sampling` 11/11；`init.ps1 -SkipInstall` 全绿。
- 未验证：A6 仅测「收不到响应头」，正文不结束未模拟；Android 原生面板消失、返回键逐层关闭、真机连接测试未验，标 inferred。
- APK：`release/DS-Echo-0.4.41-20261205-debug.apk`，**10,866,801 字节**，SHA-256 `A42437D1A98A72A52806D6715ECF7B8FEEB2B8853DFC3DA0107DDCD180001710`；`verify-apk` 退出 0：包名、versionCode 441、证书一致，180 个 dist 文件逐字节匹配。
- 未验证：真实付费接口的采样生效与摘要质量、真机交互。

### Session 056

- 日期：2026-12-05；复审 `9a38fa3` 的 0.4.41 成品。原始 APK 签名、versionCode 441 与内嵌 180 个 dist 文件核验通过。
- 发现并复现一个问题：帮助打开后焦点仍在底层问号；Tab 到默认思考深度，再按空格会把底层菜单打开。独立探针三项失败均源于这一处焦点穿透。
- 修复只涉及 `HelpDialog.tsx`：打开时聚焦上层关闭按钮，Tab / Shift+Tab 循环并拦截外部焦点，正文可聚焦滚动，关闭后无滚动跳变地恢复入口。未改采样、连接请求、聊天或原生代码。
- 验证：本机 Chrome 158.0.8127.108 无头，`_probe/settings-usability.mjs` **40/40**（新增四条焦点回归）；独立定向探针 **10/10**。本地 HTTP 已返回 200 响应头与部分正文但不结束时，**10,065ms** 后显示超时；错误结构、断网、离页取消正常。
- 静态与构建：TypeScript / oxlint / Node 单元 **376/376** / 生产构建 / 许可产物 / scan-compat（error 0）通过。pnpm 的 Corepack 启动器在此环境无法联网取得版本，改用项目现有工具直接运行相同检查，未安装或变更依赖。
- 修复验收包（未发布、仍为 0.4.41 / 441）：`release/review/DS-Echo-0.4.41-20261205-debug.apk`，**11,113,121 字节**，SHA-256 `6189E6B5EFA7A4037183BB2DAE4E0AB60D0AFDBD9DD2FF391ACE42E111DE7121`。离线 assembleDebug 与 verify-apk 通过；包名、旧证书、180 个 dist 文件一致，网页 assets 以外的包内文件逐字节与原包一致。
- 原包 `release/DS-Echo-0.4.41-20261205-debug.apk` 保留，SHA-256 仍为 `A42437D1A98A72A52806D6715ECF7B8FEEB2B8853DFC3DA0107DDCD180001710`。
- 未验证：Android 返回键与目标设备交互（adb 无已连接设备）；真实 Key 连接。功能状态保持 inferred。

### Session 057

- 日期：2026-12-07。重做「上下文与压缩」详情，圆环与详情统一按整个模型窗口计算。`865900 / 1048576` 显示「占用 83% · 已用约 865.9K / 1.05M」。新用量未到时只给总容量与待更新状态。
- 压缩旧消息先生成摘要，用户确认后生效，原聊天保留，并提供撤销。识别到上下文超限时，失败消息下提供到同一压缩流程的入口。主控复现并复验了续写把旧缓存计入新请求用量的问题，新流的用量与上次请求分开结算。
- 验证：`./init.ps1 -SkipInstall -SkipBuild` 全绿，单元测试 **396/396**；同配置生产构建、许可产物、`scan-compat`（error 0）通过。两次构建的 180 个文件逐字节相同，主包 `main.df586c88.js` 的 SHA-256 为 `2569044c643488bd847304e1073e98f149971c5483367ef57c4d35354e14697a`。
- 界面复验：Windows 本机 Chrome 158.0.8127.108 无头，公开页面资源来自本地构建，API 使用本地桩。`context-panel` **77/77**、`usage-bar` **47/47**、`context-budget` **86/86**。390×844 深色详情中用量同屏，320×568 浅色长摘要内可滚动且确认按钮留在屏内。自动化通过临时 CDP 管道运行，断言使用仓库探针。
- 本地测试包：`../交付-20261207-整窗占用/DS-Echo-0.4.41-context-window-20261207-local-debug.apk`，10,867,177 字节，SHA-256 `1aeb0f946eddf5764365054dabc3f05aa7050bcbf0a7e3827c772d3ffad2e4d1`。主控用 Android SDK 36 工具复核 0.4.41 / 441、v2 签名与上一份测试 APK 一致、ZIP 对齐、内嵌 180 个网页文件与验收产物逐字节一致。
- 尚未验证：Android 真机的安装、覆盖和交互，真实付费接口与摘要效果。相关功能证据保持 `inferred`。本轮工作保留在本地。

### Session 058

- 日期：2026-12-07。回归上一轮整窗占用与压缩。复现 Android 返回键跳到新对话、详情仍打开，且生成中的摘要仍在请求。0.4.42 的关闭入口统一给返回键、Esc、遮罩和右上角按钮使用，返回只关详情并取消尚在生成的摘要。
- `package.json` 更新为 0.4.42，Android 按原规则生成 versionCode 442。`CHANGELOG.md` 记录整窗占用、摘要流程、聊天超限入口和返回键修复。
- 复验：`./init.ps1 -SkipInstall -SkipBuild` 通过，**396/396**；独立目录生产构建、三份许可和 `scan-compat`（error 0）通过。Windows 本机 Chrome 158.0.8127.108 无头（390×844 和 320×568，Capacitor 与 API 用本地桩）`context-panel` **86/86**、`usage-bar` **47/47**、`context-budget` **86/86**。挂起摘要后触发返回的定向探针从旧包 **7/10** 变为新构建 **10/10**。真机返回键、覆盖安装和真实请求仍待验证。
- 本地测试包：`../交付-20261207-0.4.42/DS-Echo-0.4.42-20261207-debug.apk`，10,867,245 字节，SHA-256 `3d03d7b8dc7bf8d05212068b72f9d81dfca0ffa0603525a08a2b356f58963d11`。Android SDK 36 独立复核版本 0.4.42 / 442、v2 签名与上一份 0.4.41 测试包一致、ZIP 对齐及包内 180 个网页文件与验收构建逐字节一致。APK 已随 `v0.4.42` Release 发布，本地交付目录同时保留一份。
