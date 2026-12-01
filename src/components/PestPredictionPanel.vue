<script setup>
import { ref, onMounted } from 'vue'
import {
  getPrediction, normalizePrediction, getPredictionFromCache,
  getPointSeries, getPointSeriesFromCache,
} from '../services/ncpms.js'
import { useLocaleStore } from '../stores/localeStore'
import { useFarmsStore } from '../stores/farmsStore.js'
import { withCache } from '../services/cache.js'
import CacheStatusBanner from './CacheStatusBanner.vue'
import PestPointChart from './PestPointChart.vue'

const localeStore = useLocaleStore()
const farmsStore = useFarmsStore()

const loading = ref(false)
const error = ref('')
const cacheInfo = ref(null) // { error, fetchedAt } | null

const predItems = ref([])
// 모형 코드 → 지점 예측값 시계열(SVC32). 예측 목록과 같은 방식으로 캐시·공유된다('pest:point').
const pointData = ref(null) // { address, sDate, eDate, series } | null

function loadCachedPrediction() {
  cacheInfo.value = null
  const cached = getPredictionFromCache()
  if (cached) {
    predItems.value = normalizePrediction(cached.result)
    cacheInfo.value = { error: null, fetchedAt: cached.fetchedAt }
  } else {
    predItems.value = []
  }
  pointData.value = getPointSeriesFromCache()?.result ?? null
}

async function fetchPrediction() {
  loading.value = true
  error.value = ''
  try {
    const { result, fromCache, fetchedAt, cacheError } = await withCache(
      'pest:prediction',
      () => getPrediction(),
    )
    predItems.value = normalizePrediction(result)
    cacheInfo.value = { error: fromCache ? cacheError : null, fetchedAt }
    await fetchPoint()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

// 지점 시계열은 부가 정보라서, 실패해도 예측 목록 표시는 그대로 둔다.
async function fetchPoint() {
  try {
    const { result } = await withCache('pest:point', () => getPointSeries(predItems.value))
    pointData.value = result
  } catch (e) {
    console.warn('[PestPredictionPanel] 지점 예측값 조회 실패', e)
  }
}

function riskColor(riskIdx, stageCount) {
  if (riskIdx === 0 || stageCount === 0) return 'var(--muted)'
  const ratio = riskIdx / stageCount
  if (ratio >= 1) return '#e53935'
  if (ratio >= 0.5) return '#f08a24'
  return '#f5c518'
}

onMounted(() => {
  loadCachedPrediction()
})
</script>

<template>
  <div v-if="error" class="pest-error">
    <strong>{{ localeStore.t('pest.apiError') }}</strong>
    <span style="white-space: pre-line;">{{ error }}</span>
  </div>

  <CacheStatusBanner
    :cache-info="cacheInfo"
    :loading="loading"
    :show-refresh="farmsStore.isAdminMode"
    @refresh="fetchPrediction"
  />

  <div v-if="!loading && !predItems.length && !error" class="no-cache-state">
    <p>저장된 예측 데이터가 없습니다.</p>
    <button v-if="farmsStore.isAdminMode" :disabled="loading" @click="fetchPrediction">최신 정보 가져오기</button>
  </div>
  <ul v-if="predItems.length" class="list clean">
    <li v-for="item in predItems" :key="item.code" class="list-item card-like">
      <div class="pred-header">
        <p class="item-title">{{ item.name }}</p>
        <span
          class="pred-badge"
          :style="{ background: riskColor(item.riskIdx, item.stageCount) }"
        >{{ item.currentStage ? item.currentStage.name : '정상' }}</span>
      </div>
      <p v-if="item.currentStage?.desc" class="item-meta" style="margin-top: 0.2rem;">
        {{ item.currentStage.desc }}
      </p>
      <p class="muted text-sm" style="margin-top: 0.3rem;">
        예측기간: {{ item.period }} · 최종갱신: {{ item.lastRun }}
      </p>
      <PestPointChart
        v-if="pointData?.series && item.code in pointData.series"
        :points="pointData.series[item.code]"
        :bands="item.bands"
        :name="item.name"
      />
    </li>
  </ul>

  <p v-if="pointData?.address && predItems.length" class="muted text-sm" style="margin-top: 0.5rem;">
    지점 예측값 기준 위치: {{ pointData.address }} · 조회 기간 {{ pointData.sDate }} ~ {{ pointData.eDate }}
  </p>

  <p v-if="loading" class="muted" style="margin-top: 0.75rem;">
    {{ localeStore.t('pest.loading') }}
  </p>
</template>

<style scoped>
.pred-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.pred-badge {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-weight: 700;
  color: #fff;
  padding: 0.2rem 0.55rem;
  border-radius: 0.4rem;
  white-space: nowrap;
}
</style>
