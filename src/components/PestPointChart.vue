<script setup>
import { computed } from 'vue'

// 한 모형의 지점 예측값 시계열(SVC32) 꺾은선 그래프. 값이 어느 위험 단계 구간에 있는지 보이도록
// 단계 구간(bands)을 옅은 색 띠로 깐다. points: [{ t: 'YYYYMMDDHH', v: number }], 시간순.
const props = defineProps({
  points: { type: Array, default: () => [] },
  bands: { type: Array, default: () => [] },
  name: { type: String, default: '' },
})

const W = 320
const H = 110
const PAD = { l: 8, r: 8, t: 8, b: 20 }

const view = computed(() => {
  const pts = props.points
  if (pts.length < 2) return null
  const values = pts.map((p) => p.v)
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (hi === lo) { hi += 1; lo -= 1 }
  const pad = (hi - lo) * 0.08
  lo -= pad
  hi += pad
  const x = (i) => PAD.l + (i / (pts.length - 1)) * (W - PAD.l - PAD.r)
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  // 그래프 범위와 겹치는 단계 구간만, 범위 안으로 잘라서 그린다.
  const bandRects = props.bands
    .filter((b) => b.max > lo && b.min < hi)
    .map((b) => {
      const top = y(Math.min(b.max, hi))
      const bottom = y(Math.max(b.min, lo))
      return { name: b.name, color: b.color, y: top, h: Math.max(bottom - top, 0) }
    })
  const last = pts[pts.length - 1]
  return { line, bandRects, last, lastX: x(pts.length - 1), lastY: y(last.v), lo, hi }
})

function fmtDay(t) {
  // YYYYMMDDHH → M/D
  return `${Number(t.slice(4, 6))}/${Number(t.slice(6, 8))}`
}

function fmtValue(v) {
  return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)
}

const first = computed(() => props.points[0])
const lastPoint = computed(() => props.points[props.points.length - 1])
</script>

<template>
  <div class="point-chart">
    <svg
      v-if="view"
      :viewBox="`0 0 ${W} ${H}`"
      role="img"
      :aria-label="`${name} 최근 예측값 추이, 마지막 값 ${fmtValue(view.last.v)}`"
    >
      <rect
        v-for="b in view.bandRects"
        :key="b.name + b.y"
        :x="PAD.l"
        :y="b.y"
        :width="W - PAD.l - PAD.r"
        :height="b.h"
        :fill="b.color"
        fill-opacity="0.18"
      />
      <polyline :points="view.line" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      <circle :cx="view.lastX" :cy="view.lastY" r="3" fill="currentColor" />
      <text :x="PAD.l" :y="H - 5" class="axis">{{ fmtDay(first.t) }}</text>
      <text :x="W - PAD.r" :y="H - 5" class="axis" text-anchor="end">{{ fmtDay(lastPoint.t) }}</text>
    </svg>
    <p v-if="view" class="muted text-sm point-caption">
      지점 예측값 {{ fmtValue(view.last.v) }}
      <template v-if="view.bandRects.length">
        · 단계 구간:
        <span v-for="b in view.bandRects" :key="b.name" class="band-key">
          <i :style="{ background: b.color }"></i>{{ b.name }}
        </span>
      </template>
    </p>
    <p v-else class="muted text-sm">최근 {{ 30 }}일 동안 이 지점의 예측값이 없습니다(정보제공기간이 아니거나 아직 계산 전).</p>
  </div>
</template>

<style scoped>
.point-chart { margin-top: 0.5rem; color: var(--text, inherit); }
svg { display: block; width: 100%; max-width: 420px; height: auto; }
.axis { font-size: 9px; fill: var(--muted); }
.point-caption { margin: 0.15rem 0 0; }
.band-key { display: inline-flex; align-items: center; gap: 0.2rem; margin-right: 0.5rem; }
.band-key i { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 2px; opacity: 0.7; }
</style>
