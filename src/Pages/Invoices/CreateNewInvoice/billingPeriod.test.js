import { checkText, checksLabel, defaultWorkThrough, isValidWorkThrough, lateWorkLabel, longDate, phoenixToday, shortDate } from './billingPeriod';
import { checksByClient, isBalanceEnvelope, scopedGrid } from '../InvoiceGrids/balanceRows';
import { changedText } from './SubComponents/DraftsPanel';
import { checksQuestion } from './SubComponents/ChecksConfirmDialog';

describe('work-through default (America/Phoenix)', () => {
   test('is the last day of the previous month', () => {
      expect(defaultWorkThrough(new Date('2026-11-28T19:00:00Z'))).toBe('2026-10-31');
      expect(defaultWorkThrough(new Date('2026-03-15T19:00:00Z'))).toBe('2026-02-28');
      expect(defaultWorkThrough(new Date('2028-03-15T19:00:00Z'))).toBe('2028-02-29');
   });
   test('January rolls back to December of the previous year', () => {
      expect(defaultWorkThrough(new Date('2027-01-10T19:00:00Z'))).toBe('2026-12-31');
   });
   test('uses the Phoenix calendar, not UTC: 03:00 UTC on Dec 1 is still Nov 30 in Phoenix', () => {
      expect(phoenixToday(new Date('2026-12-01T03:00:00Z'))).toBe('2026-11-30');
      expect(defaultWorkThrough(new Date('2026-12-01T03:00:00Z'))).toBe('2026-10-31');
   });
   test('is never after today', () => {
      const today = phoenixToday();
      expect(defaultWorkThrough() < today).toBe(true);
   });
});

test('work-through validation accepts real dates on or before today only', () => {
   expect(isValidWorkThrough('2026-11-28', '2026-11-28')).toBe(true);
   expect(isValidWorkThrough('2026-10-31', '2026-11-28')).toBe(true);
   expect(isValidWorkThrough('2026-11-29', '2026-11-28')).toBe(false);
   expect(isValidWorkThrough('2026-02-30', '2026-11-28')).toBe(false);
   expect(isValidWorkThrough('', '2026-11-28')).toBe(false);
   expect(isValidWorkThrough('11/01/2026', '2026-11-28')).toBe(false);
});

test('dates format without time zone drift', () => {
   expect(shortDate('2026-07-02')).toBe('Jul 2');
   expect(longDate('2026-10-31')).toBe('Oct 31, 2026');
});

describe('late-work chip text', () => {
   test('lines, amount and oldest date', () => {
      expect(lateWorkLabel({ lateCount: 3, lateAmount: 412, lateOldestDate: '2026-07-02' })).toBe('Late work: 3 lines, $412.00, oldest Jul 2');
   });
   test('singular line and cents', () => {
      expect(lateWorkLabel({ lateCount: 1, lateAmount: 87.5, lateOldestDate: '2026-09-30' })).toBe('Late work: 1 line, $87.50, oldest Sep 30');
   });
   test('amounts with thousands read as shared money', () => {
      expect(lateWorkLabel({ lateCount: 2, lateAmount: 1234.5 })).toBe('Late work: 2 lines, $1,234.50');
   });
   test('nothing when there is no late work', () => {
      expect(lateWorkLabel({ lateCount: 0, lateAmount: 0 })).toBe('');
      expect(lateWorkLabel({})).toBe('');
   });
});

test('checks wording', () => {
   expect(checksLabel({ checks: { count: 2, codes: [] } })).toBe('2 checks');
   expect(checksLabel({ checks: { count: 1, codes: [] } })).toBe('1 check');
   expect(checksLabel({})).toBe('');
   expect(checkText('wrong_business_job')).toBe('Unbilled work on a job not allowed for this business');
   expect(checkText('some_new_code')).toBe('some new code');
   expect(checksQuestion(3, 'finalize')).toBe('3 clients have checks; finalize anyway?');
   expect(checksQuestion(1, 'send')).toBe('1 client has checks; send anyway?');
});

test('checks from the full balance rows are merged into grid rows by business and client', () => {
   const grid = scopedGrid({
      grid: { columns: [], rows: [{ customer_id: 1, billing_entity_id: 900101 }, { customer_id: 2, billing_entity_id: 900101 }] },
      activeOutstandingBalances: [{ customer_id: 2, billing_entity_id: 900101, checks: { count: 1, codes: ['late_work'] } }]
   }, 900101);
   expect(grid.rows[0].checks).toBeUndefined();
   expect(grid.rows[1].checks).toEqual({ count: 1, codes: ['late_work'] });
});

test('a client billed by two businesses shows only the selected business\'s balance and checks', () => {
   const data = {
      grid: { columns: [], rows: [
         { customer_id: 5, billing_entity_id: 900101, invoice_total: 100 },
         { customer_id: 5, billing_entity_id: 900102, invoice_total: 999 }
      ] },
      activeOutstandingBalances: [
         { customer_id: 5, billing_entity_id: 900101, checks: null },
         { customer_id: 5, billing_entity_id: 900102, checks: { count: 2, codes: ['late_work', 'wrong_year_job'] } }
      ]
   };
   const first = scopedGrid(data, 900101);
   expect(first.rows).toEqual([{ customer_id: 5, billing_entity_id: 900101, invoice_total: 100 }]);
   const second = scopedGrid(data, 900102);
   expect(second.rows).toHaveLength(1);
   expect(second.rows[0]).toMatchObject({ invoice_total: 999, checks: { count: 2 } });
   const list = { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: data } };
   expect(checksByClient(list, 900101).get('5')).toBeNull();
   expect(checksByClient(list, 900102).get('5')).toMatchObject({ count: 2 });
   expect(checksByClient(list, 900101).has('6')).toBe(false); // unknown, not "no checks"
});

test('only a 200 with grid rows and columns is a usable balance list', () => {
   const grid = { columns: [], rows: [] };
   expect(isBalanceEnvelope({ status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid } } })).toBe(true);
   expect(isBalanceEnvelope({ status: 200 })).toBe(false);
   expect(isBalanceEnvelope({ status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid: { rows: [] } } } })).toBe(false);
   expect(isBalanceEnvelope([])).toBe(false);
});

test('a null-entity balance and a named-business balance for the same client stay separate', () => {
   const noBusiness = { count: 1, codes: ['wrong_year_job'] };
   const named = { count: 1, codes: ['late_work'] };
   const data = (nullChecks, namedChecks) => ({
      grid: { columns: [], rows: [
         { customer_id: 5, billing_entity_id: null, invoice_total: 7 },
         { customer_id: 5, billing_entity_id: 900101, invoice_total: 100 }
      ] },
      activeOutstandingBalances: [
         { customer_id: 5, billing_entity_id: null, checks: nullChecks },
         { customer_id: 5, billing_entity_id: 900101, checks: namedChecks }
      ]
   });
   // The null row is not part of a named business, and its checks never join one.
   expect(scopedGrid(data(noBusiness, null), 900101).rows).toEqual([{ customer_id: 5, billing_entity_id: 900101, invoice_total: 100 }]);
   expect(scopedGrid(data(noBusiness, named), 900101).rows).toEqual([{ customer_id: 5, billing_entity_id: 900101, invoice_total: 100, checks: named }]);
   expect(scopedGrid(data(noBusiness, named), null).rows).toEqual([{ customer_id: 5, billing_entity_id: null, invoice_total: 7, checks: noBusiness }]);
   expect(scopedGrid(data(null, named), null).rows).toEqual([{ customer_id: 5, billing_entity_id: null, invoice_total: 7 }]);
});

test('a row with no billing_entity_id never joins a named business, alone or beside a named row', () => {
   const unnamed = { count: 1, codes: ['wrong_year_job'] };
   const data = {
      grid: { columns: [], rows: [
         { customer_id: 5, invoice_total: 7 },
         { customer_id: 5, billing_entity_id: 900101, invoice_total: 100 },
         { customer_id: 6, invoice_total: 9 }
      ] },
      activeOutstandingBalances: [{ customer_id: 5, checks: unnamed }, { customer_id: 6, checks: unnamed }]
   };
   const named = [{ customer_id: 5, billing_entity_id: 900101, invoice_total: 100 }];
   expect(scopedGrid(data, 900101).rows).toEqual(named);
   // The same omitted-id balance must not turn up under a second business either.
   expect(scopedGrid(data, 900102).rows).toEqual([]);
   const list = { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: data } };
   expect([...checksByClient(list, 900101)]).toEqual([['5', null]]);
   expect(checksByClient(list, 900102).size).toBe(0);
});

test('every server check code is kept for sending, including open_draft on its own', () => {
   const checks = { count: 1, codes: ['open_draft'] };
   const list = { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid: { columns: [], rows: [{ customer_id: 1, billing_entity_id: 900101, checks }] } } } };
   expect(checksByClient(list, 900101).get('1')).toEqual(checks);
});

test('refused-draft change items read plainly', () => {
   expect(changedText({ category: 'statement details' })).toBe('statement details');
   expect(changedText({ transactionId: 55, change: 'edited' })).toBe('Line 55: edited');
   expect(changedText('payment changed')).toBe('payment changed');
});
