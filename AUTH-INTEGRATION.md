# 登录注册模块整合与验收说明

## 已整合内容

原压缩包中的登录注册最小闭环已按现有 Spring Boot 分层结构整合到本项目，原有 `GET /api/admin/students`、`Student` 模型及 Apifox 调试继续可用。

- 新增 `AuthController`、`AuthService`、`LoginDTO`、`RegisterDTO`、`StudentVO` 与统一返回体 `Result<T>`。
- 扩展 `StudentMapper` / `StudentMapper.xml`：按学号查询、按手机号查询、插入学生；`Student` 增加密码字段，并同时通过 `@JsonIgnore` 和 VO 转换避免密码出现在响应中。
- 在 `InterceptorSecurityConfig` 中保留 `GET /api/admin/**` 的认证要求，并修复自定义 BCrypt 编码器与 Spring Boot 默认管理员账号口令不兼容的问题。
- 注册或登录成功后建立 `ROLE_STUDENT` 的 HTTP Session；退出登录使会话失效。
- 以原创「知屿学务」界面重建门户、登录注册与学务台（`static/index.html`、`static/login.html`、`static/students.html`）。登录、注册、退出、学生查询均走同源接口；动态业务文本通过 DOM / `textContent` 写入。
- 没有新增或修改 `pom.xml` 依赖。

## 接口

所有接口都在本机 `8080` 端口。除 `GET /api/admin/students` 外，`/api/auth/**` 使用 JSON 请求体。

| 方法与路径 | 请求内容 | 行为 |
| --- | --- | --- |
| `POST /api/auth/register` | `{"studentNo":"...","phone":"...","password":"..."}` | 校验三项非空、学号唯一、手机号唯一；密码用 BCrypt 哈希保存；创建学生并建立会话，返回脱敏学生信息 |
| `POST /api/auth/login` | `{"phone":"...","password":"..."}` | 用手机号和 BCrypt 校验密码；成功建立新会话，返回脱敏学生信息 |
| `POST /api/auth/logout` | 无 | 使当前会话失效并清理安全上下文 |
| `GET /api/admin/students` | 学生会话 Cookie，或管理员 HTTP Basic | 返回学生列表，每条记录均不含 `password` |

业务响应使用 `Result<T>`：业务成功时 HTTP `200`、`code=200`；输入或业务校验失败时 HTTP `200`、`code=400`、`data=null`、`msg` 给出原因。`GET /api/admin/students` 未认证返回 HTTP `401`。

浏览器入口：首页 `http://127.0.0.1:8080/`，登录与注册 `http://127.0.0.1:8080/login.html`（注册态为 `?mode=register`），登录后的学务台为 `http://127.0.0.1:8080/students.html`。注册时后端为练习表其它必填列写入演示默认值（姓名等于学号、性别 1、班级 1、成绩 0）；前端增加了长度、必填、确认密码与密码质量提示，但后端当前仍以非空、唯一性等既有规则为准，未新增短信验证或业务级手机号/强密码策略。完整前端说明见 [FRONTEND.md](FRONTEND.md)。

## 数据库

使用原有 `practice_lab` 数据源配置。对已建表的数据库已执行 `sql/auth-password-migration.sql`：

```sql
ALTER TABLE t_student
    ADD COLUMN password VARCHAR(100) NULL COMMENT '登录密码（BCrypt 哈希）' AFTER score;
```

新库可直接执行更新后的 `sql/student-demo.sql`，其中已包含 `password` 列。历史演示学生张三、李四没有密码，因此不能直接登录；重新注册的新学生会得到 BCrypt 哈希。验收用的临时学生已清理，当前练习表保留原有两条演示记录及用户自己注册的一条记录，共三条基线数据。

## 启动

在 IntelliJ IDEA 中运行 `PracticeServerApplication`，或使用打包后的可执行 JAR。管理员账号与密码通过 Spring Boot 原生环境变量在运行时注入；当前验收实例已按用户指定的管理员凭据配置，不在文档或仓库中重复记录明文：

```powershell
$env:SPRING_SECURITY_USER_NAME = '<管理员账号>'
$env:SPRING_SECURITY_USER_PASSWORD = '<管理员密码>'
& 'D:\code.java\jdk17\bin\java.exe' '-Djava.io.tmpdir=target\run-tmp' '-Dfile.encoding=UTF-8' -jar 'target\practice-server-0.0.1-SNAPSHOT.jar'
```

管理员账号同时支持同源 JSON 会话登录 `/api/admin/auth/login` 与 HTTP Basic。管理控制台入口为 `/admin.html`；学生门户登录后进入 `/students.html`。Apifox 中已创建的「实践实验室 · 学生查询接口」项目可继续用同源环境 `http://127.0.0.1:8080` 调试学生查询；新增的登录注册和管理员控制台接口尚未另外同步为新的 Apifox 文档定义。

## 验收

### 自动化测试

`src/test/java/com/practice/AuthFlowIntegrationTests.java` 使用真实 MySQL 与 BCrypt 验证：

1. 注册、建立会话、查询学生列表、哈希落库、退出后原会话失效、错误密码拒绝、正确密码重新登录以及新会话访问。
2. 重复学号和重复手机号被拒绝，必填字段校验生效。
3. 管理员接口在无凭据、错误 Basic、正确 Basic 三种情况下的响应，并验证响应中不出现密码字段。

管理员写接口另有 `AdminManagementIntegrationTests` 的 `3` 项真实 MySQL 集成测试；连同 `AuthFlowIntegrationTests` 的 `3` 项和 `PracticeServerApplicationTests` 的 `1` 项，共 `7` 项测试，`0` 失败。集成测试带 `@Transactional` 和 `@Rollback`，测试学生不会留在练习表中，已在测试后查询数据库确认。

### 实际运行验证

- 使用运行中的可执行 JAR 完成注册、登录、退出、旧会话失效、错误凭据、重复注册及管理员 Basic 的真实 HTTP 验证。
- 核对新注册学生的数据库密码列：60 字符 BCrypt 哈希，与明文不同，且与明文匹配。
- 使用 Apifox 桌面端选择「本地 Spring Boot 服务」环境，`GET http://127.0.0.1:8080/api/admin/students` 使用 Basic Auth 实测返回 `HTTP 200`、`553 B`（当时为两条基线记录），并通过响应校验。
- Apifox 实测截图：[学生列表响应](apifox/evidence/apifox-gui-students-response.webp)。

## 边界

当前目标是练习项目中的登录注册闭环与单管理员控制台：使用服务端 Session 与同源页面，保留管理员 Basic 认证以兼容已有调试。管理员控制台的原创界面、真实增删改与重置密码见 [ADMIN.md](ADMIN.md)。正式业务部署仍需配置 HTTPS，并将凭据移出代码仓库；当前范围未引入短信验证、自助找回密码、限流、验证码、完整输入格式策略或多管理员细粒度授权。
