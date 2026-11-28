import axios from 'axios';
import { approveStatementDraft, createStatementDrafts, discardStatementDraft, listStatementDrafts, sendStatementDrafts } from './StatementDraftCalls';

jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

const open = { draftId: 7, customerId: 20, entityId: 5, status: 'prepared', workThroughDate: '2026-10-31', total: 100, invoiceId: null, preparedAt: '2026-11-01T10:00:00Z', approvedAt: null };

test('the open-drafts list is read for one business', async () => {
   axios.get.mockResolvedValue({ data: { drafts: [open] } });
   await expect(listStatementDrafts(1, 2, 5)).resolves.toEqual([open]);
   expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/invoices\/drafts\/1\/2$/), { params: { entityId: 5 } });
});

test('a 404 or an answer without a drafts array is an error, not an empty or missing list', async () => {
   axios.get.mockRejectedValueOnce({ response: { status: 404, data: { message: 'Not Found' } } });
   await expect(listStatementDrafts(1, 2, 5)).rejects.toMatchObject({ message: 'Not Found', status: 404 });
   axios.get.mockResolvedValueOnce({ data: {} });
   await expect(listStatementDrafts(1, 2, 5)).rejects.toThrow('The server returned an incomplete drafts list.');
});

test('approve and discard treat HTTP 200 as success; the body status is the draft state', async () => {
   axios.post.mockResolvedValueOnce({ status: 200, data: { ...open, status: 'approved' } })
      .mockResolvedValueOnce({ status: 200, data: { ...open, status: 'discarded' } });
   await expect(approveStatementDraft(1, 2, 7)).resolves.toMatchObject({ draftId: 7, status: 'approved' });
   await expect(discardStatementDraft(1, 2, 7, 'Client asked to wait')).resolves.toMatchObject({ draftId: 7, status: 'discarded' });
   expect(axios.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/invoices\/drafts\/7\/discard\/1\/2$/), { reason: 'Client asked to wait' });
});

test('prepare succeeds only with one draft summary for every requested client', async () => {
   const request = { entityId: 5, workThroughDate: '2026-10-31', customerIds: [20, 21] };
   const draft = (draftId, customerId) => ({ ...open, draftId, customerId });
   axios.post.mockResolvedValueOnce({ data: { drafts: [draft(8, 21), draft(7, 20)] } });
   await expect(createStatementDrafts(1, 2, request)).resolves.toEqual([draft(8, 21), draft(7, 20)]);
   expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/invoices\/drafts\/1\/2$/), request);

   const incomplete = [
      '<html></html>',
      {},
      { drafts: [] },
      { drafts: [draft(7, 20)] }, // one client missing
      { drafts: [draft(7, 20), draft(8, 20)] }, // duplicate client
      { drafts: [draft(7, 20), draft(7, 21)] }, // the same draft id for two clients
      { drafts: [draft(7, 20), draft(8, 99)] }, // not requested
      { drafts: [draft(7, 20), null] },
      { drafts: [draft(7, 20), { customerId: 21, status: 'prepared' }] } // no draft id
   ];
   for (const data of incomplete) {
      axios.post.mockResolvedValueOnce({ status: 200, data });
      // No status: the page treats it as an unconfirmed prepare.
      await expect(createStatementDrafts(1, 2, request)).rejects.toMatchObject({ message: 'The server did not return a draft for every selected client.', status: undefined });
   }
});

test('send returns per-draft results, from a 200 or from a 409 where nothing was sent', async () => {
   const sent = [{ draftId: 7, status: 'sent' }], refused = [{ draftId: 7, status: 'refused' }];
   axios.post.mockResolvedValueOnce({ data: { status: 200, drafts: sent } })
      .mockRejectedValueOnce({ response: { status: 409, data: { status: 409, drafts: refused } } });
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).resolves.toEqual(sent);
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).resolves.toEqual(refused);
   expect(axios.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/invoices\/drafts\/send\/1\/2$/), { draftIds: [7] }, { headers: { 'Idempotency-Key': 'key-1' } });
});

test('a partial, duplicate, unexpected or nonterminal batch answer is unconfirmed, on a 200 or a 409', async () => {
   const sent = id => ({ draftId: id, status: 'sent' }), refused = id => ({ draftId: id, status: 'refused' });
   const incomplete = [
      [sent(7)], // one result for a two-draft request
      [sent(7), sent(7)], // duplicate
      [sent(7), sent(9)], // not requested
      [sent(7), sent(8), sent(9)], // extra
      [sent(7), { draftId: 8, status: 'prepared' }], // not final
      [sent(7), null],
      []
   ];
   for (const drafts of incomplete) {
      axios.post.mockResolvedValueOnce({ data: { status: 200, drafts } });
      await expect(sendStatementDrafts(1, 2, [7, 8], 'key-1')).rejects.toMatchObject({ status: undefined });
      axios.post.mockRejectedValueOnce({ response: { status: 409, data: { status: 409, drafts } } });
      await expect(sendStatementDrafts(1, 2, [7, 8], 'key-1')).rejects.toMatchObject({ status: undefined });
   }
   axios.post.mockResolvedValueOnce({ data: { status: 200, drafts: [sent(7)] } });
   await expect(sendStatementDrafts(1, 2, [7, 8], 'key-1')).rejects.toThrow('The server did not return a final result for every draft.');
   // One final result per requested draft, in any order, is definitive.
   axios.post.mockResolvedValueOnce({ data: { status: 200, drafts: [refused(8), sent(7)] } });
   await expect(sendStatementDrafts(1, 2, [7, 8], 'key-1')).resolves.toEqual([refused(8), sent(7)]);
});

test('a send the server refuses without results keeps its status', async () => {
   axios.post.mockRejectedValueOnce({ response: { status: 404, data: { message: 'Statement draft not found.' } } });
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).rejects.toMatchObject({ message: 'Statement draft not found.', status: 404 });
});

test('a send answer without per-draft results is not a result', async () => {
   axios.post.mockResolvedValueOnce({ data: '<html></html>' })
      .mockRejectedValueOnce({ message: 'Network Error' })
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Statement draft operation failed.' } } });
   // No status on the first two: the caller treats them as unconfirmed.
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).rejects.toMatchObject({ message: 'The server answered without per-draft results.', status: undefined });
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).rejects.toMatchObject({ message: 'Network Error', status: undefined });
   await expect(sendStatementDrafts(1, 2, [7], 'key-1')).rejects.toMatchObject({ status: 500 });
});
