import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'

/** 与当前后端一致的统一响应约定。 */
export interface ApiResponse<T = unknown> {
  code: number
  msg?: string
  data: T
}

interface ApiErrorOptions {
  code?: number | string | null
  status?: number
  data?: unknown
  cause?: unknown
}

export class ApiError extends Error {
  readonly code: number | string | null
  readonly status?: number
  readonly data?: unknown

  constructor(message: string, options: ApiErrorOptions = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = options.code ?? null
    this.status = options.status
    this.data = options.data
    if (options.cause !== undefined) {
      this.cause = options.cause
    }
  }
}

const TOKEN_KEY = 'practice.access_token'
const DEFAULT_TIMEOUT = 15_000

function readTimeout(): number {
  const configured = Number(import.meta.env.VITE_API_TIMEOUT)
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_TIMEOUT
}

function isEnvelope(value: unknown): value is ApiResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as { code?: unknown }).code === 'number' &&
    'data' in value
  )
}

function notifyUnauthorized(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY)
    window.dispatchEvent(new CustomEvent('practice:unauthorized'))
  }
}

/** Axios 实例：统一地址、超时、凭据、令牌与错误处理。 */
export const service = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: readTimeout(),
  withCredentials: true,
  headers: { Accept: 'application/json' },
})

service.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

service.interceptors.response.use(
  (response: AxiosResponse) => {
    // 文件下载等二进制响应直接交给调用方。
    const responseType = response.config.responseType
    if (responseType === 'blob' || responseType === 'arraybuffer') {
      return response
    }

    const payload: unknown = response.data
    if (isEnvelope(payload) && payload.code !== 200) {
      if (payload.code === 401) notifyUnauthorized()
      throw new ApiError(payload.msg || '业务请求失败', {
        code: payload.code,
        status: response.status,
        data: payload.data,
      })
    }
    return response
  },
  (error: unknown) => {
    if (axios.isCancel(error)) {
      return Promise.reject(new ApiError('请求已取消', { code: 'ERR_CANCELED', cause: error }))
    }

    if (axios.isAxiosError<unknown>(error)) {
      const axiosError = error as AxiosError<unknown>
      const status = axiosError.response?.status
      const payload = axiosError.response?.data
      const envelope = isEnvelope(payload) ? payload : undefined
      const code = envelope?.code ?? status ?? axiosError.code ?? null
      const message =
        envelope?.msg ||
        (status === 401
          ? '登录状态已失效，请重新登录'
          : status === 403
            ? '当前身份无权访问该功能'
            : status === 502 || status === 503 || status === 504
              ? '后端服务暂不可用，请稍后重试'
              : axiosError.message || '网络请求失败')

      if (status === 401 || code === 401) notifyUnauthorized()
      return Promise.reject(
        new ApiError(message, {
          code,
          status,
          data: envelope?.data,
          cause: axiosError,
        }),
      )
    }

    return Promise.reject(
      error instanceof Error ? error : new ApiError('未知请求错误', { cause: error }),
    )
  },
)

/**
 * 统一请求入口：业务接口直接 `const data = await request<T>({ url, method })`。
 * - 若响应是 {code,msg,data}，code=200 时自动解包返回 data；
 * - 其余普通 JSON 响应原样返回，便于后端渐进迁移。
 */
export async function request<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  const response = await service.request<ApiResponse<T> | T>(config)
  const payload = response.data
  if (isEnvelope(payload)) {
    return payload.data as T
  }
  return payload
}

export const http = {
  request,
  get<T = unknown>(url: string, config?: Omit<AxiosRequestConfig, 'url' | 'method'>): Promise<T> {
    return request<T>({ ...config, url, method: 'GET' })
  },
  post<T = unknown>(
    url: string,
    data?: unknown,
    config?: Omit<AxiosRequestConfig, 'url' | 'method' | 'data'>,
  ): Promise<T> {
    return request<T>({ ...config, url, method: 'POST', data })
  },
  put<T = unknown>(
    url: string,
    data?: unknown,
    config?: Omit<AxiosRequestConfig, 'url' | 'method' | 'data'>,
  ): Promise<T> {
    return request<T>({ ...config, url, method: 'PUT', data })
  },
  patch<T = unknown>(
    url: string,
    data?: unknown,
    config?: Omit<AxiosRequestConfig, 'url' | 'method' | 'data'>,
  ): Promise<T> {
    return request<T>({ ...config, url, method: 'PATCH', data })
  },
  delete<T = unknown>(
    url: string,
    config?: Omit<AxiosRequestConfig, 'url' | 'method'>,
  ): Promise<T> {
    return request<T>({ ...config, url, method: 'DELETE' })
  },
}

export const tokenStorage = {
  key: TOKEN_KEY,
  get: (): string | null =>
    typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null,
  set: (token: string): void => {
    if (typeof window !== 'undefined') localStorage.setItem(TOKEN_KEY, token)
  },
  clear: (): void => {
    if (typeof window !== 'undefined') localStorage.removeItem(TOKEN_KEY)
  },
}

export default request
