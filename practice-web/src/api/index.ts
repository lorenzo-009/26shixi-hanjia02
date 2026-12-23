/**
 * 业务接口按领域拆分后放在 src/api 下，例如 users.ts、courses.ts。
 * 这里统一导出请求工具，业务模块只依赖 @/api，不直接依赖 axios。
 */
export { http, request, ApiError, tokenStorage } from '@/utils/request'
export type { ApiResponse } from '@/utils/request'

// 示例（后端就绪后取消注释并拆到独立模块）：
// export const getProfile = () => http.get<UserProfile>('/users/profile')
