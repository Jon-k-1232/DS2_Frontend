import { clearPendingSend, isPendingSendEvent, isPendingSendStillSaved, readPendingSends, savePendingSend } from './pendingSend';

const a = { draftIds: [8], customerIds: [21], key: 'key-a', savedAt: 1 };
const b = { draftIds: [7], customerIds: [20], key: 'key-b', savedAt: 2 };
const read = () => readPendingSends(1, 2, 5);

beforeEach(() => localStorage.clear());

test('each request has its own entry: clearing one leaves the others', () => {
   expect(savePendingSend(1, 2, 5, b)).toBe(true);
   expect(savePendingSend(1, 2, 5, a)).toBe(true);
   expect(read()).toEqual([a, b]); // oldest first
   expect(isPendingSendStillSaved(1, 2, 5, a.key)).toBe(true);
   clearPendingSend(1, 2, 5, a.key);
   expect(read()).toEqual([b]);
});

test('a request cleared elsewhere is reported gone and is never written back', () => {
   savePendingSend(1, 2, 5, a);
   clearPendingSend(1, 2, 5, a.key); // e.g. another tab got the answer
   savePendingSend(1, 2, 5, b);
   expect(isPendingSendStillSaved(1, 2, 5, a.key)).toBe(false);
   expect(read()).toEqual([b]);
});

test('storage events are matched to this business only', () => {
   expect(isPendingSendEvent({ key: 'ds2.draftSend.1.2.5.key-a' }, 1, 2, 5)).toBe(true);
   expect(isPendingSendEvent({ key: null }, 1, 2, 5)).toBe(true);
   expect(isPendingSendEvent({ key: 'ds2.draftSend.1.2.50.key-a' }, 1, 2, 5)).toBe(false);
   expect(isPendingSendEvent({ key: 'other' }, 1, 2, 5)).toBe(false);
   expect(isPendingSendEvent({ key: null }, 1, 2, null)).toBe(false);
});

test('requests are read for their own account, user and business only; unusable entries are ignored', () => {
   savePendingSend(1, 2, 5, a);
   savePendingSend(1, 2, 50, b);
   savePendingSend(1, 3, 5, b);
   savePendingSend(9, 2, 5, b);
   localStorage.setItem('ds2.draftSend.1.2.5.broken', '{');
   localStorage.setItem('ds2.draftSend.1.2.5.empty', JSON.stringify({ key: 'empty', draftIds: [], customerIds: [] }));
   expect(read()).toEqual([a]);
   expect(readPendingSends(1, 2, null)).toEqual([]);
});
