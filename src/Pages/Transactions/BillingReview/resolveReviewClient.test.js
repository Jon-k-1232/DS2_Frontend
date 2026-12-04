import { ambiguousClientCandidates, resolveReviewClient, reviewLookupIds } from './resolveReviewClient';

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

test('an ambiguous hold leaves the client unselected even when the tracker name or suggestion matches one client', () => {
   const entry = { company_name: 'Riverside', hold_reason: 'ambiguous_customer_match', candidate_names: ['Riverside', 'Hilltop'], suggested_customer_id: 7 };
   expect(resolveReviewClient(entry, [first, { customer_id: 10, display_name: 'Hilltop' }])).toMatchObject({ customer: null, source: 'none' });
});

test('a flagged row still collects every directory client sharing the tracker name and selects none', () => {
   const twins = [{ customer_id: 7, display_name: 'Twin' }, { customer_id: 9, display_name: 'Twin' }];
   const result = resolveReviewClient({ company_name: 'Twin', hold_reason: 'ambiguous_customer_match' }, twins);
   expect(result).toMatchObject({ customer: null, source: 'none', ambiguous: true, candidateIds: [7, 9] });
   expect(ambiguousClientCandidates({ company_name: 'Twin', hold_reason: 'ambiguous_customer_match' }, twins, result).map(c => c.id)).toEqual([7, 9]);
});

test('a tracker name shared by two clients requires a choice even when the suggested ID is valid', () => {
   const entry = { company_name: 'Riverside', suggested_customer_id: 7 };
   expect(resolveReviewClient(entry, [first, second])).toEqual({ customer: null, source: 'none', candidateIds: [7, 9], candidates: [first, second] });
});

test('a suggested ID is kept when only the suggestion display name is shared', () => {
   const entry = { company_name: 'Hilltop', suggested_customer_display_name: 'Riverside', suggested_customer_id: 9 };
   expect(resolveReviewClient(entry, [first, second, { customer_id: 10, display_name: 'Hilltop' }])).toEqual({ customer: second, source: 'ai' });
});

test('explicit candidate and suggested IDs are looked up once', () => {
   const entry = { suggested_customer_id: 5, ai_payload: { customer: { candidates: [{ id: 42, score: 1 }, { id: 42 }, { id: 5, display_name: 'Named' }, 'Text only'] } } };
   expect(reviewLookupIds(entry)).toEqual([5, 42]);
});

test('an ambiguous tracker name requires a choice before a lower-priority name can prefill the client', () => {
   const entry = { company_name: 'Riverside', suggested_customer_display: 'Hilltop' };
   const customers = [first, second, { customer_id: 10, display_name: 'Hilltop' }];
   expect(resolveReviewClient(entry, customers)).toEqual({ customer: null, source: 'none', candidateIds: [7, 9], candidates: [first, second] });
});

test('a tracker alias keeps each distinct candidate name and ID pairing', () => {
   const entry = { company_name: 'Twin Co', candidate_names: ['Twin Client'], hold_reason: 'ambiguous_customer_match' };
   const customers = [
      { customer_id: 7, display_name: 'Twin Co' },
      { customer_id: 7, display_name: 'Twin Client' },
      { customer_id: 9, display_name: 'Twin Client' }
   ];
   expect(ambiguousClientCandidates(entry, customers, resolveReviewClient(entry, customers))).toEqual([
      { name: 'Twin Co', id: 7 }, { name: 'Twin Client', id: 7 }, { name: 'Twin Client', id: 9 }
   ]);
});
