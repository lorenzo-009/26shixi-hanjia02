# 实践实验室 · Apifox 接口验证

## 交付文件

- `practice-lab.apifox-cli.json`：可由 Apifox 官方 CLI 直接读取并执行的原生本地测试集合，包含 3 个步骤和 6 项脚本断言。集合只保存 `{{studentUser}}`、`{{studentPass}}`、`{{wrongPassword}}` 占位符。
- `practice-lab-apifox-cli-report.json`：Apifox 官方 CLI 导出的 JSON 报告，已把 `options.envVar` 中的演示凭据替换为 `<redacted>`，请求统计和断言统计保持不变。
- `practice-lab.openapi.json`：已导入 Apifox 桌面端的 OpenAPI 描述文件，也可用于其他环境导入。
- `evidence/apifox-gui-students-response.webp`：Apifox 桌面端实际发送请求后的成功界面截图。

## Apifox 桌面端操作与结果

2026-12-22，通过 Apifox 桌面端完成以下操作：

1. 在「个人团队」中使用「导入项目」上传 `practice-lab.openapi.json`，选择「以可视化界面维护接口」。
2. 创建项目「实践实验室 · 学生查询接口」。导入成功，新增接口 1 个、数据模型 1 个、环境 1 个、鉴权组件 1 个，原项目未改动。
3. 在项目中选择「本地 Spring Boot 服务」环境，打开 `GET /api/admin/students`，在「调试 → Auth」选择内置 `Basic Auth`，填入上一任务创建的本地演示账号。
4. 点击「发送」。Apifox 页面显示 **HTTP 200、170 ms、553 B、校验响应 200 通过**，返回 JSON 包含张三和李四两条学生记录：`id` 为 1、2，`studentNo` 为 `20261222001`、`20261222002`，成绩为 92.5、88.0。
5. 点击「保存」，界面提示已保存。

本次桌面端实测使用本地演示数据与本地演示账号。为方便在项目中直接复测，该调试接口的 `Auth` 已保存演示凭据；对外分享 Apifox 项目或截图前请注意处理。截图已切到 `Params` 页，不显示密码。

## Apifox CLI 验证结果

另使用 Apifox CLI 2.2.12 对正在运行的 `http://127.0.0.1:8080` 实际发出三组请求：

| 测试用例 | HTTP 状态 | 验证结果 |
| --- | --- | --- |
| 01 不带认证信息查询 | 401 Unauthorized | 通过，返回 `WWW-Authenticate: Basic` 质询 |
| 02 使用错误密码查询 | 401 Unauthorized | 通过，返回 `WWW-Authenticate: Basic` 质询 |
| 03 使用正确演示凭据查询 | 200 OK，`application/json` | 通过，返回张三、李四共两条学生记录，字段值符合数据库预期 |

官方 CLI 统计：循环 1 次，HTTP 请求 3 次，成功 3 次、失败 0 次；脚本断言 6 项，全部通过；`failures` 为空，`error` 为 `null`。

这些请求由 Apifox 官方 CLI 本地运行器发出，与上述桌面端界面实测为两次独立验证。

## 重跑方法

先启动 `12.21text` 后端并确认 8080 端口可用，在项目根目录执行。以下命令使用占位凭据，请通过环境变量传入符合你本地数据库的测试账号；错误密码应为不符合正确密码的测试值。

```powershell
$cli = 'C:\path\to\apifox-cli\bin\cli.js'

& node $cli run .\apifox\practice-lab.apifox-cli.json `
  -r cli,json --out-dir .\target\apifox-run --out-file result --color off `
  --env-var 'studentUser=YOUR_TEST_USER' `
  --env-var 'studentPass=YOUR_TEST_PASSWORD' `
  --env-var 'wrongPassword=WRONG_TEST_VALUE'
```

CLI 的控制台回显会包含展开后的 URL，原始报告也可能包含传入的变量值；对外分享前请脱敏。交付的 JSON 报告已经处理。
