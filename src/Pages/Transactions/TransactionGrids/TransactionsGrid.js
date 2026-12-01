import { Navigate, useSearchParams } from 'react-router-dom';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import { Fragment, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, InputAdornment } from '@mui/material';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import ServerExportMenu from '../../../Components/DataGrids/ServerExportMenu';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import amountFilterOperators from '../../../Components/DataGrids/amountFilterOperators';
import Charge from '../TransactionForms/AddTransaction/Charge';
import Time from '../TransactionForms/AddTransaction/Time';
import MoreTimeIcon from '@mui/icons-material/MoreTime';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import SearchIcon from '@mui/icons-material/Search';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { fetchTransactions, exportAllTransactions } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';
import { BusinessScopePicker, dateColumn, formatDate, formatMoney, hoursColumn, moneyColumn, PageHeader, recordDate } from '../../../Components/Design';

const DEFAULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const TRANSACTION_COLUMNS = [
   'transaction_id',
   'customer_id',
   'customer_name',
   'transaction_type',
   'quantity',
   'unit_cost',
   'total_transaction',
   'customer_invoice_id',
   'retainer_id',
   'is_transaction_billable',
   'is_excess_to_subscription',
   'transaction_date',
   'created_at',
   'logged_for_user_name',
   'job_description',
   'general_work_description',
   'detailed_work_description'
];

const MONEY_FIELDS = ['unit_cost', 'total_transaction'];
// A billing increment can be a fraction of an hour such as 0.1667, so up to four decimals are kept.
const quantityFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const formatQuantity = value => (String(value ?? '').trim() && Number.isFinite(Number(value)) ? quantityFormat.format(Number(value)) : '—');

// Right-aligns a number and changes only what the cell shows. The column stays a text column, so its text filters,
// sorting and exports use the stored value; the shared amount operators add number comparisons.
const shownNumber = (column, helper, format) => {
   const { align, headerAlign, cellClassName } = helper(column);
   return {
      ...column,
      align,
      headerAlign,
      cellClassName,
      renderCell: ({ value }) => format(value),
      filterOperators: amountFilterOperators(),
      valueParser: value => value
   };
};

// Each shown row's values as received: calendar date columns read the saved day from here.
const receivedRows = new WeakMap();
const calendarLabel = value => value && formatDate(value, { calendarDate: true });
const CALENDAR_FILTERS = formattedFilterOperators(calendarLabel);
// Filters match a timestamp's full local time, or the short day the cell shows. Blank stays blank for "is empty".
const timestampFilters = () => {
   const full = formattedFilterOperators(recordDate);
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
      if (MONEY_FIELDS.includes(field)) return shownNumber(column, moneyColumn, formatMoney);
      if (field === 'quantity') return shownNumber(column, hoursColumn, formatQuantity);
      // Exports keep the full time.
      if (field === 'created_at') return { ...dateColumn(column), valueFormatter: ({ value }) => recordDate(value), filterOperators: TIMESTAMP_FILTERS };
      if (field !== 'transaction_date') return column;
      return {
         ...dateColumn({ ...column, calendarDate: true }),
         valueGetter: ({ row }) => receivedRows.get(row)?.[field],
         // The cell shows the saved day; exports also keep a time that is not midnight.
         valueFormatter: ({ value }) => recordDate(value, { calendarDate: true }),
         // No tooltip: a calendar date has no time of day.
         renderCell: ({ value }) => calendarLabel(value) || '—',
         filterOperators: CALENDAR_FILTERS
      };
   });

// The header's add actions. Each form opens in a dialog and stays open until it is closed.
function HeaderActions({ actions }) {
   const titleId = useId();
   const [openIndex, setOpenIndex] = useState(null);
   const close = () => setOpenIndex(null);
   return actions.map(({ label, dialogTitle, variant, Icon, form }, index) => (
      <Fragment key={label}>
         <Button size='small' variant={variant} startIcon={<Icon />} onClick={() => setOpenIndex(index)}>
            {label}
         </Button>
         <Dialog aria-labelledby={`${titleId}-${index}`} maxWidth='md' fullWidth open={openIndex === index} onClose={close}>
            <DialogTitle id={`${titleId}-${index}`}>{dialogTitle}</DialogTitle>
            <DialogContent>{form}</DialogContent>
            <DialogActions>
               <Button onClick={close}>Cancel</Button>
            </DialogActions>
         </Dialog>
      </Fragment>
   ));
}

export default function TransactionsGrid({ customerData, setCustomerData }) {
   const [searchParams,setSearchParams]=useSearchParams();
   // Bulk review receipts identify the transaction before its client ID is known.
   const linkedId = searchParams.get('transactionId');
   const initialSearch = /^\d+$/.test(linkedId) ? linkedId : '';
   const closeTime=()=>{const next=new URLSearchParams(searchParams);next.delete('entry');setSearchParams(next,{replace:true});};
   const { accountID, userID, token } = useContext(context).loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [gridData, setGridData] = useState({ rows: [], columns: [], totalCount: 0 });
   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [loading, setLoading] = useState(false);
   const [exportingAll, setExportingAll] = useState(false);
   const [searchInput, setSearchInput] = useState(initialSearch);
   const [searchTerm, setSearchTerm] = useState(initialSearch);
   const [loadFailed, setLoadFailed] = useState(false);

   const requestRef = useRef(0);
   const initializedRef = useRef(false);
   const previousSearchTermRef = useRef('');
   const searchInputRef = useRef(null);

   useEffect(() => {
      const handler = setTimeout(() => {
         setSearchTerm(prev => (prev === searchInput ? prev : searchInput));
      }, SEARCH_DEBOUNCE_MS);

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
            placeholder='Search transactions'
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
            aria-label='Search transactions'
         />
      ),
      [searchInput, stopToolbarKeyEvent]
   );

   const headerActions = [
      {
         label: 'New charge',
         dialogTitle: 'New Charge',
         variant: 'outlined',
         Icon: LibraryAddIcon,
         form: <Charge customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      },
      {
         label: 'Add Time',
         dialogTitle: 'Add Time',
         variant: 'contained',
         Icon: MoreTimeIcon,
         form: <Time customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      }
   ];

   const getTransactionRowId = useCallback(row => row.transaction_id || row.id, []);

   // `scope` is the business the rows were read for; none means all businesses.
   const applyFilteredGrid = (activeTransactionsData, syncQuery = false, scope = null) => {
      // `grid` is rebuilt on every read, so it is read once.
      const grid = activeTransactionsData?.grid;
      if (!grid) return;

      const filteredGrid = filterGridByColumnName(grid, TRANSACTION_COLUMNS, { oneBusiness: Boolean(scope) });
      filteredGrid.rows.forEach((row, index) => receivedRows.set(row, grid.rows[index]));
      const totalCount = activeTransactionsData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;

      setGridData({
         rows: filteredGrid.rows,
         columns: formatColumns(filteredGrid.columns),
         totalCount
      });

      // Query controls only hydrate from the initial context-supplied page —
      // a later page response must not resync them out from under live input.
      if (!syncQuery) return;
      const nextPageSize = activeTransactionsData.pagination?.limit || activeTransactionsData.pagination?.pageSize || DEFAULT_PAGE_SIZE;
      const nextPageIndex = (activeTransactionsData.pagination?.page || activeTransactionsData.pagination?.currentPage || 1) - 1;
      const normalizedSearch = activeTransactionsData.searchTerm ?? '';

      setSearchTerm(prev => (prev === normalizedSearch ? prev : normalizedSearch));
      // Don't echo the server-trimmed term back into the live input — it drops
      // a trailing space (or stomps characters typed since this fetch went
      // out) on every keystroke's round trip. Only resync when the server's
      // value reflects something other than our own request's trim.
      if (normalizedSearch !== searchTerm.trim()) {
         setSearchInput(normalizedSearch);
      }

      setPaginationModel(prev => {
         const nextModel = {
            page: nextPageIndex >= 0 ? nextPageIndex : 0,
            pageSize: nextPageSize
         };
         return prev.page === nextModel.page && prev.pageSize === nextModel.pageSize ? prev : nextModel;
      });
   };

   useEffect(() => {
      // Already initialized: treat a later customerData?.transactionsList
      // change as a signal that something mutated shared state elsewhere, and
      // re-fetch this grid's own current page/search rather than rendering
      // whatever page-shaped object that mutation happened to write.
      if (initializedRef.current) {
         fetchPageData(paginationModel.page + 1, paginationModel.pageSize, searchTerm);
         return;
      }
      const activeTransactionsData = customerData?.transactionsList?.activeTransactionsData;
      if (!activeTransactionsData) return;

      if (!initialSearch) applyFilteredGrid(activeTransactionsData, true);
      initializedRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [customerData?.transactionsList]);

   // Initial fetch on mount when there's no transactions data yet
   useEffect(() => {
      if (initializedRef.current) return;
      const hasData = Boolean(customerData?.transactionsList?.activeTransactionsData);
      if (!hasData && accountID && userID && token) {
         fetchPageData(1, DEFAULT_PAGE_SIZE, initialSearch);
         initializedRef.current = true;
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token]);

   // Listen for global transaction updates (e.g., after submitting Time/Charge) and refresh current page
   useEffect(() => {
      const handler = () => {
         const { page, pageSize } = paginationModel;
         fetchPageData(page + 1, pageSize, searchTerm);
      };

      window.addEventListener('transactions:updated', handler);
      return () => window.removeEventListener('transactions:updated', handler);
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [paginationModel.page, paginationModel.pageSize, searchTerm, accountID, userID, token,entityId]);

   const handleExportAllTransactions = useCallback(async () => {
      if (!accountID || !userID || !token) return;
      setExportingAll(true);
      try {
         const normalizedSearch = searchTerm.trim();
         await exportAllTransactions(accountID, userID, token, normalizedSearch,entityId);
      } catch (error) {
         console.error('Error exporting all transactions:', error);
         window.alert('Unable to export all transactions. Please try again.');
      } finally {
         setExportingAll(false);
      }
   }, [accountID, userID, token, searchTerm,entityId]);

   const renderExportComponent = useCallback(
      () => (
         <ServerExportMenu
            onExportAll={handleExportAllTransactions}
            exportingAll={exportingAll}
            labels={{ exportAll: 'Export All Transactions', exportFiltered: 'Export Available', print: 'Print' }}
         />
      ),
      [handleExportAllTransactions, exportingAll]
   );

   const fetchPageData = async (page = paginationModel.page + 1, pageSize = paginationModel.pageSize, searchValue = searchTerm) => {
      if (!accountID || !userID || !token) return;

      const request = ++requestRef.current;
      setLoading(true);
      setLoadFailed(false);
      try {
         const response = await fetchTransactions(accountID, userID, token, page, pageSize, searchValue, entityId);
         if (request !== requestRef.current) return;

         // A failed fetch resolves with an error status and an empty grid.
         if (response?.status >= 400) {
            setLoadFailed(true);
            return;
         }
         if (response?.transactionsList?.activeTransactionsData) {
            const { transactionsList } = response;
            applyFilteredGrid(transactionsList.activeTransactionsData, false, entityId);
            // Grid-local only — never write a page into shared customerData.
         }
      } catch (error) {
         console.error('Error fetching transactions:', error);
         if (request === requestRef.current) setLoadFailed(true);
      } finally {
         if (request === requestRef.current) setLoading(false);
      }
   };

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

   const linkedRow = linkedId && linkedId === searchInput && gridData.rows.find(row => String(row.transaction_id) === linkedId);
   if (linkedRow?.customer_id) {
      return <Navigate replace to={`/work/entries/${linkedRow.customer_id}/${linkedId}/edit`} />;
   }

   return (
      <Box>
         <PageHeader
            title='Work entries'
            // Search shares the header row with the business picker, and wraps with it on a narrow screen.
            businessPicker={<>
               {searchField}
               <BusinessScopePicker label='Billing business' all value={entityId} onChange={v=>{requestRef.current++;setEntityId(v);setPaginationModel(p=>({...p,page:0}));}} />
            </>}
            actions={<HeaderActions actions={headerActions} />}
         />
         <Stack spacing={3}>
            {searchParams.get('entry')==='time' && <GeneralDialog dialogTitle='Add Time' openDialogWindow onClose={closeTime}><Time customerData={customerData} setCustomerData={setCustomerData}/></GeneralDialog>}
            {loadFailed && <LoadError message='Charges and time could not be loaded.' onRetry={() => fetchPageData()} />}
            <PaginationGrid
               // Leaves room for the page header above the grid.
               passedHeight={window.innerHeight - 200}
               tableData={loadFailed ? { ...gridData, rows: [] } : gridData}
               emptyLabel={loadFailed ? 'Charges and time could not be loaded.' : undefined}
               checkboxSelection={false}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/work/entries/editTransaction'}
               paginationModel={paginationModel}
               onPaginationModelChange={setPaginationModel}
               loading={loading}
               getRowId={getTransactionRowId}
               showQuickFilter={false}
               renderExport={renderExportComponent}
            />
         </Stack>
      </Box>
   );
}
