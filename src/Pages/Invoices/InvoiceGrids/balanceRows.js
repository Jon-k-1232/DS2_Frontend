// Pure helpers for the Create invoices balance list (AccountsWithBalance,
// docs/backend-ref/invoice-router-excerpt.js). Kept out of the grid component
// so pages and tests that stub the grid still get the real row logic.

// The list groups balances by business AND client (`${customer_id}:${billing_entity_id}`).
// Entity ids match exactly: a row whose billing_entity_id is null or absent
// belongs to no named business, so it is never shown under, or lends its checks
// to, whichever business was asked for.
const rowEntity = row => (row?.billing_entity_id == null ? null : Number(row.billing_entity_id));
// entityId undefined = the caller is not scoping to a business at all.
const sameBusiness = (row, entityId) => entityId === undefined || rowEntity(row) === (entityId === null ? null : Number(entityId));
const balanceRowKey = row => `${rowEntity(row)}:${row.customer_id}`;

// Only a 200 carrying a real grid (rows and columns arrays) is usable; anything
// else goes through the page's failure handling instead of replacing good data.
export const isBalanceEnvelope = list => {
   const grid = list?.outstandingBalanceList?.activeOutstandingBalancesData?.grid;
   return list?.status === 200 && Array.isArray(grid?.rows) && Array.isArray(grid?.columns);
};

// The grid for ONE business: rows of other businesses are dropped, and
// `checks` (which may arrive only on the full activeOutstandingBalances rows)
// is merged in by business AND client, never by client alone.
export const scopedGrid = (data, entityId) => {
   const grid = data?.grid;
   if (!Array.isArray(grid?.rows)) return grid;
   const checks = new Map((data.activeOutstandingBalances || [])
      .filter(r => r?.checks)
      .map(r => [balanceRowKey(r), r.checks]));
   const rows = grid.rows
      .filter(row => sameBusiness(row, entityId))
      .map(row => {
         const key = balanceRowKey(row);
         return row.checks || !checks.has(key) ? row : { ...row, checks: checks.get(key) };
      });
   return { ...grid, rows };
};

// Deferred pre-bill checks are keyed '<customer_id>:<billing_entity_id or empty>'.
const checksRowKey = row => `${row.customer_id}:${row.billing_entity_id ?? ''}`;

// The pairs still to be checked, each once, with the row's provisional checks.
export const pendingCheckRows = grid => [...new Map((grid?.rows || [])
   .filter(row => row.checks?.status === 'pending')
   .map(row => [checksRowKey(row), { key: checksRowKey(row), customerId: row.customer_id, entityId: row.billing_entity_id ?? '', checks: row.checks }])).values()];

// Each answered row's whole checks object is replaced, never merged.
export const withChecks = (grid, checksByRow) => {
   if (!Array.isArray(grid?.rows) || !checksByRow || !Object.keys(checksByRow).length) return grid;
   return { ...grid, rows: grid.rows.map(row => (checksByRow[checksRowKey(row)] ? { ...row, checks: checksByRow[checksRowKey(row)] } : row)) };
};

// Checks per client for one business, from a list response:
// Map(customerId -> checks | null). A client missing from the map is unknown.
// Every code the server sends is kept, including open_draft.
export const checksByClient = (list, entityId) => {
   const grid = scopedGrid(list?.outstandingBalanceList?.activeOutstandingBalancesData, entityId);
   return new Map((grid?.rows || []).map(row => [String(row.customer_id), row.checks || null]));
};
