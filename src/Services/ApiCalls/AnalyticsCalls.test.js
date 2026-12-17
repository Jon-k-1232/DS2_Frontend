import axios from 'axios';
import { downloadBillingPerformance, downloadClientWork, fetchClientWork } from './AnalyticsCalls';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../config', () => ({ API_ENDPOINT: '/api' }));

const filters = { customers: [1, 2], start: '2025-01-01', end: '2025-12-31', entityId: 3 };
const period = { asOf: '2026-01-05', recordedThrough: '2026-01-05T10:00:00+00:00' };
const clientParams = { ...filters, customers: '1,2', entityId: '3' };

function expectRequest(path, params) {
   const [url] = axios.get.mock.calls[0];
   const [endpoint, query] = url.split('?');
   expect(endpoint).toBe('/api/analytics/' + path);
   expect(Object.fromEntries(new URLSearchParams(query))).toEqual(params);
}

test('client work sends comma-separated IDs and returns the report body', async () => {
   const data = { clientWork: { period } };
   axios.get.mockResolvedValue({ data });
   await expect(fetchClientWork(7, 9, filters)).resolves.toEqual(data);
   expectRequest('clientWork/7/9', clientParams);
});

describe('report downloads', () => {
   const { createObjectURL, revokeObjectURL } = URL;
   let click;
   beforeEach(() => {
      URL.createObjectURL = jest.fn(() => 'blob:report');
      URL.revokeObjectURL = jest.fn();
      click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      axios.get.mockResolvedValue({ data: new Blob(['report']) });
   });
   afterEach(() => {
      click.mockRestore();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
   });

   test.each(['csv', 'pdf'])('client work pins the displayed period for %s', async format => {
      const { signal } = new AbortController();
      await downloadClientWork(7, 9, { ...filters, ...period, format }, signal);
      expectRequest('clientWork/7/9/export', { ...clientParams, ...period, format });
      expect(axios.get).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ responseType: 'blob', signal }));
      expect(click.mock.instances[0].download).toBe(`client_work.${format}`);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report');
   });

   test('billing performance retains its exclusions and filename', async () => {
      await downloadBillingPerformance(7, 9, { exclude: [4, 5], format: 'csv' });
      expectRequest('billingPerformance/7/9/export', { exclude: '4,5', format: 'csv' });
      expect(click.mock.instances[0].download).toBe('billing_performance.csv');
   });

   test('an obsolete response saves no file even if the request resolves', async () => {
      const controller = new AbortController();
      const pending = downloadClientWork(7, 9, { ...filters, ...period, format: 'csv' }, controller.signal);
      controller.abort();
      await pending;
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
   });

   test.each([
      ['{"message":"Invalid reporting period"}', 'Invalid reporting period'],
      ['<html>Error</html>', 'Request failed']
   ])('handles export error body %s', async (body, message) => {
      const error = new Error('Request failed');
      error.response = { data: { text: async () => body } };
      axios.get.mockRejectedValue(error);
      await expect(downloadClientWork(7, 9, { ...filters, ...period, format: 'pdf' })).rejects.toThrow(message);
      expect(click).not.toHaveBeenCalled();
   });
});
