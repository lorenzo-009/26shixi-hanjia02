<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { ElMessage } from 'element-plus'
import { useAppStore } from '@/stores/app'

const appStore = useAppStore()
const { title, apiBaseURL, isReady } = storeToRefs(appStore)

const stack = ['Vue 3', 'Vite', 'TypeScript', 'Vue Router', 'Pinia', 'Element Plus', 'Axios']
const proxyTarget = import.meta.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8083'
const proxyDisplay = import.meta.env.DEV
  ? `开发代理：/api → ${proxyTarget}`
  : '生产环境：由部署层同源转发 /api'

function showReady(): void {
  ElMessage.success('Element Plus 已就绪，可以开始添加业务页面。')
}
</script>

<template>
  <main class="welcome">
    <section class="welcome__panel" aria-labelledby="welcome-title">
      <div class="welcome__heading">
        <p class="eyebrow">PRACTICE WEB · STARTER</p>
        <h1 id="welcome-title">{{ title }}</h1>
        <p class="welcome__lead">
          前端脚手架已就绪。路由、状态管理、UI 组件与统一请求层已经接通，业务页面可以在这里开始生长。
        </p>
      </div>

      <div class="welcome__stack" aria-label="技术栈">
        <el-tag v-for="item in stack" :key="item" effect="plain" round>{{ item }}</el-tag>
      </div>

      <el-divider />

      <el-descriptions :column="1" border class="welcome__meta">
        <el-descriptions-item label="统一请求基础路径">
          <code>{{ apiBaseURL }}</code>
        </el-descriptions-item>
        <el-descriptions-item label="转发规则">
          <code>{{ proxyDisplay }}</code>
        </el-descriptions-item>
        <el-descriptions-item label="请求封装">
          <code>src/utils/request.ts</code>
        </el-descriptions-item>
      </el-descriptions>

      <div class="welcome__actions">
        <el-button type="primary" :disabled="!isReady" @click="showReady">
          Element Plus 已就绪
        </el-button>
        <span>后端位于 8083 时，前端请求直接使用 <code>/api</code> 即可。</span>
      </div>
    </section>
  </main>
</template>

<style scoped>
.welcome {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: clamp(24px, 6vw, 72px);
}

.welcome__panel {
  width: min(720px, 100%);
}

.welcome__heading {
  max-width: 620px;
}

.eyebrow {
  margin: 0 0 18px;
  color: var(--pw-accent);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

h1 {
  margin: 0;
  color: var(--pw-ink);
  font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
  font-size: clamp(42px, 7vw, 72px);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.02em;
}

.welcome__lead {
  max-width: 560px;
  margin: 24px 0 0;
  color: var(--pw-muted);
  font-size: 16px;
  line-height: 1.9;
}

.welcome__stack {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 28px;
}

.welcome__stack :deep(.el-tag) {
  --el-tag-bg-color: rgba(255, 252, 245, 0.72);
  --el-tag-border-color: var(--pw-line);
  --el-tag-text-color: var(--pw-ink);
  font-weight: 500;
}

.welcome__meta {
  margin-top: 4px;
}

.welcome__meta code,
.welcome__actions code {
  color: var(--pw-ink);
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 0.92em;
}

.welcome__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin-top: 28px;
  color: var(--pw-muted);
  font-size: 13px;
  line-height: 1.7;
}

@media (max-width: 520px) {
  .welcome {
    place-items: start center;
  }

  .welcome__lead {
    font-size: 15px;
  }
}
</style>
