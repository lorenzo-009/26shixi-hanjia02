import { defineStore } from 'pinia'

interface AppState {
  title: string
  apiBaseURL: string
}

export const useAppStore = defineStore('app', {
  state: (): AppState => ({
    title: import.meta.env.VITE_APP_TITLE || '智慧教育平台',
    apiBaseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  }),
  getters: {
    isReady: (state): boolean => Boolean(state.title && state.apiBaseURL),
  },
})
