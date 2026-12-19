# 物料库 · 手机里的电子元器件库存（PWA + Android APK）

**v1.2.0**：单人使用、手机优先、离线可用的电子元器件物料管理应用。它在手机浏览器/主屏幕中是一个独立 PWA；也提供可直接安装打开的 **Android APK**。两者使用同一套界面、业务规则和本地 SQLite 数据层，互不依赖服务器。分类不再是固定的四项：内置类别可以改名，也可以添加自己的类别（如二极管、连接器、传感器）；物料列表还支持像文件管理器一样切换 **缩略 / 详细** 视图。

物料保存在手机本机的 **SQLite 3.55（WASM）** 数据库中，不会上传到任何服务器。首次启动会写入 9 条可直接查看效果的示例物料，其中包含 10kΩ 0402 电阻、100nF 0603 电容和 ESP32 模块。

<img src="docs/screenshots/01-home-mobile.png" width="290" alt="手机端详细视图" />
<img src="docs/screenshots/01b-home-thumbnails-mobile.png" width="290" alt="手机端缩略视图" />
<img src="docs/screenshots/07b-desktop-thumbnails.png" width="660" alt="桌面端缩略视图" />

> GitHub 仓库：<https://github.com/hcgm5fj/material-library> · 发布包见 [Releases v1.2.0](https://github.com/hcgm5fj/material-library/releases/tag/v1.2.0)。

## 分类管理与显示切换

1. **可编辑分类**：打开“管理分类”（视图切换栏最右侧的齿轮/分类按钮）后，可以：
   - **添加自定义分类**：输入名称（最多 24 个字符）即可添加，例如“二极管”“连接器”“传感器”。新分类会立刻出现在类别筛选和物料表单里。
   - **重命名任意分类**：内置的电阻、电容、模块、其他也可以改名；改名不会改变已有物料的归类、不会丢数据。历史 CSV 里仍写“电阻”等旧名称时，导入时仍会识别为对应的内置类别。
   - **删除自定义分类**：只有当前没有任何物料使用的自定义分类才能删除；仍有物料使用时删除按钮会禁用并说明数量。删除分类选项不会删除任何物料。
   - **内置类别不可删除**：内置四项可重命名但不能删除；这样电阻/电容/模块的专属字段和既有匹配规则始终有明确归属。
   - **自定义分类没有专属扩展字段**：它们和“其他”类似，以“名称”作为主规格（CSV 同规格判断也如此）。需要记录规格细节可写在名称或备注里。
   - 分类定义保存在 SQLite 的 `categories` 表中，并随 JSON 备份导出/恢复；旧数据自动原地升级，无需重新录入。
2. **缩略 / 详细两种显示方式**：在物料结果栏右侧，用类似文件管理器的分段按钮切换。切换立即生效，并在本机记住选择（刷新、关闭重开仍保持）。
3. **Android APK**：无需 Netlify 或浏览器安装，发送到 Android 手机即可安装打开。APK 已内置全部网页资源、SQLite WASM 与图标，断网也能使用；CSV/JSON/SQLite 导出、CSV 导入、备份恢复都接入了 Android 原生文件通道。

## 交付文件

| 文件 | 用途 |
| --- | --- |
| [material-library-pwa.zip（GitHub Releases）](https://github.com/hcgm5fj/material-library/releases/download/v1.2.0/material-library-pwa.zip) | **Netlify 更新包**。可直接替换原站点部署，安装方式与之前相同 |
| [material-library-android.apk（GitHub Releases）](https://github.com/hcgm5fj/material-library/releases/download/v1.2.0/material-library-android.apk) | **Android 手机安装程序**。发送到手机点击安装即可，独立运行 |
| [源码（GitHub v1.2.0 标签归档）](https://github.com/hcgm5fj/material-library/archive/refs/tags/v1.2.0.zip) | 完整源码、测试、Android 原生工程、截图与文档 |
| [README.md](README.md) | 当前说明 |
| [samples/demo-import.csv](samples/demo-import.csv) | 可用于体验 CSV 预览、合并与错误行的示例文件 |

## 用 Netlify 更新（沿用原来的安装方式）

PWA 包依然是 [material-library-pwa.zip（GitHub Releases）](https://github.com/hcgm5fj/material-library/releases/download/v1.2.0/material-library-pwa.zip)，zip 根目录就是站点根目录（`index.html`、`sw.js`、`manifest.webmanifest`、`assets/`、`icons/`）。**请更新原来的 Netlify 站点，不要新建另一个站点**：同一网址才能继续看到手机上已有的物料。

1. 登录 Netlify，进入你原来部署“物料库”的站点。
2. 打开 **Deploys** 页面，把手动部署区域里的新版本换成 `release/material-library-pwa.zip`（如果页面只接受文件夹，就解压后拖入内容位于根目录的那个文件夹，确保里面直接是 `index.html`）。
3. 等待新部署显示 **Published**。
4. 在手机上联网打开原来的主屏幕图标，稍等片刻，新的 Service Worker 接管后会刷新一次；也可以在 Chrome 中打开原网址再回到主屏幕应用。页面侧边栏/底部的版本号会显示 `v1.2`。
5. 新版本只是替换静态网页外壳，**原站点的物料数据不会丢**。

> 如果你之前是通过 `app.netlify.com/drop` 创建的站点，仍然是在该站点的 Deploys 页面上传新构建；不要删除原站点再重新拖一个新网址——不同网址是不同来源，手机浏览器会把它当成另一个应用，旧数据不会自动出现（需要先导出 JSON 备份再恢复）。
>
> 首次安装或换新手机：打开你的 Netlify HTTPS 地址 → Android Chrome 右上角菜单 → **安装应用 / 添加到主屏幕**。首次需要联网，之后离线可用。
>
> 部署必须在域名根路径；不要放到子目录。如果使用 Cloudflare Pages，仍然可以在 Workers & Pages → Direct Upload 上传同一个 zip。

## 直接安装 Android 版（APK）

**文件：** [material-library-android.apk（GitHub Releases）](https://github.com/hcgm5fj/material-library/releases/download/v1.2.0/material-library-android.apk)（不到 1 MB）

- 应用名：**物料库**
- 包名：`com.materiallibrary.app`
- 版本：`1.2.0`（versionCode 3）
- 最低系统：Android 8.0（API 26），目标 API 34；建议使用较新的 Android System WebView
- 签名：自签名发布 APK，已通过 APK Signature Scheme v2 / v3 校验

### 安装步骤

1. 把 APK 文件发送到 Android 手机：可以通过网盘、聊天工具文件、数据线或直接下载到手机。它不依赖 Netlify。
2. 在手机的“文件”或浏览器下载记录中点击 `material-library-android.apk`。
3. 首次侧载时，系统会要求允许当前应用“安装未知应用”。在设置页打开该允许开关，返回后继续。
4. 如系统/Play Protect 出现“未识别的开发者”类提示：**只有确认文件来自你信任的交付来源时才继续安装**；这是个人自签名 APK，不是 Play 商店应用。
5. 安装完成后点“打开”，桌面会出现名为“物料库”的图标。之后直接点图标启动，无需联网或打开浏览器。

### Netlify 版 PWA 与 APK 的数据关系

它们是两个独立安装的应用，**不共享本机存储，也不会自动同步**。如果你已经在 Netlify 版中录入了真实物料，想迁移到 APK：

1. 在原来的 Netlify PWA 中进入“数据管理” → **导出 JSON 备份**，把备份文件发到手机或保存在手机文件中。
2. 安装并打开 APK → “数据管理” → **恢复备份**，用系统文件选择器选中该 JSON 文件，再确认“恢复并替换”。
3. 恢复后 APK 中就是你的真实物料；示例数据也会被替换。建议之后定期在 APK 内导出备份。

### APK 内的文件导入导出

- **导入 CSV / 恢复 JSON**：点击对应按钮会打开 Android 系统文件选择器（DocumentsUI），选中文件后进入原有的逐行预览/恢复确认流程。
- **导出 CSV / 模板 / JSON 备份 / `.sqlite` 原始文件**：Android 10 及以上直接保存到手机的**“下载”目录**（通过 MediaStore，无需存储权限）；Android 8/9 保存到本应用的专属下载目录（`Android/data/com.materiallibrary.app/files/Download`）。应用内会给出保存结果提示。
- 返回键会先关闭最上层的弹窗/抽屉；没有打开的弹窗时退出应用。
- 在 APK 内，“数据管理”的安装卡片会显示“已作为独立应用运行”，不会出现浏览器安装步骤；APK 本身也没有注册 Web Service Worker，离线资源直接来自安装包。

### APK 的验证范围（请留意）

- 已实际完成：APK 构建、v2/v3 签名校验、`zipalign` 校验、包名/版本/启动 Activity 校验、`classes.dex` 与原生桥接方法检查、所有 13 个内置网页文件与 `dist/` 哈希一致、嵌入权限检查（仅 `INTERNET`，用于 WebView 加载内置的本地安全来源）。
- 同一套网页代码另有完整浏览器端测试（包括模拟 Android 应用模式的桥接导出测试）。
- **当前环境没有连接 Android 真机，也没有安装 Android 模拟器，因此这份 APK 尚未在真实 Android 系统上实际点开验证。** 如真机首次使用时系统文件选择器、WebView 版本或下载目录出现异常，请把具体机型和提示反馈给我继续修正。

## 分类管理

点击结果栏右侧视图切换栏最右边的 **分类**（手机窄屏是齿轮图标），打开“管理分类”：

- 顶部输入框可以**添加自定义分类**（如“二极管”“连接器”“传感器”），最多 24 个字符，名称不能重复（不区分英文大小写）。
- 每个分类右侧的铅笔按钮可以**重命名**；内置的电阻、电容、模块、其他也能改名，物料仍保留在原来的分类键下。
- 自定义分类右侧的垃圾桶按钮可以**删除**，但只有“暂无物料”的分类才能删；仍在使用时按钮禁用并提示物料数量。内置类别不可删除。
- 自定义分类没有专属扩展字段，按**名称**作为主规格；内置的电阻、电容、模块仍分别有阻值/精度/功率、容值/耐压/材质、型号/工作电压/接口类型三项专属参数。
- 分类数据存放在 SQLite `categories` 表；删除分类选项不会删除物料。若当前筛选的正是被删除的分类，列表会自动回到“全部”。
- 从 v1.1 升级时，旧数据库会原地迁移：原物料、示例、备注、购买来源等全部保留，同时建立四个内置分类并解除原来只能选四项的限制。
- CSV 的“类别”列接受当前分类名称、分类键，以及内置类别的旧名称（如内置“电阻”改名为“电阻器”后，CSV 仍写“电阻”也能导入到同一个内置分类）。

## 两种显示视图

物料结果栏右侧（“找到 N 条”的右边）有用类似文件管理器的分段按钮：**缩略**（网格图标）、**详细**（横线图标），后面分隔线右侧是 **分类**（齿轮）管理入口。

| | 详细视图 | 缩略视图 |
| --- | --- | --- |
| 布局 | 原来的完整卡片；手机单列，宽屏多列 | 类似文件管理器的紧凑格子；手机两列，桌面最多五列 |
| 展示 | 编码、名称、三项类别参数、封装、位置、购买来源、库存、预警值 | 类别彩色图标区（含编码与预警标记）、名称、关键参数/备注、库存、位置；其余信息点进编辑查看 |
| 操作 | 底部 `− / +` 快捷调整、编辑、删除；点名称编辑 | 底部同样有 `− / +`、编辑、删除四个按钮；点卡片主体编辑 |
| 适用 | 需要看完整信息、核对备注/来源时 | 快速浏览、按类别辨认、物料较多时 |

- 切换是全局显示偏好，不是修改物料数据本身；同一台设备上的所有筛选结果都会沿用当前视图。
- 选择保存在本机 `localStorage`（键名 `material-library-view-mode`）；它不进入 SQLite、不随 JSON 备份/CSV 导出，也不跨设备同步。
- “重置全部”只重置搜索与筛选条件，不会把显示方式改回详细。
- 默认仍是**详细视图**，保持升级前看到的样子。

## 功能

- **物料主表**：物料编码（唯一，不区分英文大小写）、名称、类别、封装类型、数量、单位、存放位置、最低库存预警值、购买来源（可选）、备注。
- **类别动态字段**
  - 电阻：阻值、精度、功率
  - 电容：容值、耐压、材质
  - 模块：型号、工作电压、接口类型
  - 其他及自定义分类：无扩展字段，名称即主规格
  - 编辑时切换类别会清空旧类别专属字段；内置的电阻、电容、模块只保存当前类别的三项专属参数。
- **可编辑分类**：添加自定义分类、重命名任意分类、删除未使用的自定义分类；分类选项保存在 SQLite 并随 JSON 备份导出/恢复。新分类立刻出现在筛选条和物料表单里，并有各自稳定的颜色标识。
- **必填项**：物料编码、名称、类别、数量、单位。其余字段可留空。
- **库存预警**：最低库存预警值非空时，`数量 ≤ 预警值` 即高亮；留空表示不预警；填 `0` 表示 `0` 库存时预警。预警物料排在前面，可在侧边栏/抽屉的“库存预警”集中查看。
- **查找**：关键词搜索名称或物料编码；类别标签；筛选弹窗内选择封装、存放位置、只看预警；支持排序（预警优先 / 最近更新 / 编码 / 名称）。所有条件同时生效并显示结果数量。
- **手机快捷操作**：两种视图都有 `−1 / +1` 快捷调整；删除有二次确认。
- **CSV 批量导入**：先解析、逐行校验并展示冲突；每一行可以单独选择处理方式，也能批量套用；结果页逐行说明成功或失败原因。
- **CSV 导出 / 模板**：导出全量物料（UTF-8 带 BOM，可直接用 Excel/WPS 打开），也可下载可直接填写的模板。导入支持 UTF-8 与 GB18030 编码、逗号/分号/Tab 分隔、中英文表头。
- **备份**：JSON 备份用于完整恢复物料与分类（含自定义分类和改过的分类名）；也可以下载 `.sqlite` 原始文件用 SQLite 工具查看。模板和示例 CSV 见 [samples](samples/)。
- **离线与安装**：PWA 自生成 `manifest.webmanifest`、Service Worker 预缓存（含 SQLite WASM）、主屏幕图标、离线导航回退。
- **本机存储状态**：显示 SQLite 版本、存储方式、是否已开启持久存储、站点已用空间与浏览器配额，并可一键申请持久存储。

### CSV 导入判定规则

模板表头（顺序固定即可，列可缺省但必需列不能少）：

```text
物料编码,名称,类别,封装类型,数量,单位,存放位置,最低库存预警值,购买来源,备注,阻值,精度,功率,容值,耐压,材质,型号,工作电压,接口类型
```

- 类别接受当前分类的名称或键（内置键为 `resistor / capacitor / module / other`；自定义分类为添加时生成的 `c_…` 键），也接受内置类别的旧名称/英文键；单位只接受 `个 / 盘 / 卷`。
- 类别专属列填了不属于该类别的值（例如电容行填了“功率”）会被标为 **数据有误** 并跳过，避免错列数据悄悄入库。
- 数量、最低库存预警值必须是非负整数；数量范围 `0 … 999,999,999`。
- **“同规格”**：同类别 + 同封装 + 同主规格值，且 **单位相同**。
  - 电阻看 **阻值**，电容看 **容值**，模块看 **型号**，其他及自定义分类看 **名称**。
  - 自定义分类没有专属扩展字段；CSV 中给自定义分类行填写阻值/容值/型号等扩展列会按“不属于该类别”标为有误。
  - 比较时忽略首尾/内部空白、全角/半角与英文大小写（例如 `10KΩ ` 与 `10kΩ` 视为相同）。
  - 单位不同（例如现有 `盘`、CSV 为 `个`）绝不合并，只能新建或跳过。
- **与已有物料比对时：**
  - 编码和规格都不同：新增（可选择跳过）。
  - 规格相同且单位相同、编码不同：默认“相加合并”，也可“新增一条”或“跳过”。相加合并只改变已有物料的 **数量**，其名称、来源、备注、位置、预警值等保留原值。
  - 编码相同但规格不同：只能“用 CSV 更新”或“跳过”。更新会用 CSV 全部字段覆盖该物料，数量按 CSV 的值设置（不是相加）。
  - 编码相同且规格相同：可选“相加合并 / 用 CSV 更新 / 跳过”，默认合并。
  - 编码命中一条已有物料、规格命中另一条：请明确选择合并到规格命中项、更新编码命中项或跳过，默认跳过。
- **CSV 内部重复**：同一个文件里，后出现的重复编码或重复规格行会被标为“数据有误”并跳过；请先在表格中合并或调整。不会静默地合并同一文件内的行。
- **同一物料既被合并又被更新**：若文件中的两行分别要“相加合并”和“更新”同一条已有物料，合并行会失败并说明原因，避免更新把已相加的数量覆盖掉；分开导入即可。
- 有错误行时，其余有效行仍可导入，结果页会分别统计新增/合并/更新/跳过/失败。写入使用单个 SQLite 事务；如果手机存储写入失败，整次导入不会生效。
- 请直接使用导出的 CSV 或模板；单文件最大 5 MB，备份 JSON 最大 20 MB。

## 数据与存储说明

- 浏览器端 SQLite 由 `@sqlite.org/sqlite-wasm` 3.55.0 提供，运行在独立 Web Worker 中，主线程不直接操作 SQLite。Android APK 中运行的是同一套代码。
- 为了让任意静态托管都能直接部署，应用不依赖额外的跨源隔离响应头。每次写入后，将真实的 SQLite 数据库镜像保存到本机 IndexedDB（`material-library-local` / `kv` / `sqlite-database`）。重新打开时加载该镜像继续执行 SQL。可通过“下载 SQLite 原始文件”验证它是一个标准 SQLite 3 文件（测试会检查文件头）。
- 表结构见 [src/db/schema.ts](src/db/schema.ts)，数据库 schema 版本为 2：`materials` 保存物料（包含分类键，外键指向 `categories`；带 `CHECK`、唯一编码与非空约束的 SQLite `STRICT` 表），`categories` 保存可编辑的分类（键、名称、是否内置、排序），`app_meta` 记录首次示例初始化标记。v1.1 的 schema-1 数据库会在首次打开时事务内重建 `materials` 表并迁移到 schema 2。
- 所有写操作通过 Web Locks 串行化，并在写入前重新读取最新数据库镜像，降低多标签页同时操作时互相覆盖的风险；同一来源的其他标签页/窗口会通过 `BroadcastChannel` 刷新列表。
- 数据保存在当前应用/当前来源的本机存储中。**清除浏览器站点数据、清除 APK 应用数据、卸载应用或更换手机都会失去对应数据**；请定期在“数据管理”里导出 JSON 备份。恢复备份会替换当前全部物料和分类（含自定义分类），确认框会明确显示将替换的条数。
- Netlify PWA 与 Android APK 的本机存储相互独立，不会自动同步；迁移请用 JSON 备份/恢复。
- 因为这是单人单机离线应用，不做账号、权限、云同步或多端合并。

## 本地开发

环境：Node.js ≥ 22.12（实测 Node 24.22.3）、pnpm 11（实测 11.28.5）；Windows 上测试浏览器为系统已安装的 Microsoft Edge。

```bash
pnpm install
pnpm dev          # http://localhost:5173，开发模式不注册 Service Worker
pnpm build        # 类型检查 + 生产构建，输出到 dist/
pnpm preview      # http://localhost:4173，可测试 PWA 安装与离线
```

本仓库的 `pnpm-workspace.yaml` 设置了 `nodeLinker: hoisted`，以避开本机 Windows + Node 24 环境下 pnpm 虚拟存储目录联接导致的依赖解析问题；如果迁移到 Linux/macOS 并希望使用默认虚拟存储，可删除该设置后重新安装。

### 打包发布物

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package-release.ps1
```

脚本会生成 `release/material-library-pwa.zip`（可直接上传 Netlify）与 `release/material-library-source.zip`（源码、测试、Android 工程、文档）；若 `release/material-library-android.apk` 已存在，也会一并列出。

### 构建 Android APK

当前机器的构建工具放在 `.android-build/`（已被 git/源码包排除）：JDK 21（BellSoft Liberica）、Android SDK Command-line Tools、`platforms;android-34`、`build-tools;34.0.0`。脚本按以下路径查找它们：

```text
.android-build/jdk/bin/java.exe
.android-build/sdk/platforms/android-34/android.jar
.android-build/sdk/build-tools/34.0.0/aapt2.exe
```

构建与签名：

```powershell
# MATERIAL_LIBRARY_PYTHON 仅用于把 D8 生成的 classes.dex 放进 aapt2 输出；本机可用 DSH 自带 Python
$env:MATERIAL_LIBRARY_PYTHON = 'D:\DSH_Home\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -VersionName '1.2.0' -VersionCode 3
```

- 脚本先执行 `aapt2 compile/link`（`-A` 把 `dist/` 打包成 APK 内的 `assets/www/`），再 `javac`、`d8`、合并 DEX、`zipalign`、`apksigner`，最后校验签名并用 `aapt2 dump badging` 输出包信息。
- 首次构建会在 `.android-build/material-library-signing.jks` 生成自签名密钥（口令为本地测试用固定值，仅用于个人侧载）。**请保留 `.android-build/` 中的这个密钥**：后续版本必须用同一密钥签名，Android 才会按“升级安装”处理并保留应用数据；若丢失密钥，用户只能先导出 JSON 备份、卸载旧包再安装新包。
- 源码包不包含 `.android-build/` 和签名密钥；换机器重构建需要 JDK 21、Android SDK 34 工具链和 Python 3，并在本地重新生成签名（会得到新的应用签名）。
- 原生工程在 [android/](android/)：`MainActivity.java` 是 WebView 外壳，负责从 APK 资源拦截并提供本地 HTTPS 来源、系统文件选择器、返回键关闭弹窗，以及 `AndroidApp.saveBase64File` 导出桥。网页端通过 [src/lib/platform.ts](src/lib/platform.ts) 的 UA 标记识别 APK 环境。

### 测试

```bash
pnpm test                         # Vitest：校验、分类解析、匹配、CSV、导入决策等 49 个单元测试
pnpm exec playwright test         # 端到端：真实 Edge，手机/桌面视口（16 个测试）
```

端到端覆盖：

- 首屏 9 条示例数据、预警高亮、关键词搜索、单选与组合筛选、预警视图、重置。
- `数量 = 预警值` 仍高亮、`预警值 + 1` 取消高亮、空预警值在 0 库存时不告警。
- `−1 / +1` 快捷库存、零库存禁减、编辑、新增校验、重复编码、类别切换清空、**刷新后数据仍在**。
- **缩略/详细视图**：默认详细、切换后变双列紧凑卡片、预警角标、卡片内 `−/+/编辑/删除`、刷新后保持视图、切回详细也保持。
- **可编辑分类**：添加自定义分类、重名拦截、自定义分类下新建物料、筛选计数、在用分类删除保护、重命名自定义/内置分类、旧类别名 CSV 兼容、CSV 导出与 JSON 备份使用新分类名、分类随备份恢复、刷新后分类与改名仍在。
- **旧数据库原地升级**：注入 v1.1 的 schema-1 SQLite 数据文件后启动，4 条旧物料及其字段全部保留，自动建立 4 个内置分类，并能添加新分类、把新物料保存到新分类；刷新后仍存在。
- CSV 模板与导出、JSON 备份/替换恢复、SQLite 原始文件头验证。
- CSV 预览：编码相同、规格相同、规格/编码分别命中、新物料、自定义分类、错列、缺必填、重复行；逐行选择、批量套用、恢复推荐、跳过/取消跳过、导入结果逐行说明、合并只改数量、更新覆盖全部字段、单位不同不能合并、合并/更新同目标的安全失败。
- **Android 应用模式的网页层**（用 UA 标记和模拟 `AndroidApp` 桥）：不注册 Service Worker、显示“已作为独立应用运行”、模板/备份通过桥导出为正确的 Base64 内容、写入失败时给出错误提示。
- PWA：manifest 字段与图标、Service Worker 激活与预缓存（含 WASM/dbWorker）、Chromium manifest 校验；**断网刷新后仍可打开并调整库存，再次断网刷新后数量保留**。Playwright 的测试上下文是隐身的，Chromium 安装性检查只会额外报告 `in-incognito`，测试仅忽略这一项环境提示。

`tests/e2e/visual.spec.ts` 会重新生成 [docs/screenshots](docs/screenshots/) 下的截图（含缩略视图、分类管理和桌面缩略视图）。需要机器已安装 Edge（`playwright.config.ts` 中使用 `channel: 'msedge'`）。

### 目录结构

```text
src/
  App.tsx                 应用壳、状态、视图偏好与刷新
  components/
    MaterialCard.tsx              详细视图卡片
    MaterialThumbnailCard.tsx     缩略视图格子
    InventoryPage.tsx             列表、搜索筛选、视图切换、结果统计
    MaterialFormDialog.tsx        新增/编辑与类别动态字段
    CategoryManagerDialog.tsx     添加、重命名、删除分类
    ImportDialog.tsx              CSV 逐行预览与决策
    DataPage.tsx                  导入导出、备份、安装提示
    ...
  db/
    dbWorker.ts           SQLite Worker、IndexedDB 镜像、事务、查询与写入
    client.ts             Worker RPC 与跨标签页通知
    schema.ts             materials / categories / app_meta 表结构
    seed.ts               9 条示例物料
  lib/
    material.ts           校验、预警、规格匹配键、类别元数据
    csv.ts                CSV 解析/编码检测/导出/模板
    importEngine.ts       导入预览冲突分类与决策解析
    platform.ts           Android 应用检测、原生导出桥
    format.ts             数字/时间/下载工具
  registerServiceWorker.ts
vite-pwa-plugin.ts        构建时生成 manifest/sw.js 的轻量 Vite 插件
android/
  AndroidManifest.xml
  java/com/materiallibrary/app/MainActivity.java   Android WebView 外壳
  res/                    主题、字符串、自适应/传统启动图标
tests/unit/               49 个单元测试
tests/e2e/                Playwright 浏览器测试与截图（16 个）
tests/fixtures/           v1.1 schema-1 数据库升级测试夹具
docs/screenshots/         产品截图
samples/                  CSV 模板与导入示例
scripts/
  build-android.ps1       构建并签名 APK
  android_add_dex.py      把 D8 输出加入 APK
  generate_android_icons.py
  package-release.ps1     打包 PWA / 源码发布物
```

## 已知边界

- PWA 面向 Android Chrome / Edge 与桌面 Chromium 浏览器；未在 iPhone Safari 中验证。
- Android APK 支持 Android 8.0 及以上；已做构建和静态校验，但**未在真机或模拟器上实际运行**（见上文“APK 的验证范围”）。如真机遇到系统差异，需要根据具体机型提示修正。
- PWA 单次构建部署在站点根路径；无后端、无账号、无云同步。
- 浏览器在存储空间极度紧张时可能清理站点数据；安装后在“数据管理”中开启持久存储可降低风险，但仍应定期导出 JSON 备份。
- 缩略/详细偏好保存在各自设备/各自安装中，不随备份迁移；Netlify PWA 与 APK 的数据不共享，迁移请用 JSON 备份。
- CSV 中同一文件内的重复编码/规格不会自动合并，而是留待用户整理后重试。
- 其他及自定义分类按名称判断是否同规格；如果同一名称但封装不同，则视为不同规格。自定义分类没有专属扩展字段。
- 内置分类（电阻/电容/模块/其他）可以重命名但不能删除；自定义分类只有在没有物料使用时才能删除。

## 截图

| 手机端详细视图 | 手机端缩略视图 |
| --- | --- |
| <img src="docs/screenshots/01-home-mobile.png" width="320" alt="手机端详细视图" /> | <img src="docs/screenshots/01b-home-thumbnails-mobile.png" width="320" alt="手机端缩略视图" /> |

| 新增物料（动态类别字段） | CSV 导入预览 |
| --- | --- |
| <img src="docs/screenshots/02-add-form-mobile.png" width="320" alt="新增物料表单" /> | <img src="docs/screenshots/06-import-preview-mobile.png" width="320" alt="CSV 导入预览" /> |

| 手机端数据管理 | 手机端库存预警 |
| --- | --- |
| <img src="docs/screenshots/04-data-mobile.png" width="320" alt="数据管理" /> | <img src="docs/screenshots/03-alerts-mobile.png" width="320" alt="库存预警视图" /> |

| 桌面端详细视图 | 桌面端缩略视图 |
| --- | --- |
| <img src="docs/screenshots/07-desktop-home.png" width="520" alt="桌面端详细视图" /> | <img src="docs/screenshots/07b-desktop-thumbnails.png" width="520" alt="桌面端缩略视图" /> |

| 管理分类（手机） |
| --- |
| <img src="docs/screenshots/10-categories-mobile.png" width="320" alt="管理分类" /> |
