import { formatColumn, unlistedIdColumns } from '../Components/DataGrids/presentationColumns';
import { DATE_ONLY_FIELDS } from '../Components/Design/gridFormatters';

// Row fields kept even when no column names them: the sent-lock and duplicate columns (sentLockColumn.js)
// and row ids / absorbed checks (InvoicesGrid, CustomerProfileInvoices) read them.
const ROW_FIELDS_KEPT = ['billing_entity_id', 'sent_locked', 'locked_invoice_number', 'possible_duplicate', 'duplicate_ids', 'notes'];

/**
 * The backend Api generally gives all the column data nd row data. this will allow a user to specify what columns they want.
 * @param {*} data- the table data object
 * @param {*} columns - when passing column names, id is required - ['id', 'name', 'age'] these should be columns that are to be showen.
 * @returns  {object} - returns an object with the columns and rows filtered based on user input.
 * ID columns that are not named are kept after the named ones, marked to start hidden.
 * Row values stay raw, so they sort correctly; the grid columns format them. DATE columns leave here already
 * formatted as calendar days, so no grid reads one in local time.
 * The billing business column is added to every grid. With `oneBusiness` (the page already names the only
 * business listed) an unnamed one starts hidden instead.
 */
export const filterGridByColumnName = (data, columns, { oneBusiness = false } = {}) => {
   if (!oneBusiness) columns=[...new Set([...columns,'billing_entity_name'])];
   data={columns:[],rows:[],...data};
   const hiddenBusiness = oneBusiness && !columns.includes('billing_entity_name')
      ? data.columns.filter(c => c.field === 'billing_entity_name').map(c => ({ ...c, headerName: 'Billing business', defaultHidden: true }))
      : [];
   // Filter and sort columns based on the order in the 'columns' array
   const filteredColumns = columns
      .map(colName => {
         const col=data.columns.find(col => col.field === colName);
         return col && colName==='billing_entity_name'?{...col,headerName:'Billing business',minWidth:210}:col;
      })
      .filter(Boolean) // Remove undefined items
      .map(col => (DATE_ONLY_FIELDS.has(col.field) ? formatColumn(col) : col))
      .concat(unlistedIdColumns(data.columns, columns), hiddenBusiness);

   // Recursive function to filter and transform rows
   const filterRows = rows => {
      return rows.map(row => {
         const kept = { id: row.id };
         ROW_FIELDS_KEPT.forEach(field => { if (row[field] !== undefined) kept[field] = row[field]; });
         const filteredRow = filteredColumns.reduce(
            (acc, col) => {
               acc[col.field] = row[col.field];
               return acc;
            },
            kept
         ); // Initialize with the 'id' field and the row fields shared grid code reads

         // If the row has children, recursively filter them
         if (row.children && row.children.length > 0) {
            filteredRow.children = filterRows(row.children);
         }

         return filteredRow;
      });
   };

   const filteredRows = filterRows(data.rows);

   return {
      columns: filteredColumns,
      rows: filteredRows
   };
};

/**
 * formats the total
 * @param {*} value
 * @returns
 */
export const formatTotal = value => {
   return value
      .toFixed(2)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

/** Current parent choices with the latest snapshot balance; issued parents stay immutable. */
export const getOpenInvoicesForPayment = (invoiceRows, entityId) => {
   if (!entityId || !Array.isArray(invoiceRows)) return [];
   const scoped = invoiceRows.filter(row => Number(row.billing_entity_id) === Number(entityId));
   const parents = scoped.filter(r => !r.parent_invoice_id);
   if (!parents.length) return [];
   const dateOf = r => r.invoice_date ? new Date(r.invoice_date).toISOString().slice(0, 10) : '';
   const newestDate = parents.map(dateOf).sort().slice(-1)[0];
   const absorbed = r => typeof r.notes === 'string' && r.notes.includes('[absorbed_by:');
   return parents.filter(p => dateOf(p) === newestDate && !absorbed(p)).map(parent => {
      const chain = scoped.filter(r => r.customer_invoice_id === parent.customer_invoice_id || r.parent_invoice_id === parent.customer_invoice_id);
      const latest = chain.slice().sort((a,b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0) || b.customer_invoice_id - a.customer_invoice_id)[0];
      if (absorbed(latest)) return null;
      return { ...parent, remaining_balance_on_invoice: latest.remaining_balance_on_invoice, is_invoice_paid_in_full: latest.is_invoice_paid_in_full };
   }).filter(r => r && Number(r.remaining_balance_on_invoice) > 0)
      .sort((a,b) => (Date.parse(b.invoice_date) || 0) - (Date.parse(a.invoice_date) || 0) || Number(b.remaining_balance_on_invoice) - Number(a.remaining_balance_on_invoice));
};
