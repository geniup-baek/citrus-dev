// NCPMS (국가농작물병해충관리시스템) OpenAPI 서비스
//
// 실제 엔드포인트: http://ncpms.rda.go.kr/npmsAPI/service?serviceCode=SVC0X
// 응답 구조: { "service": { "totalCount": N, "list": [...] } }
// 오류 구조: { "service": { "errorCode": "ERR_XXX", "errorMsg": "..." } }
//
// 이 파일이 사용하는 서비스 코드 (감귤 기준, 각 함수 위 주석에 필수 파라미터가 있다):
//   SVC01 - 병 검색            SVC05 - 병 상세정보
//   SVC02 - 병원체 검색        SVC06 - 병원체 상세정보
//   SVC03 - 해충 검색          SVC07 - 해충 상세정보
//   SVC31 - 병해충예측지도 (감귤 예측 모델 목록 + 현재 위험 단계)
//   SVC51 - 병해충예찰검색 (연도별 예찰 목록)
//   SVC52 - 병해충예찰검색상세 (시도별)
//   SVC53 - 병해충예찰검색상세 (시군구별)
// ※ 예전엔 예측·예찰을 SVC17~SVC25로 보고 "ERR_104(추가 권한 신청 필요)"라고 적어 뒀지만, 실제로
//   예측은 SVC31, 예찰은 SVC51~53을 쓰며 이미 구현돼 있다(SVC17~25는 쓰지 않는다).

import { saveCache, loadCache, pushSharedCache } from './cache.js'

const API_KEY = import.meta.env.VITE_NCPMS_API_KEY
const CROP_NAME = '감귤'
const SIDO_CODE = '50' // 제주특별자치도

const FULL_KEYS = {
  disease: 'pest:diseases:all',
  pathogen: 'pest:pathogens:all',
  insect: 'pest:insects:all',
}

function buildUrl(serviceCode, params = {}) {
  // 개발: Vite 프록시 (/ncpms-api → http://ncpms.rda.go.kr), 로컬 실행에서만 직접 호출 가능
  // 배포본(GitHub Pages 등): 직접 호출 불가. 로컬에서 가져온 전건 캐시를 Firestore로 공유해서 사용한다.
  const base = '/ncpms-api'
  const sp = new URLSearchParams()
  sp.set('apiKey', API_KEY)
  sp.set('serviceCode', serviceCode)
  // serviceType이 명시된 서비스(SVC51 등)는 해당 값 사용, 아니면 resCd=02(JSON) 사용
  if (!params.serviceType) sp.set('resCd', '02')
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') sp.set(k, String(v))
  }
  return `${base}/npmsAPI/service?${sp}`
}

async function ncpmsFetch(serviceCode, params = {}) {
  if (!API_KEY) throw new Error('VITE_NCPMS_API_KEY 환경변수가 설정되지 않았습니다.')
  const res = await fetch(buildUrl(serviceCode, params))
  if (!res.ok) throw new Error(`HTTP ${res.status} – ${res.statusText}`)
  const data = await res.json()
  const svc = data?.service
  if (svc?.errorCode) {
    if (svc.errorCode === 'ERR_104') {
      throw new Error(
        'ERR_104: 해당 서비스에 접근 권한이 없습니다. NCPMS 사이트(ncpms.rda.go.kr)에서 예측·예찰 서비스 권한을 추가 신청해 주세요. (문의: 063-238-1055)',
      )
    }
    throw new Error(`${svc.errorCode}: ${svc.errorMsg ?? '파라미터 오류'}`)
  }
  return data
}

export function normalizeList(data) {
  const svc = data?.service
  if (!svc) return []
  // SVC53: structList가 배열, list는 Java toString 문자열 → structList 우선
  if (Array.isArray(svc.structList)) return svc.structList
  if (Array.isArray(svc.list)) return svc.list
  return []
}

export function totalCount(data) {
  return Number(data?.service?.totalCount ?? 0)
}

// ─── 병해충검색 ──────────────────────────────────────────────
// SVC01: 병 검색 (serviceType=AA003 필수, cropName 또는 sickNameKor 중 1개 이상)
// 응답: sickNameKor, sickNameChn, sickNameEng, thumbImg, oriImg, sickKey
export async function searchDiseases({ page = 1, pageSize = 10 } = {}) {
  return ncpmsFetch('SVC01', {
    serviceType: 'AA003',
    cropName: CROP_NAME,
    displayCount: pageSize,
    startPoint: (page - 1) * pageSize,
  })
}

// SVC05: 병 상세정보 (sickKey 필수)
// 응답: symptoms, preventionMethod, developmentCondition, infectionRoute,
//       biologyPrvnbeMth, chemicalPrvnbeMth, imageList
export async function getDiseaseDetail({ sickKey } = {}) {
  return ncpmsFetch('SVC05', { sickKey })
}

// SVC02: 병원체 검색 (serviceType=AA003 필수, cropName/sickNameKor/virusName 중 1개 이상)
// 응답: virusName, virusGroup, sickNameKor, thumbImg, oriImg, virusKey
export async function searchPathogens({ page = 1, pageSize = 10 } = {}) {
  return ncpmsFetch('SVC02', {
    serviceType: 'AA003',
    cropName: CROP_NAME,
    displayCount: pageSize,
    startPoint: (page - 1) * pageSize,
  })
}

// SVC06: 병원체 상세정보 (virusKey 필수)
// 응답: virusCharacteristic, virusAbbreviation, virusClass, virusSubspecies,
//       virusAuthor, literature, imageList
export async function getPathogenDetail({ virusKey } = {}) {
  return ncpmsFetch('SVC06', { virusKey })
}

// SVC03: 해충 검색 (serviceType=AA003 필수, cropName 또는 insectKorName 중 1개 이상)
// 응답: insectKorName, speciesName, thumbImg, oriImg, insectKey
export async function searchInsects({ page = 1, pageSize = 10 } = {}) {
  return ncpmsFetch('SVC03', {
    serviceType: 'AA003',
    cropName: CROP_NAME,
    displayCount: pageSize,
    startPoint: (page - 1) * pageSize,
  })
}

// SVC07: 해충 상세정보 (insectKey 필수)
// 응답: ecologyInfo, damageInfo, preventMethod, biologyPrvnbeMth, chemicalPrvnbeMth, imageList, enemyInsect
export async function getInsectDetail({ insectKey } = {}) {
  return ncpmsFetch('SVC07', { insectKey })
}


// ─── 전건 로컬 캐시 ──────────────────────────────────────────
// 병·병원체·해충 전체를 localStorage에 저장 (최초 1회)
// API 실패 시 getFromFullPestCache()로 페이지 슬라이싱

async function warmOne(key, fetchFn, force = false) {
  if (!force && loadCache(key)) return
  try {
    const list = normalizeList(await fetchFn())
    saveCache(key, list)
    pushSharedCache(key, list)
  } catch {}
}

// 각 항목 상세를 순차 저장 (이미 캐시된 항목은 스킵)
// type에 따른 key 필드: disease→sickKey, pathogen→virusKey, insect→insectKey
async function warmDetails(type, items) {
  const keyField = { disease: 'sickKey', pathogen: 'virusKey', insect: 'insectKey' }[type]
  const detailFn = {
    disease: id => getDiseaseDetail({ sickKey: id }),
    pathogen: id => getPathogenDetail({ virusKey: id }),
    insect: id => getInsectDetail({ insectKey: id }),
  }[type]
  for (const item of items) {
    const id = item[keyField]
    if (!id) continue
    const cacheKey = `pest:detail:${type}:${id}`
    if (loadCache(cacheKey)) continue
    try {
      const data = await detailFn(id)
      saveCache(cacheKey, data)
      pushSharedCache(cacheKey, data)
    } catch {}
  }
}

export async function warmFullPestCache(force = false) {
  await Promise.all([
    warmOne(FULL_KEYS.disease, () => searchDiseases({ page: 1, pageSize: 999 }), force),
    warmOne(FULL_KEYS.pathogen, () => searchPathogens({ page: 1, pageSize: 999 }), force),
    warmOne(FULL_KEYS.insect, () => searchInsects({ page: 1, pageSize: 999 }), force),
  ])
  // 전건 목록 저장 후 상세도 순차 저장 (이미 캐시된 항목 스킵)
  for (const type of ['disease', 'pathogen', 'insect']) {
    const cached = loadCache(FULL_KEYS[type])
    if (cached?.data) await warmDetails(type, cached.data)
  }
}

export function getPredictionFromCache() {
  const cached = loadCache('pest:prediction')
  if (!cached) return null
  return { result: cached.data, fetchedAt: cached.fetchedAt }
}

export function getSurveillanceFromCache(year) {
  const cached = loadCache(`pest:surveillance:${year}`)
  if (!cached) return null
  return { result: cached.data, fetchedAt: cached.fetchedAt }
}

export async function warmSurvDetails(year, items) {
  for (const item of items) {
    const id = item.insectKey
    if (!id) continue
    const cacheKey = `pest:surv:detail:${year}:${id}`
    if (loadCache(cacheKey)) continue
    try {
      const data = await getSurveillanceDetailByGungu({ insectKey: id })
      saveCache(cacheKey, data)
      pushSharedCache(cacheKey, data)
    } catch {}
  }
}

export function getFromFullPestCache(type, page, pageSize) {
  const cached = loadCache(FULL_KEYS[type])
  if (!cached) return null
  const start = (page - 1) * pageSize
  return {
    list: cached.data.slice(start, start + pageSize),
    total: cached.data.length,
    fetchedAt: cached.fetchedAt,
  }
}

// ─── 병해충예측 ──────────────────────────────────────────────
// SVC31: 병해충예측지도 — 감귤(FT060614) 예측 모델 목록 + 현재 위험 단계(validAlarmRiskIdex)
// pestConfigStr 형식: "!+@+!" 구분자, pairs [COLOR|단계명, 설명] (높은 위험→낮은 위험 순서)
export async function getPrediction() {
  const proxyUrl = import.meta.env.DEV
    ? 'http://localhost:5173'
    : 'https://citrus-collab-2026.web.app'
  return ncpmsFetch('SVC31', {
    proxyUrl,
    div_id: 'pest-predict',
    address: '제주특별자치도',
    zoomLevel: 10,
    cropList: CITRUS_CROP_CODE,
  })
}

function parsePestStages(configStr) {
  if (!configStr) return []
  const parts = decodeURIComponent(configStr).split('!+@+!')
  const stages = []
  for (let i = 2; i < parts.length - 1; i += 2) {
    const pipeIdx = parts[i].indexOf('|')
    if (pipeIdx === -1) continue
    const name = parts[i].slice(pipeIdx + 1).replaceAll('&nbsp;', ' ').trim()
    const desc = (parts[i + 1] ?? '').replaceAll('&nbsp;', ' ').trim()
    if (name) stages.push({ name, desc })
  }
  return stages
}

// 위험 단계 구간: pestConfigStr을 '|'로 나눈 항목마다 [단계명, 설명, 색(RRGGBB), 최솟값, 최댓값].
// 지점 시계열 그래프에서 값이 어느 단계 구간에 있는지 칠하는 데 쓴다.
function parsePestBands(configStr) {
  if (!configStr) return []
  const bands = []
  for (const entry of decodeURIComponent(configStr).split('|')) {
    const [name, , color, min, max] = entry.split('!+@+!')
    const lo = Number(min)
    const hi = Number(max)
    if (!name?.trim() || !Number.isFinite(lo) || !Number.isFinite(hi) || min === '' || max === '') continue
    bands.push({ name: name.replaceAll('&nbsp;', ' ').trim(), color: `#${(color || 'CCCCCC').trim()}`, min: lo, max: hi })
  }
  return bands
}

function formatDriveDate(dt) {
  // YYYYMMDDHH → YYYY-MM-DD HH:00
  if (!dt || dt.length < 8) return dt ?? ''
  const hh = dt.slice(8, 10) || '00'
  return `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)} ${hh}:00`
}

export function normalizePrediction(data) {
  return (data?.service?.pestModelByKncrList ?? [])
    .filter(m => m.kncrCode === CITRUS_CROP_CODE && m.useeAt === 'Y')
    .map(m => {
      const stages = parsePestStages(m.pestConfigStr)
      const riskIdx = Number(m.validAlarmRiskIdex ?? 0)
      // stages: 높은위험→낮은위험 순서이므로 현재 단계 = stages[stages.length - riskIdx]
      const currentStage = riskIdx > 0 ? (stages[stages.length - riskIdx] ?? null) : null
      return {
        code: m.dbyhsMdlCode,
        fieldCode: (m.fieldCode ?? '').trim(),
        drveCycle: m.drveCycle,
        bands: parsePestBands(m.pestConfigStr),
        name: decodeURIComponent(m.dbyhsMdlNm),
        riskIdx,
        stageCount: stages.length,
        currentStage,
        stages,
        period: `${m.drveBeginMon}/${m.drveBeginDe} ~ ${m.drveEndMon}/${m.drveEndDe}`,
        lastRun: formatDriveDate(m.nowDrveDatetm),
      }
    })
}

// ─── 병해충예측 지점자료 (SVC32) ─────────────────────────────
// SVC32: 지점자료예측조회 — 한 지점(위도·경도)의 모형별 예측값 시계열.
// 매뉴얼상 AJAX 위젯 전용이지만, 위젯 스크립트(openapi_fore_ajax_point.js)가 부르는 mode 파라미터로
// JSON을 직접 조회할 수 있다:
//   mode=init                      → 모형 목록(SVC31과 같은 pestModelByKncrList)
//   mode=getVworldJibun2coord&q=…  → 주소의 위경도 {EPSG_4326_Y(위도), EPSG_4326_X(경도), JUSO}
//   mode=getPointData&fieldCode&drveCycle&longitude&latitude&sDate&eDate(YYYY-MM-DD)
//                                  → pointListData [{ fileTime(YYYYMMDDHH), value }]
// 조회 기간은 30일 이내여야 하고, 모형의 정보제공기간(drveBegin~End) 밖이면 빈 목록이 온다.
// value -999.0은 결측이다.
const POINT_DEFAULT_ADDRESS = '제주특별자치도 서귀포시 하원동'
const POINT_DAYS = 30

export async function geocodePoint(address = POINT_DEFAULT_ADDRESS) {
  const data = await ncpmsFetch('SVC32', {
    mode: 'getVworldJibun2coord',
    q: address,
    domain: 'ncpms.rda.go.kr',
    output: 'xml',
    epsg: 'EPSG:4326',
  })
  const svc = data?.service
  const latitude = Number(svc?.EPSG_4326_Y)
  const longitude = Number(svc?.EPSG_4326_X)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error(`주소의 좌표를 찾을 수 없습니다: ${address}`)
  }
  return { latitude, longitude, address: svc?.JUSO || address }
}

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 한 모형의 지점 예측값 시계열(결측 제외). drveCycle 0 = 시간별, 1 = 일별.
export async function getPointForecast({ fieldCode, drveCycle, latitude, longitude, sDate, eDate }) {
  const data = await ncpmsFetch('SVC32', {
    mode: 'getPointData',
    fieldCode,
    drveCycle,
    longitude,
    latitude,
    sDate,
    eDate,
  })
  const list = Array.isArray(data?.service?.pointListData) ? data.service.pointListData : []
  return list
    .map((p) => ({ t: String(p.fileTime), v: Number(String(p.value).trim()) }))
    .filter((p) => Number.isFinite(p.v) && p.v !== -999)
}

// 예측 모형 목록(normalizePrediction 결과)의 모형별 지점 시계열 — 최근 30일. 시스템 관리의
// "최신 정보 가져오기"가 예측 목록과 함께 받아 공유 캐시('pest:point')에 올린다.
export async function getPointSeries(models, address = POINT_DEFAULT_ADDRESS) {
  const point = await geocodePoint(address)
  const end = new Date()
  const start = new Date(end.getTime() - (POINT_DAYS - 1) * 86400000)
  const sDate = isoDate(start)
  const eDate = isoDate(end)
  const series = {}
  for (const m of models) {
    if (!m.fieldCode) continue
    try {
      // 모형 수가 적고(감귤 6개) 서버 부하를 피하려고 순차 호출한다.
      // eslint-disable-next-line no-await-in-loop
      series[m.code] = await getPointForecast({
        fieldCode: m.fieldCode,
        drveCycle: m.drveCycle,
        latitude: point.latitude,
        longitude: point.longitude,
        sDate,
        eDate,
      })
    } catch (e) {
      console.warn('[ncpms] 지점 예측값 조회 실패', m.name, e)
      series[m.code] = []
    }
  }
  return { address: point.address, latitude: point.latitude, longitude: point.longitude, sDate, eDate, series }
}

export function getPointSeriesFromCache() {
  const cached = loadCache('pest:point')
  if (!cached) return null
  return { result: cached.data, fetchedAt: cached.fetchedAt }
}

// ─── 병해충예찰 ──────────────────────────────────────────────
// 감귤 작물코드: FT060614 (SVC02/SVC03 응답에서 확인)
const CITRUS_CROP_CODE = 'FT060614'

// SVC51: 병해충예찰검색 — 연도별 예찰 목록
// 응답: insectKey, examinYear, predictnSpchcknNm, kncrNm, examinSpchcknNm, examinTmrd, inputStdrDatetm
export async function getSurveillance({ year } = {}) {
  return ncpmsFetch('SVC51', {
    serviceType: 'AA003',
    searchExaminYear: year || String(new Date().getFullYear()),
    searchKncrCode: CITRUS_CROP_CODE,
  })
}

// SVC52: 병해충예찰검색상세(시도별) — insectKey로 시도별 발생 현황 조회
// 응답: insectKey, sidoCode, sidoNm, dbyhsNm, inqireValue
export async function getSurveillanceDetailBySido({ insectKey } = {}) {
  return ncpmsFetch('SVC52', {
    serviceType: 'AA003',
    insectKey,
  })
}

// SVC53: 병해충예찰검색상세(시군구별) — insectKey + sidoCode로 시군구별 발생 현황 조회
// 응답: insectKey, sidoCode, sigunguNm, dbyhsNm, inqireValue
export async function getSurveillanceDetailByGungu({ insectKey } = {}) {
  return ncpmsFetch('SVC53', {
    serviceType: 'AA003',
    insectKey,
    sidoCode: SIDO_CODE, // 50 = 제주특별자치도
  })
}
