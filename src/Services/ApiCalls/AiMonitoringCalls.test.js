import axios from 'axios';
import { fetchAiMonitoringRows, fetchAiMonitoringSummary } from './AiMonitoringCalls';

jest.mock('axios', () => ({ get: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

test('summary sends the range and business and returns the body', async () => {
   axios.get.mockResolvedValue({ data: { days: [] } });
   await expect(fetchAiMonitoringSummary(1, 2, { from: '2026-11-01', to: '2026-11-28', entityId: 5 })).resolves.toEqual({ days: [] });
   expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/ai-monitoring\/summary\/1\/2$/), { params: { from: '2026-11-01', to: '2026-11-28', entityId: 5 } });
});

test('a 404 (not deployed yet) becomes an empty state, not an error', async () => {
   axios.get.mockRejectedValue({ response: { status: 404 } });
   await expect(fetchAiMonitoringSummary(1, 2, { from: '2026-11-01', to: '2026-11-28' })).resolves.toEqual({ notDeployed: true });
   await expect(fetchAiMonitoringRows(1, 2, { metric: 'held', day: '2026-11-20' })).resolves.toEqual({ notDeployed: true });
});

test('other failures surface the server message', async () => {
   axios.get.mockRejectedValue({ response: { status: 403, data: { message: 'Admins only.' } } });
   await expect(fetchAiMonitoringSummary(1, 2, {})).rejects.toThrow('Admins only.');
});

test('rows request carries metric, day and limit', async () => {
   axios.get.mockResolvedValue({ data: { rows: [] } });
   await fetchAiMonitoringRows(1, 2, { metric: 'autoPosted', day: '2026-11-20', limit: 25 });
   expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/ai-monitoring\/rows\/1\/2$/), { params: { metric: 'autoPosted', day: '2026-11-20', limit: 25 } });
});

// The real backend shape (ai-monitoring-service.js summary) mapped for the page.
const backendBucket = extra => ({
   processed: 10, autoPosted: 8, held: 2, heldByReason: { no_matching_job: 2 }, correctedRows: 1,
   correctionsByField: { customer_job_id: 1, general_work_description_id: 1 },
   judge: { shadow: { agree: 5, disagree: 1, unsure: 0, unavailable: 1 }, enforce: { agree: 0, disagree: 0, unsure: 0, unavailable: 0 },
      unknown: { agree: 0, disagree: 0, unsure: 0, unavailable: 0 } },
   autoPostRate: 0.8, correctionRate: 0.125, judgeDisagreementRate: 1 / 6,
   bedrock: { calls: 3, errors: 1, fallbacks: 0, costUsd: 'unknown', knownCostUsd: 0.5, unknownPrices: 1, p50LatencyMs: 900, p95LatencyMs: 1500,
      byModelFeature: [{ model: 'm1', feature: 'category_haiku', calls: 3, errors: 1, fallbacks: 0, costUsd: 'unknown', knownCostUsd: 0.5,
         unknownPrices: 1, p50LatencyMs: 900, p95LatencyMs: 1500 }] },
   ...extra
});

test('summary maps the backend shape to flat buckets the page reads', async () => {
   axios.get.mockResolvedValue({ data: { from: '2026-11-01', to: '2026-11-02',
      totals: backendBucket({ businesses: [backendBucket({ entityId: 2 })] }),
      daily: [backendBucket({ day: '2026-11-01', businesses: [] }), backendBucket({ day: '2026-11-02', businesses: [] })] } });
   const res = await fetchAiMonitoringSummary(1, 2, { from: '2026-11-01', to: '2026-11-02' });
   expect(res.totals).toEqual(expect.objectContaining({
      processed: 10, autoPosted: 8, corrected: 1, correctedByField: { customer_job_id: 1, general_work_description_id: 1 },
      judge: { agree: 5, disagree: 1, unsure: 0, unavailable: 1, mode: 'shadow' },
      rates: { autoPostRate: 0.8, correctionRate: 0.125, judgeDisagreementRate: 1 / 6 }
   }));
   expect(res.totals.bedrock).toEqual([{ model: 'm1', feature: 'category_haiku', calls: 3, errors: 1, fallbacks: 0,
      costUsd: null, knownCostUsd: 0.5, p50Ms: 900, p95Ms: 1500 }]);
   expect(res.days.map(d => d.day)).toEqual(['2026-11-01', '2026-11-02']);
   expect(res.businesses).toEqual([expect.objectContaining({ entityId: 2, processed: 10 })]);
});

test('drill-down maps page metrics to backend metrics and the bare array to rows', async () => {
   axios.get.mockResolvedValue({ data: [{ id: 7, reason: 'disagree' }] });
   await expect(fetchAiMonitoringRows(1, 2, { metric: 'judgeDisagree', day: '2026-11-20' })).resolves.toEqual({ rows: [{ id: 7, reasonCode: 'disagree' }] });
   expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), { params: { metric: 'judge', reason: 'disagree', day: '2026-11-20', limit: 50 } });
   await fetchAiMonitoringRows(1, 2, { metric: 'corrected', day: '2026-11-20' });
   expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), { params: { metric: 'correctedRows', day: '2026-11-20', limit: 50 } });
   await fetchAiMonitoringRows(1, 2, { metric: 'bedrockErrors', day: '2026-11-20' });
   expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), { params: { metric: 'errors', day: '2026-11-20', limit: 50 } });
});
