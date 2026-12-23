# practice-web

基于 Vue 3 + TypeScript + Vite 的前端空项目，已接入 Vue Router、Pinia、Element Plus 与统一封装的 Axios，不含具体业务模块。

## 技术栈

- Vue 3、TypeScript、Vite
- Vue Router（history 模式）
- Pinia（含一个最小应用状态 store）
- Element Plus（全量组件、中文语言包）
- Axios（统一实例、拦截器、类型化请求方法）

## 启动

```powershell
npm install
npm run dev
```

开发地址为 <http://127.0.0.1:5173>。常用命令：

```powershell
npm run type-check   # vue-tsc 类型检查
npm run build        # 类型检查 + 生产构建到 dist/
npm run preview      # 本地预览生产构建，4173 端口
```

## 开发代理

[vite.config.ts](vite.config.ts) 将 `/api` 原样代理到 `.env.development` 中的 `VITE_API_PROXY_TARGET`，默认 `http://127.0.0.1:8083`：

```text
浏览器请求 http://127.0.0.1:5173/api/auth/login
→ Vite 代理 http://127.0.0.1:8083/api/auth/login
```

`changeOrigin: true` 会把上游请求的 `Host` 改为 8083 后端地址；浏览器侧不直接访问 8083，所以开发时不涉及浏览器跨域，也不需要后端配置 CORS。后端地址变更时只需修改 `.env.development`，或在启动时设置环境变量 `VITE_API_PROXY_TARGET`。

`.env.production` 的 `VITE_API_BASE_URL=/api` 表示生产环境走部署在 web 服务器 / 网关上的同源 API；也可替换成实际 API 根地址。`.env.local` 和 `.env.*.local` 已被 `.gitignore` 忽略，可用于本机覆盖。

## 统一请求层

封装位于 [src/utils/request.ts](src/utils/request.ts)，[src/api/index.ts](src/api/index.ts) 是业务接口的公共出口。业务模块只使用 `@/api`，不单独创建 Axios 实例。

```ts
import { http } from '@/api'

interface Health {
  status: string
}

// GET /api/health → 自动带上开发代理与基础路径
const health = await http.get<Health>('/health')

// 后端统一响应 { code, msg, data }：code=200 时自动返回 data
// 非 200、HTTP 错误或网络错误会统一抛出 ApiError
const roster = await http.post<Roster>('/courses/list', { page: 1 })
```

已内置：

- `baseURL` 默认 `/api`、15 秒超时、`withCredentials: true`；
- 请求前自动附加本地令牌 `Authorization: Bearer …`（`tokenStorage` 可读写或清除）；
- 业务响应 `{ code, msg, data }`：`code=200` 自动解包，非 200 抛出 `ApiError`；
- HTTP/网络/超时错误归一化为 `ApiError`，保留 `code`、`status`、`data` 及原始 `cause`；
- `401` 清理本地令牌并派发 `window` 事件 `practice:unauthorized`；不强制跳转，由业务路由决定后续行为；
- Blob / ArrayBuffer 下载响应直接返回，不按 JSON 包装处理；
- `http.get/post/put/patch/delete` 与通用 `request<T>()`；可用 `service` 访问原始 Axios 实例。

## 目录

```text
practice-web/
├─ index.html
├─ vite.config.ts             # 插件、别名、开发代理、预览服务
├─ tsconfig.json
├─ .env.development           # /api、8083 代理目标
├─ .env.production
├─ src/
│  ├─ main.ts                 # Vue / Router / Pinia / Element Plus 入口
│  ├─ App.vue
│  ├─ router/index.ts         # 路由与页面标题
│  ├─ stores/                 # Pinia 根实例与最小状态
│  ├─ utils/request.ts        # Axios 统一封装
│  ├─ api/index.ts            # 业务 API 公共出口
│  ├─ styles/main.css         # 基础样式与 Element Plus 主题变量
│  └─ views/HomeView.vue      # 空项目欢迎占位页
└─ dist/                      # npm run build 生成，不提交
```
