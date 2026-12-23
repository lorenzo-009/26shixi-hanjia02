# 知屿学务 · 原创管理控制台

## 设计与参考边界

- 学习参考站点 `http://39.106.76.20:8080/` 的门户叙事，以及其公开管理入口 `/admin/login` 的**信息架构**：独立管理员入口、侧栏导航、顶栏状态、指标卡片、名册表格与表单操作。
- 参考登录页本身是一张蓝色居中卡片；知屿管理端没有照搬它的配色、素材、文案或页面骨架，而是延续原创的暖纸色、深松绿、琥珀橙与衬线大标题。
- 管理端图标均为自有内联 SVG；不引入外部 UI 框架、CDN、字体、图片或构建依赖，静态资源直接随 Spring Boot JAR 发布。

## 入口与界面

| 入口 | 桌面端 | 移动端 | 说明 |
| --- | --- | --- | --- |
| `/admin.html` | 深绿品牌叙事区 + 暖白登录表单 | 品牌区自然叠放，表单单列 | 管理员与学生入口分开，支持空值校验、密码显隐、错误/退出/过期提示 |
| `#/overview` 学务总览 | 左侧深绿导航 + 暖白工作区 | 顶部横向三段导航 + 单列卡片 | 四项指标、成绩分布、班级晴雨表、最近入档，全部来自同一份真实名册 |
| `#/students` 学生档案 | 实时名册、四维筛选、桌面表格 | 单列筛选 + 学生卡片 | 录入、编辑、重置密码、删除、分页、CSV 导出与失败保留快照 |
| `#/insights` 学情洞察 | 圆环画像、分段、班级对照、关怀名单 | 卡片、图表与名单依次堆叠 | 区分“暂无成绩”和“0 分”，统计口径注明在界面中 |

### 真实功能

- **登录与会话**：`POST /api/admin/auth/login` 建立独立管理员 Session；启动时核验 `/api/admin/auth/me`，退出时调用 `/api/admin/auth/logout` 并清空页面状态。管理员身份与学生身份互不复用。
- **学务总览**：在册人数、覆盖班级、平均分、待关注同学随数据库实时更新；成绩分布五档为“优秀 / 良好 / 合格 / 待提升 / 暂无成绩”。缺考不计入均分和待关注；有效 `0` 分保留并归入待提升。最近入档按记录倒序展示。
- **学生档案**：搜索姓名、学号或手机号；按班级、性别、成绩档筛选；按录入顺序或成绩排序；支持重置筛选、页码切换和空态。筛选后的列表 CSV 才可导出。
- **录入**：学号、姓名、性别、班级为必填；电话、成绩、初始密码可选。字段级错误就地提示并把焦点移到首个问题；初始密码默认脱敏、可切换显隐。提交 `POST /api/admin/students`，成功返回 `201`，新记录立即进入名册和统计。
- **编辑**：`PUT /api/admin/students/{id}` 修改学籍资料。编辑表单不显示密码输入，只提示保留已有密码状态，避免普通资料修改误清密码。
- **重置密码**：独立确认模态框展示姓名、学号、班级；校验 8–64 位及两次输入一致后调用密码重置接口。旧密码立即失效，新密码可真实登录学生门户。
- **删除**：展示待删除学生身份并二次确认；`Escape` 或取消不会删除。确认后 `DELETE /api/admin/students/{id}`，页面、后端与学生登录能力同步失效。
- **同步与降级**：手动刷新禁用缓存；503 等请求失败时保留上次成功快照并显示明确提示，恢复后重新同步，不会把网络故障误报为空名册。
- **可访问性**：语义地标与原生按钮/表单/对话框、可见焦点、`aria-invalid`、`aria-live`、可读状态文本、`Escape` 关闭模态框、移动端点击区域与减少动态偏好。动态内容用文本节点写入 DOM。

## 真实后端适配

| 功能 | 接口 | 返回/约定 |
| --- | --- | --- |
| 当前管理员 | `GET /api/admin/auth/me` | `Result<AdminSessionVO>`，角色必须为 `ADMIN`；未登录 `401`，学生会话 `403` |
| 管理员登录/退出 | `POST /api/admin/auth/login`、`POST /api/admin/auth/logout` | JSON 同源会话；错误凭据 `401` + 统一 Result |
| 读取名册 | `GET /api/admin/students` | 真实 `List<StudentVO>`；每行仅 `id, studentNo, name, gender, classId, phone, score, hasPassword` |
| 新增/修改/删除 | `POST /api/admin/students`、`PUT`、`DELETE /api/admin/students/{id}` | 成功状态 `200/200/201` 与统一 Result；重复学号/手机号等给出后端业务信息 |
| 重置学生密码 | `PUT /api/admin/students/{id}/password` | BCrypt 更新，不回传哈希或明文 |
| 验证学生凭据 | `POST /api/auth/login` | 学生业务失败可能是 HTTP `200` + `code != 200`，客户端同时检查信封 code 与 data，而非只看 HTTP 状态 |

管理端不对接口地址做客户端伪造：请求同源 `/api/...`，由 Spring Security 在服务端校验角色。学生名册 VO 不返回哈希；新建接口的初始密码不回显；数据库密码只保存 BCrypt。

## 实现位置

- 页面：`src/main/resources/static/admin.html`
- 样式：`src/main/resources/static/assets/admin.css`
- 交互：`src/main/resources/static/assets/admin.js`
- 管理员会话与档案写接口：`src/main/java/com/practice/platform/controller/admin/`、`service/`、`dto/`、`vo/`
- 后端测试：`src/test/java/com/practice/AdminManagementIntegrationTests.java`
- 真实浏览器验收：`target/inspiration/admin_e2e.py`
- 视觉回归脚本：`target/inspiration/admin_visual_check.py`

## 验收结果

- **后端测试**：`mvn test` 共 `7` 项通过、`0` 失败：管理员真实 MySQL 事务集成 `3` 项、登录注册集成 `3` 项、应用上下文 `1` 项。管理员写测试都带事务回滚。
- **管理员真实浏览器验收**：Chrome + Playwright 对最终打包运行的 JAR 完成 `59` 项检查，全部通过。覆盖未登录守卫、登录校验、真实指标、录入/编辑/重置密码/删除、旧密码/旧会话失效、CSV、分页、503 保留快照与恢复、管理员/学生角色隔离、基线数据不变、无未捕获脚本错误。
  - 只出现一条首次未登录会话探测的预期 `401`；另有一次测试主动注入的预期 `503`，用于验证错误降级。其余网络响应均正常。
  - 所有启用的临时档案均由脚本清理；验收前后数据库均保留原有 `3` 条基线记录，没有覆盖用户已注册档案。
- **学生端回归**：同一 JAR 上执行 `target/inspiration/e2e_frontend.py`，`14` 项全部通过。
- **响应式实测**：1440×1000 桌面、820×1100 平板、390×844 移动与 320×720 窄屏逐档检查，无文档级横向溢出。

### 实拍截图

- 登录页：[桌面端](target/inspiration/admin-shots/login-desktop.png) · [移动端](target/inspiration/admin-shots/login-mobile.png)
- 学务总览：[桌面端](target/inspiration/admin-shots/overview-desktop.png) · [移动端](target/inspiration/admin-shots/overview-mobile.png)
- 学生档案：[桌面端](target/inspiration/admin-shots/students-desktop.png) · [移动端](target/inspiration/admin-shots/students-mobile.png)
- 学情洞察：[桌面端](target/inspiration/admin-shots/insights-desktop.png) · [移动端](target/inspiration/admin-shots/insights-mobile.png)
- 操作表单：[录入](target/inspiration/admin-shots/editor-filled-desktop.png) · [重置密码](target/inspiration/admin-shots/reset-filled-desktop.png) · [删除确认](target/inspiration/admin-shots/delete-confirm-desktop.png)

## 启动与安全说明

- 管理员凭据由 Spring Boot 的 `SPRING_SECURITY_USER_NAME`、`SPRING_SECURITY_USER_PASSWORD` 在运行环境注入；数据库配置来自 `application.yml`。本次实例已按用户指定的管理员凭据启动。
- 会话 Cookie 为 `HttpOnly`、`SameSite=Strict`；CSRF 关闭是本练习项目基于同源会话的既定配置。生产部署应启用 HTTPS、外部化全部密钥并根据部署环境评估 CSRF 防护和登录限流。
- 当前是单管理员配置与学生学习门户，不包含多管理员 RBAC、文件上传、审计日志或学生自助改密；这些不伪装成已实现功能。
