# 智慧教育平台 · AI 交接说明

> 交接快照：2026-12-23。此文件面向接手开发的其他 AI / 工程师，先读本文件，再按需阅读各子目录文档。

## 1. 当前项目全貌

这是一个学习实践项目，工作区中同时存在两条前端形态：

| 部分 | 位置 | 技术 | 当前状态 |
| --- | --- | --- | --- |
| 后端 + 已整合的前端 | `pom.xml`、`src/` | Spring Boot 3、MyBatis、Spring Security、MySQL 8、原生 HTML/CSS/JS | 已完成，是当前运行在 **8080** 的成品 |
| 新的前端脚手架 | `practice-web/` | Vue 3、TypeScript、Vite、Vue Router、Pinia、Element Plus、Axios | 空项目骨架，已构建、可启动，**尚未接业务接口** |
| 验证脚本 | `scripts/refined_e2e.py` | Python Playwright + 真实 Chrome | 成品回归，67/67 项通过 |
| 接口资料 | `apifox/` | OpenAPI / Apifox 导出与验证记录 | 参考用；以后端真实实现为准 |
| 数据库脚本 | `sql/` | MySQL | 建表迁移与演示数据参考 |
| 历史备份 | `backup/` | 旧版 static / 草稿 | 只作回退参考，不是活动代码 |

**重要边界：** `practice-web` 的后端代理目标是 `http://127.0.0.1:8083`，而当前已完成的 Spring Boot 项目运行在 `http://127.0.0.1:8080`。这是刻意保留的分离式脚手架，不要把 `practice-web` 当成已经迁移完成的业务前端，也不要为了它随意改现有后端业务逻辑。

## 2. 后端与成品前端

### 页面（由 Spring Boot 的 `src/main/resources/static/` 提供）

- `/`：平台首页。
- `/login.html`：学生注册 / 登录。
- `/students.html`：学生登录后的学务台，含真实名册、统计、导出、修改、删除与紧凑密度。
- `/admin.html`：管理员登录后的管理控制台，含总览、档案检索、新增、编辑、重置密码、删除和学情洞察。

视觉为暖纸色 + 墨色 + 少量赭石与绿色状态点。优化层是 `assets/refine.css`、`assets/refine.js`，后加载，不改原接口。

兼容键名必须保留，不要因改名而重命名：

- `sessionStorage["zhiyu.profile"]`
- `localStorage["zhiyu.density"]`

### 名册接口与权限

| 操作 | 方法 / 路径 | 谁可以调用 | 请求 / 响应 |
| --- | --- | --- | --- |
| 学生看名册 | `GET /api/students` | 学生会话 | `{code,msg,data}` |
| 管理员看名册 | `GET /api/admin/students` | 管理员 | 同上 |
| 修改学籍 | `PUT /api/admin/students/{id}` | `STUDENT`、`ADMIN` | JSON `{studentNo,name,gender,classId,phone,score}`；`id` 只在路径；成功 HTTP 200、code 200 |
| 删除学籍 | `DELETE /api/admin/students/{id}` | `STUDENT`、`ADMIN` | 无请求体；成功 HTTP 200、code 200 |
| 管理员新增 | `POST /api/admin/students` | 仅 `ADMIN` | 前端按 HTTP 201、body code 200 处理 |
| 重置密码 | `PUT /api/admin/students/{id}/password` | 仅 `ADMIN` | JSON 只有 `password`；学生 `students.html` 不调用 |

权限实现在 `src/main/java/com/practice/platform/config/InterceptorSecurityConfig.java`。仅放行单段 `{id}` 的 `PUT` / `DELETE` 给 `STUDENT` 与 `ADMIN`；其余 `/api/admin/**` 仍仅 `ADMIN`；`/api/students/**` 仅 `STUDENT`。匿名写为 401，跨角色为 403。

已知业务边界：普通学生可以修改或删除名册中的任意学生，包括本人；后端目前没有按 `studentId == 当前用户` 的归属校验。这是为了让学生端新增按钮真实可用而做的最小权限对齐。修改普通学籍资料不会清空密码哈希。若以后要收紧权限，需要改后端授权模型，而不是仅隐藏前端按钮。

### 数据与启动

- MySQL 8，库名 `practice_lab`，默认连接在 `src/main/resources/application.yml`。
- 当前本地演示数据库账号：`root` / `041700`（已存在于配置文件，仅本地练习环境）。
- 管理员既负责管理端登录，也用于 HTTP Basic。用启动环境变量提供内存账号：

```powershell
$env:SPRING_SECURITY_USER_NAME = "admin"
$env:SPRING_SECURITY_USER_PASSWORD = "<管理员本地口令>"
New-Item -ItemType Directory -Force target\run-tmp
& "<JDK17>\bin\java.exe" "-Djava.io.tmpdir=target\run-tmp" "-Dfile.encoding=UTF-8" -jar target\practice-server-0.0.1-SNAPSHOT.jar
```

- 当前会话管理员本地口令是 `04170000`，仅用于接手验证；不要把演示口令带到公开部署。
- JAR 与环境依赖被排除在交接 zip 之外；先按根目录 `README.md` 构建。当前环境为 JDK 17、Maven，Node 24 / npm 11，Python 3.12 + Playwright + 系统 Chrome。
- 基线名册是 3 条（张三、李四、第三条为已设密码的演示学生）。集成/浏览器验收用过的临时账号都已清理。后续测试请自行随后端提供的安全删除方式清理临时数据，不要清空原始名册。

### 已做验证

- `mvn clean package` 成功：8 项后端/集成测试通过，最终 JAR 使用优化后的源码重新打包。
- 最终成品服务启动在 `http://127.0.0.1:8080`，学生端与管理端真实使用同一个 MySQL。
- `scripts/refined_e2e.py`：67/67 通过，包含真实学生会话修改、删除和管理员新增、编辑、重置密码、删除回归，以及权限/响应式/控制台错误断言；finally 清理临时账号。
- 验证记录随包放在 `verification/refined-e2e-report.json`，17 张关键截图在 `verification/refined-shots/`（旧 README 中所写的 `target/inspiration/` 是原工作区的生成位置，zip 里等价证据放到了 `verification/`）。

## 3. practice-web（新的空 Vue 3 全家桶）

详见 `practice-web/README.md`。要点：

```powershell
cd practice-web
npm install
npm run dev        # http://127.0.0.1:5173
npm run type-check
npm run build      # dist/
```

- 依赖：Vue 3.5、TypeScript 5.9、Vite 8.4、Vue Router 5、Pinia 4、Element Plus 2、Axios 1、Element Plus Icons；`package-lock.json` 已随包。
- `vite.config.ts` 中 `/api` 原样转发到 `VITE_API_PROXY_TARGET`，默认 `http://127.0.0.1:8083`，`changeOrigin: true`、支持 ws，不重写路径，浏览器侧无需 CORS。
- `.env.development` 设 `VITE_API_BASE_URL=/api`、`VITE_API_PROXY_TARGET=http://127.0.0.1:8083`。可用 `.env.local` 覆盖，不要提交本机私有信息。
- 统一请求：`src/utils/request.ts`。Axios 实例默认 `/api`、15s 超时、`withCredentials: true`；令牌键 `practice.access_token`（请求前加 Bearer）；`{code,msg,data}` 中 `code=200` 自动返回 `data`，业务非 200 或 HTTP/网络错误归一为 `ApiError`；401 清理令牌并派发 `practice:unauthorized`，不强制跳路由；Blob/ArrayBuffer 直接返回。`http.get/post/put/patch/delete` 与泛型 `request<T>()` 位于 `src/utils/request.ts`，`src/api/index.ts` 是业务接口公共出口。
- 目录：`src/router/index.ts`（一个首页 + 兜底重定向）、`src/stores/`（Pinia 根实例与最小 app store）、`src/views/HomeView.vue`（暖纸色占位欢迎页）、`src/styles/main.css`、`public/favicon.svg`。
- 这是空脚手架，没有真实的登录、名册、课程等业务模块；需要后续在 `src/api/`、`src/views/`、`src/router/` 中实现。
- 接入参考（现有后端是会话 Cookie，不是 Bearer）：以后做登录时，应保留 `withCredentials: true` 并让 `/api/auth/**` 等真实路径经 Vite 代理；代理默认指向 8083，但当前成品后端是 8080。如果要把新前端接到现有后端，优先在 `practice-web/.env.local` 设 `VITE_API_PROXY_TARGET=http://127.0.0.1:8080`，并核对后端 CORS/同源、会话 Cookie、登录响应结构；是否迁移原生前端是新任务，目前未迁移。

### practice-web 验证

- `npm install` 成功，144 个包，锁文件在包内。
- `npm run build` 成功：先 `vue-tsc --noEmit`，再 Vite 生产构建。因 Element Plus 有意全量引入，主 JS 约 1.02MB（gzip 332KB），Vite 有 chunk >500KB 提示；如需优化可后续改按需自动引入，目前不影响运行。
- 真实 Chrome：标题「首页 · 智慧教育平台」、暖纸色主题、Element Plus 中文消息可用、未知路由回 history 首页、无控制台/HTTP/资源错误。
- 8083 代理用临时 Node 回显上游验证过：GET/POST、查询参数、JSON body、Authorization 和 Host 改写均通；Axios 封装成功解包 code=200、非200 抛 `ApiError`、令牌保存清除逻辑均验证。临时 mock 已删除并释放 8083。
- 截图在 `verification/practice-web-starter.png`。

## 4. 接手后优先注意

1. 不要覆盖或回退已完成的管理员/学生成品前端；改前端前保留中文编码 UTF-8。
2. 不要把 `preview/`、README、`node_modules`、`dist`、`target`、`.idea`、`.git` 等放进 Spring Boot 的 static。
3. 不要把旧品牌 `知屿学务` 加回用户可见文案；`zhiyu.profile`、`zhiyu.density` 只能原样保留。
4. 先在 8080 启后端，再跑浏览器回归；登录失败可能 HTTP 200 但 body code!=200，要同时检查业务码。管理员 anonymous probe/login 的预期 401/403 不应误判为回归。
5. `practice-web` 与成品静态前端目前是两套独立代码，不共享构建流程；没有要求前不要大改后端业务逻辑或数据库结构。

## 5. 交接包内容与排除项

包内是活动源码、配置、锁文件、文档、备份快照与验证证据。排除了：

- 根 `.git/`、`.idea/`、`.codeartsdoer/`、`target/`（仅取验证证据放 `verification/`）
- `practice-web/node_modules/`、`practice-web/dist/`
- 本机 IDE/编辑器临时文件、日志、操作系统缓存

因此解压后需要在后端根目录执行 Maven 构建，在 `practice-web/` 执行 `npm install`；两者都属于标准可复现步骤。压缩包为源码交接包，不含运行中的进程、系统 MySQL 数据目录或浏览器登录状态。
