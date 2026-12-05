# DeepSeek APP Replica

> **应用显示名：DS Echo**（2026-11-19 起）。仓库名沿用旧称，`appId` 不变——改 `appId` 等于换一个应用，覆盖安装会变成两个并存。

把 DeepSeek 官方 App 的对话体验搬到安卓上，用**自己的 API Key** 跑，不受官方免费额度的各种限制。

界面不是仿的，是**官方自己开源的**前端 —— 来自 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo)（MIT 许可，2026-11-12 随「全家桶应用 API」一起发布）。外面套一层 [Capacitor 8](https://capacitorjs.com/) 安卓壳。

---

## 它是什么，不是什么

**是**：一个能装在安卓手机上的独立 App。填自己的 API Key 后，深度思考、联网搜索、文件上传、语音输入、多会话这些都有。

**不是**：不是官方 App 的破解版，不提供免费额度。模型调用走你自己的 DeepSeek API 账户，按 token 计费。

### 与官方 App 的差异

| | 官方 App | 本项目 |
|---|---|---|
| 计费 | 官方出算力，免费 | 扣你自己的 API 余额 |
| 单次输入长度 | 约 4 万字 | 受模型上下文限制（未核实具体上限，按模型文档为准） |
| 会话保存 | 官方服务器，7 天不活跃会清 | 手机本地，不会被清 |
| 每日额度 | 有 | 无，只有余额 |
| 跨设备同步 | 有 | 无 |
| 账号体系 | 有 | 无 |

**换句话说**：用「每月几十块的账单」换「把限制去掉 + 数据留在自己手机里」。

---

## 功能

- 流式回复；**深度思考**：思考过程中收进一个约四行高的小窗口跟着往下滚，回答结束后按设置收起或展开，手动点开/收起过的会被记住（设置 →「思考结束后」）
- 联网搜索 + 来源引用、链接自动阅读
- 图片 / PDF / Office 附件上传与解析（图片支持 JPG / PNG / WebP / GIF，选择时即校验真实格式）
- 语音输入、回复朗读
- Markdown、代码高亮、KaTeX 公式、Mermaid 图表
- 多会话管理（自动标题、重命名、删除、消息分支切换）
- 深浅色主题、中英文切换
- 导入 DeepSeek 官方 App 导出的历史对话（ZIP）
- 导出全部对话为 ZIP（安卓端走「写文件 + 系统分享」；0.4.19 起大历史分块写盘，设置页显示「已写 X / 共 Y MB」）
- **网络超时与自动重试**：连接 5 秒 / 首字节 30 秒 / 流式空闲 60 秒，超时给中文提示，不再无限转圈
- **启动兜底与兼容性自检**：打不开时显示一页说明（内核版本、怎么更新 WebView、可复制的诊断信息），并可进入 `check.html` 逐项检测设备能力
- **历史对话搜索、自定义头像**：网页版与 APK 都有（搜索 0.4.3 起、头像 0.4.4 起进了 APK）
- **回到底部浮标**：长会话里往上翻过一屏的 1/4，输入框上方出现圆形箭头；点一下回到最新一条并恢复自动跟随
- **使用前须知**：首次启动弹一次（不是官方 App、费用自理、数据只在本机、模型可能出错），设置里可随时重看
- **长会话渲染优化**：会话超过 200 条时，屏幕外的消息跳过渲染与布局；消息图片改为滚动到附近才加载
- **版本号与检查更新（仅 APK）**：设置最底部显示当前版本，点「检查更新」先弹一段说明，再用系统浏览器打开 Releases 页自行下载。网页版没有这一行——刷新就是最新，不需要检查
- **标题栏状态栏（0.4.13 起）**：会话页与欢迎页的标题栏下面有一行——左边是 DeepSeek 账户余额（余额不足以调用 API 时变红），右边是上下文占用圆环与百分比；点圆环看「已用 / 上限」。没填 Key、请求失败或网络不通时显示 `--`，不会一直转圈
- **裸 LaTeX 自动识别（0.4.13 起）**：整段消息恰好是一个裸 LaTeX 片段（不带 `$`）时按公式渲染；普通句子里夹带的 LaTeX 保持原文，代码块里的不动
- **公式失败降级（0.4.13 起）**：公式里有 KaTeX 不认识的命令时，认识的部分照常渲染、只把不认识的标红；文本命令里的 `·` 会自动转成 `⋅`（KaTeX 不认前者）
- **代码高亮 40+ 种语言**：0.4.13 补了 Julia、Zig、Elixir、OCaml、Fortran、Verilog/VHDL、Solidity、Terraform、Nix、Lisp、Scheme、Clojure、Erlang、VB.NET、Groovy、Pascal、Less、GLSL、Regex
- **会话分组（0.4.16 起，当时叫「文件夹」；0.4.17 起改名「分组」）**：侧栏可新建分组，会话的「⋯」里能把它归到某个分组；分组可折叠、可重命名、可删除（删除时可选是否连会话一起删）。搜索仍然跨分组
- **分组会记住折叠状态（0.4.17 起）**：关掉哪个、开着哪个，下次打开还是那样；「新建分组」右边有一键收起/展开全部
- **在分组里直接新建会话（0.4.17 起）**：分组标题右边的「+」，点了就在这个分组里开新对话，发第一条消息自动归入；不改变该分组的展开状态，只弹一句轻提示
- **顶部不再压状态栏（0.4.17 起）**：侧栏抽屉与搜索结果面板会让出手机状态栏，标题不再和系统图标叠在一起，关闭按钮点得到
- **两处吸顶（0.4.17 起）**：分组标题滚进分组时吸在顶部、被下一个分组顶走；思考折叠条吸在标题栏与余额栏之下，思考内容滚完就松手
- **余额自动刷新（0.4.17 起）**：答完一条立刻刷、切回前台刷、其余每 5 分钟兜底；不再只在点按时才更新
- **字体大小四档（0.4.18 起）**：设置 →「个性化」里可选 小 / 标准 / 大 / 特大，只作用于聊天正文与输入框，标题、表格、代码按同一比例跟随
- **头像可裁剪（0.4.18 起）**：选完照片能拖动位置、滑块缩放，确认后再保存，不再只能整张塞进方块
- **对话背景图（0.4.18 起）**：可给聊天区换背景图，遮罩浓淡可调；深色主题压黑、浅色主题压白，保证正文始终读得清
- **壁纸模式的表面层级（0.4.19 起）**：设了背景图后，顶栏、余额条、AI 回复、用户气泡、思考折叠条、底部输入区都换成半透明表面，正文不再直接压在图上；设置 →「气泡透明度」一个滑杆调消息气泡（20–90%，默认 70%）。没设背景图时界面与之前完全一致
- **超长回复先折叠（0.4.19 起）**：单条回复超过 3 万字符时，先显示约 8000 字预览与「展开全文（共 N 字）」；点开时先出「展开中…」再渲染正文，展开后「收起全文」吸顶在气泡顶部。本次会话里刚生成的长回复不折叠，免得读着读着内容被抽走
- **侧栏更紧凑（0.4.19 起）**：会话行 44→40、小节留白 20→10、分组间距 12→6，手机上一屏能多看两条；分组标题的点击区域与主操作按钮未动
- **设置页分组（0.4.18 起）**：拆成「通用设置 / 个性化 / 数据管理」三栏，字体、思考、朗读、头像、背景都收进「个性化」
- **输出格式约定（0.4.15 起）**：请求里带一段系统提示，让模型优先用 KaTeX 公式与 Markdown 强调，不要用 HTML 标签模拟颜色或字号——客户端不渲染 HTML，会原样显示成源码
- **采样参数（0.4.38 起，0.4.40 改为两项独立）**：温度与 Top P 各自可选「服务端默认 / 自定义」，两项可以同时设置。只有 Pro 普通对话、关闭思考且非扩展模式时才会发送；Flash 与开启思考时界面会标明不生效。默认值在设置 →「个性化」，每个会话还能在模型弹层里逐项跟随或覆盖；发送时固定快照，续写沿用旧快照
- **上下文压缩（0.4.38 起）**：点标题栏的上下文圆环打开详情，可把较早的完整轮次摘要成一个检查点，保留最近两轮；原始聊天不删，可随时撤销。检查点只对包含锚点的分支生效，超长历史按字符预算分段摘要
- **连接测试（0.4.41 起）**：设置 →「供应商」里可单独测试 API Key，每次点击都真实请求 `/models`。10 秒覆盖到响应正文读取，区分鉴权失败、拒绝访问、限流、服务异常、网络异常、响应异常与超时；不保存 Key、不更新模型缓存、不产生聊天
- **参数帮助（0.4.41 起）**：默认思考深度、采样参数、温度、Top P 旁各有一个问号，打开应用内科普弹窗。帮助叠在设置之上，Esc 与 Android 返回键先关帮助，键盘焦点不会穿透到底层设置

## 两种用法

| | 安卓 APK | 网页版 |
|---|---|---|
| 怎么用 | 装到手机 | 浏览器直接打开 |
| 数据存在哪 | App 私有目录 | 浏览器 localStorage / IndexedDB |
| 怎么拿到新版 | 设置里「检查更新」→ 下载安装包覆盖安装 | **刷新一下**，服务器上永远是最新 |
| 检查更新入口 | ✅ 有 | ❌ 没有（也不需要） |
| 语音输入、文件导出 | ✅ 原生能力 | 受浏览器限制 |

两者是**同一份源码、同一个版本号**构建出来的，差别只在运行环境：网页版由 CI 在每次推送后自动部署，APK 装在手机里不会自己变新。所以像「检查更新」这种功能只对 APK 成立。

网页版地址：<https://khalilyamber.github.io/DeepSeek-APP-Replica/>

网页版由 CI 在每次推送 `main` 之后自动发布（验过的同一份 `dist`），见 `.github/workflows/ci.yml` 的 `deploy` 作业。

## 截图

| 主界面 | 设置（深色） | 主题与语言 |
|---|---|---|
| ![主界面](screenshots/02-main.png) | ![设置](screenshots/01-settings-dark.png) | ![主题](screenshots/04-theme-language.png) |

---

## 安装

`release/` 目录下有已构建好的 debug APK：

```
release/DS-Echo-<版本>-<日期>-debug.apk     例：DS-Echo-0.4.10-20261119-debug.apk
```

也可以直接从 [Releases](https://github.com/KhalilYamber/DeepSeek-APP-Replica/releases) 下载对应版本。

传到手机安装即可。**要求 Android 7.0 及以上**（安装包 `minSdkVersion` 24）。**系统 WebView 需要 Chrome 84 以上**：构建目标（语法）仍是 70，所以 70–83 的设备多数还能打开，但界面会错位（间距塌掉）；低于 84 并且确实没渲染出来时，会看到一页中文说明而不是白屏（见下）。

**第一次打开会先看到一页「使用前须知」**（不是官方 App、费用自理、数据只在本机），点「我知道了」之后再填 API Key（在 <https://platform.deepseek.com/api_keys> 创建）。

---

## 从源码构建

### 环境要求

- Node.js 22.12+
- pnpm
- JDK 21
- Android SDK（compileSdk 36、build-tools 36.0.0）

设好环境变量：

```powershell
$env:JAVA_HOME  = "<你的 JDK 21 路径>"
$env:ANDROID_HOME = "<你的 Android SDK 路径>"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
```

`android/local.properties` 写上 `sdk.dir=<SDK 路径>`（该文件已被 gitignore）。

### 构建

```powershell
pnpm install
pnpm build                    # 构建网页产物到 dist/
pnpm exec cap sync android    # 同步到安卓工程
cd android
.\gradlew.bat assembleDebug   # 产物：app/build/outputs/apk/debug/app-debug.apk
```

---

## 相对官方 chat-demo 的改动

上游是纯网页 demo。本项目做了两类改动：**把它变成一个能装的安卓 App**，以及 **让它在老设备上也能跑起来**。

### 新增

| 文件 | 作用 |
|---|---|
| `src/services/native/platform.ts` | 判断是否在原生壳内；导出 ZIP 在安卓端改用 Filesystem + Share |
| `src/app/useNativeShell.ts` | 接管安卓返回键（关弹层 → 回列表 → 退 App），状态栏图标跟随主题 |
| `src/app/polyfills.ts` | 9 个运行时 API 垫片（`globalThis` / `Object.hasOwn` / `Array.at` / `structuredClone` 等） |
| `src/app/safeArea.ts` | 横屏左右安全边距的取大逻辑（纯函数） |
| `src/services/imageFormat.ts` | 读文件头判断图片真实格式（纯函数） |
| `src/services/api/timeout.ts` | 三类超时、有限重试、流式空闲检测 |
| `src/check.html` | 兼容性自检页（单独一份老语法的样式，因为它要跑在更老的机器上） |
| `scripts/build.mjs` | 跨平台构建脚本（官方的是 `rm -rf`，Windows 上不可用） |
| `capacitor.config.ts` | Capacitor 配置 |
| `src/services/markdown/bareTex.ts` | 整段裸 LaTeX 识别（0.4.13） |
| `src/components/markdown/mathLoading.tsx` | 公式是否在流式中的 Context（0.4.13） |
| `src/components/session/UsageBar.tsx` | 标题栏下的余额与上下文状态栏（0.4.13） |
| `src/services/contextUsage.ts` / `balance.ts` | 用量合并、余额请求；上下文上限改由模型清单解析（0.4.29） |
| `src/services/models/parse.ts` / `store.ts` | 模型清单解析、四档思考档位回落与清单缓存（0.4.29） |
| `src/services/sampling.ts` | 采样参数归一、旧键迁移、逐项合并与请求字段（0.4.40） |
| `src/services/chat/compaction.ts` | 上下文压缩计划、分段摘要与检查点（0.4.38） |
| `src/services/api/connectionTest.ts` | 独立连接测试请求与错误分类（0.4.41） |
| `src/components/settings/HelpDialog.tsx` / `helpContent.ts` / `settingsHelpState.ts` | 四个帮助入口、科普正文与上层弹窗状态（0.4.41） |

### 修改

| 文件 | 改动 |
|---|---|
| `src/index.html` | viewport 加 `viewport-fit=cover`；内联一段纯 ES5 的启动兜底脚本 |
| `rspack.config.ts` | 构建目标 `chrome >= 70`（上游是 105）；loader 规则补 `.mjs`（否则 mermaid 不会被转译） |
| `src/app/App.module.css` | 根容器加 `box-sizing` 与安全区 padding |
| `src/app/App.tsx` | 挂载 `useNativeShell`；转回桌面布局时不自动展开侧栏 |
| `src/app/viewport.ts` | `isMobile` 判据加高度与宽高比 |
| `src/components/settings/SettingsDialog.tsx` | 导出逻辑分流到原生实现 |
| `android/app/src/main/AndroidManifest.xml` | 加 `RECORD_AUDIO` 权限 |
| `android/build.gradle` | Maven 换阿里云镜像（国内直连 Central 会失败） |
| `android/gradle.properties` | 允许含非 ASCII 字符的项目路径 |
| `src/services/markdown/parse.ts` | 纯文本节点里识别整段裸 LaTeX（0.4.13） |
| `src/services/markdown/katex.ts` | 中点 U+00B7 归一化为 U+22C5（0.4.13） |
| `src/components/markdown/MathFormula.tsx` | 公式失败降级：局部标红替代整条退回（0.4.13） |
| `src/services/markdown/highlight.ts` | 补 20 门语言与别名（0.4.13） |
| `src/components/session/SessionView.tsx` / `Welcome.tsx` | 挂状态栏（0.4.13） |
| `src/services/api/client.ts` | `verifyApiKey` 带回 `/models` 数据（0.4.13） |
| `src/services/chat/reply.ts` | usage 两段合并，后到的 0 不覆盖先到的输入（0.4.13） |
| `src/components/settings/SettingsDialog.tsx` | 导出按钮在导出期间显示「导出中...」（0.4.14） |
| `src/services/balance.ts` | 余额请求加 8 秒超时，加载态不再永挂（0.4.14） |
| `src/services/chat/store.ts` | 系统提示补输出格式约定：禁 HTML、公式用 KaTeX、颜色用 `\textcolor`（0.4.15）；采样快照、压缩摘要与请求历史替换（0.4.38/0.4.40） |
| `src/components/chatInput/ModelPicker.tsx` | 会话级采样改成应用内三选一按钮组，不再弹系统面板（0.4.41） |
| `src/components/settings/SettingsDialog.tsx` | 采样分组、标题行局部恢复、四个帮助入口（0.4.41） |
| `src/app/useNativeShell.ts` | 返回键先关帮助弹窗，再关设置（0.4.41） |

### 工具

`tools/` 下有开发期与验收脚本：

| 脚本 | 用途 |
|---|---|
| `serve.mjs` | 本地静态服务器，用来在浏览器里验证 dist |
| `shot.mjs` | 用 Chrome DevTools 协议做精确设备尺寸截图 |
| `webview-eval.mjs` | 通过 adb 连到真机/模拟器里的 WebView 执行 JS，用于自动化断言 |
| `scan-compat.mjs` | 扫产物里裸用的新特性（视口单位、`:has()`、新 API 等），是 `init.ps1` 的第六道门 |
| `measure-layout.mjs` | 10 档固定尺寸量布局并断言，防适配回归 |
| `verify-boot-guard.mjs` | 真开 Chrome 验启动兜底页（7 个场景、27 条断言） |

---

## 已知问题

| 问题 | 说明 |
|---|---|
| 启动图 / 桌面图标是 Capacitor 默认素材 | 未替换 |
| 状态栏底色跟随系统而非 App 主题 | WebView 内核 < 140 时做不到真全屏；内核 ≥ 140 的设备会自动正确 |
| **图片只支持 JPG / PNG / WebP / GIF** | 服务端只认这几种。BMP、TIFF、SVG 等在选择时会被拦下并说明原因，不会等到发送才失败 |
| **`.raw` 文件不能再作为附件** | 它同时是相机 RAW 格式和传感器数据格式，为避免前者被误发而整体移除 |
| 键盘弹出后的布局未经真机验证 | 键盘让位已改成显式声明（`adjustResize` + `interactive-widget`），真机表现待验；触屏设备不再自动聚焦输入框，原因见 `docs/known-devices.md` 的 iPad 一行 |
| 语音输入未经真机验证 | 权限已声明，模拟器无麦克风 |
| **Chrome 70–83 的真实设备未验证** | 构建目标 70、支持承诺 84（见 ARCHITECTURE 决策 21）。本机只测过 Chrome 157；老内核上「能跑」以及「错位到什么程度」都是推理，不是实测 |
| 长会话优化在旧内核上**不生效** | 超过 200 条时跳过屏外消息渲染，依赖 `content-visibility` + `contain-intrinsic-size: auto`（Chromium 98+）。不支持的内核保持原样：只是没变快，不会出错 |
| **超长回复点「展开全文」后仍会卡一下** | 20 万字量级约 3–7 秒，这是整条渲染的成本；「展开中…」会先上屏，不是点了没反应。真机未验 |
| **从正文深处点「收起全文」的滚动位置未验证** | 收起后内容变短、滚动位置保留，可能被甩到后面的消息。现有夹具只有一条消息，测不出这个跳变 |
| 没有应用内自动更新 | 设置里能看版本、能「检查更新」并跳到下载页（**仅 APK**，还会给一条「复制链接」的退路），但不做应用内下载安装——那要多申请安装权限，还需要一个国内可达的下载源 |
| 这是 debug 构建 | debug 包默认开放 WebView 调试口，正式分发请打 release。**签名沿用固定的 keystore（已备份）**：不要换 keystore，换了已安装的用户就无法覆盖升级，只能卸载重装（对话会丢） |
| **升级到 0.4.17 后不能装回 0.4.16 及更早** | 本地数据库从 12 升到 13（0.4.16 那次是 11→12）。旧版本打不开更高版本的数据库，会启动失败。往前升级、覆盖安装都不受影响 |

---

## 隐私与安全

- **API Key 只存在本机**（WebView 的 localStorage，属于 App 私有目录，其他 App 读不到）。
- **对话数据不上传到任何第三方服务器**，只在你发消息时提交给 DeepSeek API 本身。
- **卸载 App 会清空全部本地对话**，重要内容请先在设置里导出 ZIP。
- 不要把自己填了 Key 的设备交给别人；不要在 root 过的设备上使用。
- 若要分发给他人：**让每个人填自己的 Key**，绝不要把 Key 打包进 APK，也不要自建后端替所有人转发。

## 许可

本仓库分两部分，适用不同许可（归属与分发规则见 [NOTICE](NOTICE)）：

| 部分 | 来源 | 许可 |
|---|---|---|
| 上游前端（界面与主要交互） | [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo)，版权归 DeepSeek | MIT，全文见 [LICENSE-upstream](LICENSE-upstream) |
| 本项目新增部分（安卓外壳接线、兼容性兜底、构建与探针、测试与文档、0.4.x 起的界面改造） | 本项目作者 | AGPL-3.0，全文见 [LICENSE](LICENSE) |

整仓按 **AGPL-3.0** 分发；上游 MIT 的版权声明与全文按要求原样保留。

再分发或发布修改版时，必须保留 `NOTICE` 与两处版权声明，并按 AGPL-3.0 公开对应源码；**把本项目（或其修改版）改名后当作自己的原创发布，属于违反许可的侵权行为**。

「DeepSeek」名称与标识归其所有者所有。本仓库是个人项目，与 DeepSeek 官方无关。若要公开发布，请更换应用名称与图标。
