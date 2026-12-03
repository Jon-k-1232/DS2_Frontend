import { filterGridByColumnName, getOpenInvoicesForPayment } from './SharedFunctions';

describe('filterGridByColumnName', () => {
   const grid = {
      columns: [{ field: 'created_at' }, { field: 'billing_entity_name' }],
      rows: [{ id: 1, created_at: '2026-05-22T17:30:00.000Z', billing_entity_name: 'Tax' }]
   };
   const fields = result => result.columns.map(column => column.field);

   it('keeps raw values and adds the billing business to a grid that may list several', () => {
      const result = filterGridByColumnName(grid, ['created_at']);
      expect(fields(result)).toEqual(['created_at', 'billing_entity_name']);
      expect(result.columns[1].defaultHidden).toBeUndefined();
      expect(result.rows[0].created_at).toBe('2026-05-22T17:30:00.000Z');
   });

   it('starts the billing business hidden, still available, in a grid scoped to one business', () => {
      const result = filterGridByColumnName(grid, ['created_at'], { oneBusiness: true });
      expect(result.columns[1]).toMatchObject({ field: 'billing_entity_name', defaultHidden: true });
      expect(result.rows[0].billing_entity_name).toBe('Tax');
   });

   it('shows the billing business in a one-business grid that names it', () => {
      const result = filterGridByColumnName(grid, ['billing_entity_name', 'created_at'], { oneBusiness: true });
      expect(fields(result)).toEqual(['billing_entity_name', 'created_at']);
      expect(result.columns[0].defaultHidden).toBeUndefined();
   });

   it('keeps the lock, duplicate and notes fields that shared grid code reads, at every tree level', () => {
      const flags = { sent_locked: true, locked_invoice_number: 'INV-7', possible_duplicate: true, duplicate_ids: [8], notes: '[absorbed_by:INV-8@2026-09-25]', billing_entity_id: 2 };
      const result = filterGridByColumnName(
         { ...grid, rows: [{ ...grid.rows[0], ...flags, unlisted: 'dropped', children: [{ id: 2, ...flags }] }] },
         ['created_at']
      );
      expect(result.rows[0]).toMatchObject(flags);
      expect(result.rows[0].children[0]).toMatchObject(flags);
      expect(result.rows[0]).not.toHaveProperty('unlisted');
   });

   it('does not add the kept fields to rows that lack them', () => {
      const result = filterGridByColumnName(grid, ['created_at']);
      expect(Object.keys(result.rows[0]).sort()).toEqual(['billing_entity_name', 'created_at', 'id']);
   });
});

const scopedChoices = rows => getOpenInvoicesForPayment(rows?.map(row => ({ ...row, billing_entity_id: 1 })), 1);

// Absorbed parents remain excluded; live parents use current snapshots.
describe('getOpenInvoicesForPayment', () => {
   it('excludes an absorbed same-day parent — its positive historical child balance never resurfaces — and keeps the current parent', () => {
      const rows = [
         {
            customer_invoice_id: 1,
            parent_invoice_id: null,
            invoice_date: '2026-09-22',
            created_at: '2026-09-22T08:00:00Z',
            remaining_balance_on_invoice: 0,
            notes: '[absorbed_by:INV-2026-2@2026-09-22]'
         },
         // A historical child snapshot of the absorbed parent — still shows a
         // positive balance, but it was never itself a candidate (it has a
         // parent_invoice_id) and must not leak into the result via any
         // parent-substitution logic.
         { customer_invoice_id: 2, parent_invoice_id: 1, invoice_date: '2026-09-22', created_at: '2026-09-22T09:00:00Z', remaining_balance_on_invoice: 80 },
         { customer_invoice_id: 3, parent_invoice_id: null, invoice_date: '2026-09-22', created_at: '2026-09-22T10:00:00Z', remaining_balance_on_invoice: 100, notes: '' }
      ];

      const choices = scopedChoices(rows);

      expect(choices.map(row => row.customer_invoice_id)).toEqual([3]);
      expect(choices[0].remaining_balance_on_invoice).toBe(100);
   });

   it('excludes an absorbed parent even when its own remaining_balance_on_invoice is a stale nonzero value', () => {
      // Known data anomaly (see reference_known_data_anomalies): some absorbed
      // parents carry a stale nonzero remaining rather than 0 — the marker,
      // not the balance, is what must drive exclusion.
      const rows = [
         { customer_invoice_id: 1, parent_invoice_id: null, invoice_date: '2026-09-22', remaining_balance_on_invoice: 45, notes: '[absorbed_by:INV-2026-2@2026-09-22]' },
         { customer_invoice_id: 2, parent_invoice_id: null, invoice_date: '2026-09-22', remaining_balance_on_invoice: 100, notes: '' }
      ];

      const choices = scopedChoices(rows);

      expect(choices.map(row => row.customer_invoice_id)).toEqual([2]);
   });

   it('keeps two genuinely independent, unmarked same-date roots — both offered, largest balance first', () => {
      const rows = [
         { customer_invoice_id: 10, parent_invoice_id: null, invoice_date: '2026-09-22', remaining_balance_on_invoice: 50, notes: '' },
         { customer_invoice_id: 11, parent_invoice_id: null, invoice_date: '2026-09-22', remaining_balance_on_invoice: 75, notes: null }
      ];

      const choices = scopedChoices(rows);

      expect(choices.map(row => row.customer_invoice_id)).toEqual([11, 10]);
   });

   it('returns [] for no rows and for rows with no parent invoices', () => {
      expect(scopedChoices([])).toEqual([]);
      expect(scopedChoices(null)).toEqual([]);
      expect(scopedChoices([{ customer_invoice_id: 5, parent_invoice_id: 1, remaining_balance_on_invoice: 20 }])).toEqual([]);
   });

   it('a live parent retains its ID and uses the latest snapshot remaining balance', () => {
      const rows = [
         { customer_invoice_id: 1, parent_invoice_id: null, invoice_date: '2026-09-20', created_at: '2026-09-20T08:00:00Z', remaining_balance_on_invoice: 100, notes: '' },
         // A later-dated child of that SAME live parent — never a candidate
         // itself (has a parent_invoice_id) and must not get substituted in
         // for the parent's own authoritative balance.
         { customer_invoice_id: 2, parent_invoice_id: 1, invoice_date: '2026-09-21', created_at: '2026-09-21T09:00:00Z', remaining_balance_on_invoice: 80, notes: '' }
      ];

      const choices = scopedChoices(rows);

      expect(choices.map(row => row.customer_invoice_id)).toEqual([1]);
      expect(choices[0].remaining_balance_on_invoice).toBe(80);
   });
});

it('closes an immutable parent using its newest zero absorption snapshot', () => {
 const rows=[{customer_invoice_id:1,invoice_date:'2026-09-25',remaining_balance_on_invoice:100},
 {customer_invoice_id:2,parent_invoice_id:1,invoice_date:'2026-09-25',remaining_balance_on_invoice:80},
 {customer_invoice_id:3,parent_invoice_id:1,invoice_date:'2026-09-25',remaining_balance_on_invoice:0,notes:'[absorbed_by:INV-2@2026-09-25]'},
 {customer_invoice_id:4,invoice_date:'2026-09-25',remaining_balance_on_invoice:80}];
 expect(scopedChoices(rows).map(r=>r.customer_invoice_id)).toEqual([4]);
});
it('hides settled issued parents and reopens after a newer reversal, with timestamp and ID ordering',()=>{
 const root={customer_invoice_id:1,invoice_date:'2026-09-25',created_at:'2026-09-25T10:00:00Z',remaining_balance_on_invoice:100};
 const paid={...root,customer_invoice_id:2,parent_invoice_id:1,created_at:'2026-09-25T11:00:00Z',remaining_balance_on_invoice:0};
 expect(scopedChoices([root,paid])).toEqual([]);
 expect(scopedChoices([root,paid,{...paid,customer_invoice_id:3,remaining_balance_on_invoice:100}])[0]).toMatchObject({customer_invoice_id:1,remaining_balance_on_invoice:100});
 expect(root.remaining_balance_on_invoice).toBe(100);
});

it('scopes the newest statement day to the chosen business and orders its invoices newest first', () => {
   const row = (id, business, date, amount) => ({ customer_invoice_id: id, billing_entity_id: business, invoice_date: date, remaining_balance_on_invoice: amount });
   const rows = [row(1, 1, '2026-09-28', 100), row(2, 2, '2026-09-27T09:00:00Z', 50),
      row(3, 2, '2026-09-27T10:00:00Z', 10), row(4, 2, '2026-09-26', 15)];
   expect(getOpenInvoicesForPayment(rows, null)).toEqual([]);
   expect(getOpenInvoicesForPayment(rows, '2').map(r => r.customer_invoice_id)).toEqual([3, 2]);
});
