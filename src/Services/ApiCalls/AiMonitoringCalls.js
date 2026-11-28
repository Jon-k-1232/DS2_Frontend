import axios from 'axios';
import config from '../../config';

// AI accuracy monitoring (admin). A 404 means the endpoint is not deployed yet;
// callers get { notDeployed: true } instead of an error so they can show an empty state.
const base = `${config.API_ENDPOINT}/ai-monitoring`;

const get = async (path, params) => {
   try {
      const { data } = await axios.get(path, { params });
      return data;
   } catch (error) {
      if (error?.response?.status === 404) return { notDeployed: true };
      throw new Error(error?.response?.data?.message || error?.message || 'Unable to load AI monitoring.');
   }
};

// The backend (DS2_Backend src/endpoints/aiIntegration/ai-monitoring-service.js)
// answers { from, to, totals, daily }: each bucket has judge counts per mode
// ({ shadow, enforce, unknown }), rates at the top level, correctedRows,
// correctionsByField, and bedrock as { ...period figures, byModelFeature: [...] }
// with costUsd 'unknown' when any call had no price. The page works on flat
// buckets, so map them here.
const VERDICTS = ['agree', 'disagree', 'unsure', 'unavailable'];
const judgeFlat = judge => {
   const modes = Object.entries(judge || {}).filter(([, v]) => v && typeof v === 'object');
   if (!modes.length) return judge || {};
   const sum = key => modes.reduce((n, [, v]) => n + (Number(v[key]) || 0), 0);
   const busiest = modes.filter(([m]) => m !== 'unknown')
      .map(([m, v]) => [m, VERDICTS.reduce((n, k) => n + (Number(v[k]) || 0), 0)])
      .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
   return { ...Object.fromEntries(VERDICTS.map(k => [k, sum(k)])), mode: busiest[0]?.[0] || null };
};
const flatBucket = b => {
   if (!b || !b.bedrock || Array.isArray(b.bedrock)) return b;
   return {
      ...b,
      correctedByField: b.correctionsByField ?? b.correctedByField,
      corrected: b.correctedRows ?? b.corrected,
      judge: judgeFlat(b.judge),
      rates: { autoPostRate: b.autoPostRate ?? null, correctionRate: b.correctionRate ?? null, judgeDisagreementRate: b.judgeDisagreementRate ?? null },
      bedrock: (b.bedrock.byModelFeature || []).map(m => ({
         model: m.model, feature: m.feature, calls: m.calls, errors: m.errors, fallbacks: m.fallbacks,
         // null = some calls had no price; the known part is kept separately.
         costUsd: Number(m.unknownPrices) > 0 || m.costUsd === 'unknown' ? null : Number(m.costUsd),
         knownCostUsd: Number(m.knownCostUsd) || 0,
         p50Ms: m.p50LatencyMs ?? null, p95Ms: m.p95LatencyMs ?? null
      }))
   };
};
export const normalizeSummary = res => {
   if (!res || res.notDeployed || !res.totals || Array.isArray(res.totals.bedrock)) return res;
   return {
      from: res.from, to: res.to,
      totals: flatBucket(res.totals),
      days: (res.daily || []).map(d => ({ ...flatBucket(d), day: d.day })),
      businesses: (res.totals.businesses || []).map(b => ({ ...flatBucket(b), entityId: b.entityId }))
   };
};

export const fetchAiMonitoringSummary = async (accountID, userID, { from, to, entityId }) =>
   normalizeSummary(await get(`${base}/summary/${accountID}/${userID}`, { from, to, ...(entityId ? { entityId } : {}) }));

// Page metric -> backend drill-down metric (and filter).
const DRILL = {
   corrected: { metric: 'correctedRows' },
   judgeDisagree: { metric: 'judge', reason: 'disagree' },
   bedrockErrors: { metric: 'errors' }
};
export const fetchAiMonitoringRows = async (accountID, userID, { metric, day, entityId, limit = 50 }) => {
   const res = await get(`${base}/rows/${accountID}/${userID}`, { ...(DRILL[metric] || { metric }), day, ...(entityId ? { entityId } : {}), limit });
   // The backend answers a bare array of { id, reason }.
   return Array.isArray(res) ? { rows: res.map(r => ({ id: r.id, reasonCode: r.reason })) } : res;
};
