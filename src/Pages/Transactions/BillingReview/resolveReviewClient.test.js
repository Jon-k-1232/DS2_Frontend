import { resolveReviewClient } from './resolveReviewClient';

const first = { customer_id: 7, display_name: 'Riverside' };
const duplicate = { customer_id: '7', display_name: ' RIVERSIDE ' };
const second = { customer_id: 9, display_name: 'riverside' };
const suggestion = { suggested_customer_display_name: ' Riverside ' };

test('a name shared by distinct client IDs leaves the selection empty and exposes each candidate once', () => {
   expect(resolveReviewClient(suggestion, [first, duplicate, second])).toEqual({
      customer: null, source: 'none', candidateIds: [7, 9], candidates: [first, second]
   });
});

test('candidates are the rows that matched the name, not earlier rows with the same ID', () => {
   const earlier = { customer_id: 7, display_name: 'Earlier alias' };
   const result = resolveReviewClient(suggestion, [earlier, first, second]);
   expect(result.candidates).toEqual([first, second]);
});

test('multiple directory rows for one client still resolve its suggested name', () => {
   expect(resolveReviewClient(suggestion, [first, duplicate])).toEqual({ customer: first, source: 'ai' });
});

test('an explicit suggested ID selects the intended client even when its name is shared', () => {
   expect(resolveReviewClient({ ...suggestion, suggested_customer_id: '9' }, [first, second]))
      .toEqual({ customer: second, source: 'ai' });
});

test('an ambiguous tracker name requires a choice before a lower-priority name can prefill the client', () => {
   const entry = { company_name: 'Riverside', suggested_customer_display: 'Hilltop' };
   const customers = [first, second, { customer_id: 10, display_name: 'Hilltop' }];
   expect(resolveReviewClient(entry, customers)).toEqual({ customer: null, source: 'none', candidateIds: [7, 9], candidates: [first, second] });
});
