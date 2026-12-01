import { Box, Stack, TextField, InputAdornment } from '@mui/material';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import SearchIcon from '@mui/icons-material/Search';
import { filterGridByColumnName, formatGridDate } from '../../../Services/SharedFunctions';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchInvoices } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';
import { BusinessScopePicker, dateColumn, FilterToolbar, formatDate, formatMoney, moneyColumn, PageHeader } from '../../../Components/Design';

const DEFAULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const MONEY_FIELDS = ['beginning_balance', 'total_payments', 'total_charges', 'total_write_offs', 'total_retainers', 'total_amount_due', 'remaining_balance_on_invoice'];
const CALENDAR_FIELDS = ['invoice_date', 'due_date', 'fully_paid_date'];

// Dollars on screen, right-aligned. The column stays a text column, so its filters, sorting and exports use the stored amount.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return { ...column, align, headerAlign, cellClassName, renderCell: ({ value }) => formatMoney(value) };
};

// Shown rows hold dates already moved to local time, which puts a calendar date on the wrong day.
// This keeps each shown row's values as received.
const receivedRows = new WeakMap();
const calendarLabel = value => value && formatDate(value, { calendarDate: true });
const CALENDAR_FILTERS = formattedFilterOperators(calendarLabel);
// A timestamp arrives written out in local time. Filters match that full time, or the short day the cell shows.
// Blank stays blank for "is empty".
const timestampFilters = () => {
   const full = formattedFilterOperators(formatGridDate);
   const short = formattedFilterOperators(value => value && formatDate(value));
   return full.map((operator, index) => {
      const either = key => operator[key] && {
         [key]: (item, column) => {
            const tests = [operator, short[index]].map(each => each[key](item, column)).filter(Boolean);
            return tests.length ? (...args) => tests.some(test => test(...args)) : null;
         }
      };
      return { ...operator, ...either('getApplyFilterFn'), ...either('getApplyFilterFnV7') };
   });
};
const TIMESTAMP_FILTERS = timestampFilters();

const formatColumns = columns =>
   columns.map(column => {
      const { field } = column;
      if (MONEY_FIELDS.includes(field)) return amountColumn(column);
      // Exports keep the full time.
      if (field === 'created_at') return { ...dateColumn(column), valueFormatter: ({ value }) => value, filterOperators: TIMESTAMP_FILTERS };
      if (!CALENDAR_FIELDS.includes(field)) return column;
      return {
         ...dateColumn({ ...column, calendarDate: true }),
         valueGetter: ({ row }) => receivedRows.get(row)?.[field],
         valueFormatter: ({ value }) => calendarLabel(value),
         // No tooltip: a calendar date has no time of day.
         renderCell: ({ value }) => calendarLabel(value) || '—',
         filterOperators: CALENDAR_FILTERS
      };
   });

// setCustomerData is intentionally NOT accepted here — page fetches are
// grid-local only (see fetchPageData) and must never write into the shared
// customerData.invoicesList context; the caller may still pass it for
// sibling routes that share the same customerData/setCustomerData pair.
export default function InvoicesGrid({ customerData }) {
   const { accountID, userID, token } = useContext(context).loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [gridData, setGridData] = useState({ rows: [], columns: [], totalCount: 0 });
   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [loading, setLoading] = useState(false);
   const [searchInput, setSearchInput] = useState('');
   const [searchTerm, setSearchTerm] = useState('');
   const [loadFailed, setLoadFailed] = useState(false);

   const requestRef = useRef(0);
   const initializedRef = useRef(false);
   const previousSearchTermRef = useRef('');
   const searchInputRef = useRef(null);

   useEffect(() => {
      const handler = setTimeout(() => setSearchTerm(prev => (prev === searchInput ? prev : searchInput)), SEARCH_DEBOUNCE_MS);
      return () => clearTimeout(handler);
   }, [searchInput]);

   const stopToolbarKeyEvent = useCallback(event => {
      event.stopPropagation();
      event.nativeEvent?.stopImmediatePropagation?.();
   }, []);

   const searchField = useMemo(
      () => (
         <TextField
            value={searchInput}
            onChange={event => setSearchInput(event.target.value)}
            onKeyDown={stopToolbarKeyEvent}
            onKeyDownCapture={stopToolbarKeyEvent}
            onKeyUp={stopToolbarKeyEvent}
            onKeyUpCapture={stopToolbarKeyEvent}
            onKeyPress={stopToolbarKeyEvent}
            placeholder='Search invoices'
            size='small'
            inputRef={searchInputRef}
            InputProps={{
               startAdornment: (
                  <InputAdornment position='start'>
                     <SearchIcon fontSize='small' />
                  </InputAdornment>
               )
            }}
            sx={{ minWidth: 220 }}
            aria-label='Search invoices'
         />
      ),
      [searchInput, stopToolbarKeyEvent]
   );

   // Without an explicit getRowId, PaginationGrid's default falls back to
   // row.timesheet_entry_id || row.id || `${row.user_id}-${...}` — none of
   // which an invoice row has, so every row resolved to the SAME id
   // ("undefined-undefined") and MUI DataGrid deduplicates rows by id,
   // silently dropping every row but the last on the page.
   const getRowId = useCallback(row => row.notes?.includes('Legacy opening balance attributed')?`${row.customer_invoice_id}:${row.billing_entity_id}`:row.customer_invoice_id || row.id, []);

   const arrayOfColumnNames = [
      'billing_entity_name',
      'customer_invoice_id',
      'parent_invoice_id',
      'customer_name',
      'invoice_number',
      'invoice_date',
      'due_date',
      'beginning_balance',
      'total_payments',
      'total_charges',
      'total_write_offs',
      'total_retainers',
      'total_amount_due',
      'remaining_balance_on_invoice',
      'is_invoice_paid_in_full',
      'fully_paid_date',
      'created_at',
      'created_by_user_name'
   ];

   const applyFilteredGrid = (activeInvoiceData, syncQuery = false) => {
      // `grid` is rebuilt on every read, so it is read once.
      const grid = activeInvoiceData?.grid;
      if (!grid) return;
      const filteredGrid = filterGridByColumnName(grid, arrayOfColumnNames);
      filteredGrid.rows.forEach((row, index) => receivedRows.set(row, grid.rows[index]));
      const totalCount = activeInvoiceData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;
      setGridData({ rows: filteredGrid.rows, columns: formatColumns(filteredGrid.columns), totalCount });

      // Query controls only hydrate from the initial context-supplied page —
      // a later page response must not resync them out from under live input.
      if (!syncQuery) return;
      const nextPageSize = activeInvoiceData.pagination?.limit || activeInvoiceData.pagination?.pageSize || DEFAULT_PAGE_SIZE;
      const nextPageIndex = (activeInvoiceData.pagination?.page || activeInvoiceData.pagination?.currentPage || 1) - 1;
      const normalizedSearch = activeInvoiceData.searchTerm ?? '';

      setSearchInput(prev => (prev === normalizedSearch ? prev : normalizedSearch));
      setSearchTerm(prev => (prev === normalizedSearch ? prev : normalizedSearch));

      setPaginationModel(prev => {
         const nextModel = { page: nextPageIndex >= 0 ? nextPageIndex : 0, pageSize: nextPageSize };
         return prev.page === nextModel.page && prev.pageSize === nextModel.pageSize ? prev : nextModel;
      });
   };

   useEffect(() => {
      if (initializedRef.current) {
         fetchPageData(paginationModel.page + 1, paginationModel.pageSize, searchTerm);
         return;
      }
      const activeInvoiceData = customerData?.invoicesList?.activeInvoiceData;
      if (!activeInvoiceData) return;
      applyFilteredGrid(activeInvoiceData, true);
      initializedRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [customerData?.invoicesList]);

   // Initial fetch on mount
   useEffect(() => {
      if (initializedRef.current) return;
      const hasData = Boolean(customerData?.invoicesList?.activeInvoiceData);
      if (!hasData && accountID && userID && token) {
         fetchPageData(1, DEFAULT_PAGE_SIZE, '');
         initializedRef.current = true;
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token, entityId]);

   const fetchPageData = async (page = paginationModel.page + 1, pageSize = paginationModel.pageSize, searchValue = searchTerm) => {
      if (!accountID || !userID || !token) return;
      const request = ++requestRef.current;
      setLoading(true);
      setLoadFailed(false);
      try {
         const response = await fetchInvoices(accountID, userID, token, page, pageSize, searchValue, entityId);
         if (request !== requestRef.current) return;
         // A failed fetch resolves with an error status and an empty grid.
         if (response?.status >= 400) {
            setLoadFailed(true);
            return;
         }
         if (response?.invoicesList?.activeInvoiceData) {
            const { invoicesList } = response;
            applyFilteredGrid(invoicesList.activeInvoiceData);
            // Grid-local only — never write a page into shared customerData.
         }
      } catch (error) {
         console.error('Error fetching invoices:', error);
         if (request === requestRef.current) setLoadFailed(true);
      } finally {
         if (request === requestRef.current) setLoading(false);
      }
   };

   // React to pagination and search changes
   useEffect(() => {
      if (!initializedRef.current) return;
      const { page, pageSize } = paginationModel;
      if (previousSearchTermRef.current !== searchTerm) {
         previousSearchTermRef.current = searchTerm;
         if (paginationModel.page !== 0) {
            setPaginationModel(prev => ({ ...prev, page: 0 }));
            return;
         }
      }
      fetchPageData(page + 1, pageSize, searchTerm);
      previousSearchTermRef.current = searchTerm;
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [paginationModel.page, paginationModel.pageSize, searchTerm, entityId]);

   // Focus the search input after data loads
   useEffect(() => {
      if (!initializedRef.current) return;
      const input = searchInputRef.current;
      const focused = document.activeElement;
      const canRestore = !focused || focused === document.body || focused.id === 'main-content';
      if (input && canRestore && !document.querySelector('[role="dialog"]')) {
         input.focus({ preventScroll: true });
         const caret = input.value.length;
         input.setSelectionRange(caret, caret);
      }
   }, [gridData.rows, searchInput]);

   return (
      <Box>
         <PageHeader
            title='Invoices'
            businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={v=>{setEntityId(v);setPaginationModel(p=>({...p,page:0}));}} />}
         />
         <Stack spacing={3}>
            {loadFailed && <LoadError message='Invoices could not be loaded.' onRetry={() => fetchPageData()} />}
            <PaginationGrid
               // Leaves room for the page header above the grid.
               passedHeight={window.innerHeight - 200}
               tableData={loadFailed ? { ...gridData, rows: [] } : gridData}
               emptyLabel={loadFailed ? 'Invoices could not be loaded.' : undefined}
               checkboxSelection={false}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/billing/invoices/selected/invoiceTransactions'}
               paginationModel={paginationModel}
               onPaginationModelChange={setPaginationModel}
               loading={loading}
               getRowId={getRowId}
               showQuickFilter={false}
               renderToolbarContent={() => <FilterToolbar>{searchField}</FilterToolbar>}
            />
         </Stack>
      </Box>
   );
}
