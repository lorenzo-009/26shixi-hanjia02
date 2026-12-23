# 智慧教育平台

> **AI 交接请先读 [HANDOFF.md](HANDOFF.md)**：其中说明了成品 Spring Boot 项目、空脚手架 `practice-web/`、当前端口差异、权限边界与验证证据的位置。

Spring Boot 3 + MyBatis + MySQL 的学生学籍与成绩练习项目。前端是同源原生 HTML/CSS/JavaScript，无独立前端构建步骤。

## 页面

| 地址 | 用途 |
| --- | --- |
| `/`（`index.html`） | 平台首页，展示名册、成绩与账号能力 |
| `/login.html` | 学生注册 / 登录 |
| `/students.html` | 学生登录后的学务台：名册、统计、修改与删除 |
| `/admin.html` | 管理员登录后的管理控制台：总览、档案维护、学情画像 |

界面采用暖纸色、墨色与赭石点缀，最后加载的 `assets/refine.css`、`assets/refine.js` 只做视觉与交互增强，不改接口约定。

`zhiyu.profile`（沿用原 `sessionStorage` 键）与 `zhiyu.density`（`localStorage`）是兼容保留的存储键名，不应因产品名称改成「智慧教育平台」而重命名。

## 本地运行

需要 JDK 17、Maven、MySQL；默认数据库连接在 `src/main/resources/application.yml`。

```powershell
$env:SPRING_SECURITY_USER_NAME = "admin"
$env:SPRING_SECURITY_USER_PASSWORD = "<管理员口令>"
New-Item -ItemType Directory -Force target\run-tmp
& "<JDK17>\bin\java.exe" "-Djava.io.tmpdir=target\run-tmp" "-Dfile.encoding=UTF-8" -jar target\practice-server-0.0.1-SNAPSHOT.jar
```

`SPRING_SECURITY_USER_NAME` / `SPRING_SECURITY_USER_PASSWORD` 是管理员登录与 HTTP Basic 共用的内存账号配置；学生账号来自 MySQL。

## 名册写接口与权限

后端真实接口（均为同源 Cookie / HTTP Basic 保护的写操作）：

| 操作 | 方法与路径 | 权限 | 请求体 | 成功语义 |
| --- | --- | --- | --- | --- |
| 学生修改名册 | `PUT /api/admin/students/{id}` | `STUDENT` 或 `ADMIN` | `{studentNo, name, gender, classId, phone, score}`；`id` 只在路径中 | HTTP 200，`{code:200, msg, data}` |
| 学生删除名册 | `DELETE /api/admin/students/{id}` | `STUDENT` 或 `ADMIN` | 无请求体；`id` 只在路径中 | HTTP 200，`{code:200, msg, data}` |

学生的 `students.html` 使用以上真实 REST 约定。为允许该页对现有 PUT / DELETE 写入口操作，`platform/config/InterceptorSecurityConfig.java` 只放行这两项、只允许 `ADMIN` / `STUDENT`、只匹配单段 `{id}`：

- 管理员列表、单项读取、新增建档（`POST /api/admin/students`）、重置密码（`PUT /api/admin/students/{id}/password`）仍仅 `ADMIN` 可用。
- 未登录访问写入口返回 401；学生会话访问上述管理员专用接口返回 403。
- `GET /api/students/**` 仅学生角色可用，管理员会话返回 403；两个角色使用各自独立的登录流程。
- 修改普通学籍资料不会更新或清空已有密码哈希；密码重置仍是管理员专用功能。

## 验证

```powershell
& "<Maven>\bin\mvn.cmd" -B clean package
& "<Python312>\python.exe" scripts\refined_e2e.py
```

第二条需要应用已在 `http://127.0.0.1:8080` 运行，并设置同一管理员环境变量（默认值见脚本）；它使用真实 Chrome、真实学生会话、真实数据库，临时账号在 `finally` 中清理。

- 后端/集成测试：`AuthFlowIntegrationTests`、`ContextLoadTests`、`AdminManagementIntegrationTests`，共 8 项。
- 浏览器验收：报告 `target/inspiration/refined-e2e-report.json`，关键截图 `target/inspiration/refined-shots/`。

## 优化包整合记录

2026-12-23 已将外部优化包中的 `static/` 前端覆盖到本项目的 `src/main/resources/static/`；其中 `README.md`、`preview/` 未放入静态资源。覆盖前的活动前端备份在 `backup/static-before-refine-20261223-0937/`，包内旧文件与校验清单可在 `backup/refine-validation-drafts/` 查看。

整合后的生产前端经 `mvn clean package` 从源码重新打包到可执行 JAR；目前活动服务使用该 JAR。
