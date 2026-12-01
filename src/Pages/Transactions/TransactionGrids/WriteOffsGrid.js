import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, InputAdornment } from '@mui/material';
import {isAdjustmentAdmin} from '../../../Components/AdminAdjustment';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import amountFilterOperators from '../../../Components/DataGrids/amountFilterOperators';
import WriteOfffrom '../TransactionForms/AddTransaction/WriteOff';
import PlaylistRemoveIcon from '@mui/icons-material/PlaylistRemove';
import SearchIcon from '@mui/icons-material/Search';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';
import { BusinessScopePicker, dateColumn, FilterToolbar, formatDate, formatMoney, moneyColumn, PageHeader, recordDate } from '../../../Components/Design';

const DEFAULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

// Dollars on screen, right-aligned. The column stays a text column, so its text filters, sorting and exports use the
// stored amount; the shared amount operators add number comparisons.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return {
      ...column,
      align,
      headerAlign,
      cellClassName,
      renderCell: ({ value }) => formatMoney(value),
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
      if (field === 'writeoff_amount') return amountColumn(column);
      // Exports keep the full time.
      if (field === 'created_at') return { ...dateColumn(column), valueFormatter: ({ value }) => recordDate(value), filterOperators: TIMESTAMP_FILTERS };
      if (field !== 'writeoff_date') return column;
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

// The header's add action. The form opens in a dialog and stays open until it is closed.
function NewWriteOffAction({ children }) {
   const titleId = useId();
   const [open, setOpen] = useState(false);
   return (
      <>
         <Button size='small' variant='contained' startIcon={<PlaylistRemoveIcon />} onClick={() => setOpen(true)}>
            New write-off
         </Button>
         <Dialog aria-labelledby={titleId} maxWidth='md' fullWidth open={open} onClose={() => setOpen(false)}>
            <DialogTitle id={titleId}>New Write Off</DialogTitle>
            <DialogContent>{children}</DialogContent>
            <DialogActions>
               <Button onClick={() => setOpen(false)}>Cancel</Button>
            </DialogActions>
         </Dialog>
      </>
   );
}

export default function WriteOffsGrid({ customerData, setCustomerData }) {
   const { accountID, userID, token, accessLevel } = useContext(context).loggedInUser;

   const admin=isAdjustmentAdmin(accessLevel);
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
            placeholder='Search write-offs'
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
            aria-label='Search write-offs'
         />
      ),
      [searchInput, stopToolbarKeyEvent]
   );

   const arrayOfColumnNames = [
      'writeoff_id',
      'customer_id',
      'customer_invoice_id',
      'customer_job_id',
      'customer_name',
      'job_description',
      'writeoff_amount',
      'transaction_type',
      'writeoff_date',
      'created_at',
      'created_by_user_name',
      'writeoff_reason',
      'note'
   ];
   const getRowId = useCallback(row => row.writeoff_id || row.id, []);

   // `scope` is the business the rows were read for; none means all businesses.
   const applyFilteredGrid = (activeWriteOffsData, syncQuery = false, scope = null) => {
      // `grid` is rebuilt on every read, so it is read once.
      const grid = activeWriteOffsData?.grid;
      if (!grid) return;
      const filteredGrid = filterGridByColumnName(grid, arrayOfColumnNames, { oneBusiness: Boolean(scope) });
      filteredGrid.rows.forEach((row, index) => receivedRows.set(row, grid.rows[index]));
      const totalCount = activeWriteOffsData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;

      setGridData({ rows: filteredGrid.rows, columns: formatColumns(filteredGrid.columns), totalCount });

      // Query controls only hydrate from the initial context-supplied page.
      if (!syncQuery) return;
      const nextPageSize = activeWriteOffsData.pagination?.limit || activeWriteOffsData.pagination?.pageSize || DEFAULT_PAGE_SIZE;
      const nextPageIndex = (activeWriteOffsData.pagination?.page || activeWriteOffsData.pagination?.currentPage || 1) - 1;
      const normalizedSearch = activeWriteOffsData.searchTerm ?? '';

      setSearchTerm(prev => (prev === normalizedSearch ? prev : normalizedSearch));
      // Don't echo the server-trimmed term back into the live input — it drops
      // a trailing space (or stomps characters typed since this fetch went
      // out) on every keystroke's round trip. Only resync when the server's
      // value reflects something other than our own request's trim.
      if (normalizedSearch !== searchTerm.trim()) {
         setSearchInput(normalizedSearch);
      }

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
      const activeWriteOffsData = customerData?.writeOffsList?.activeWriteOffsData;
      if (!activeWriteOffsData) return;
      applyFilteredGrid(activeWriteOffsData, true);
      initializedRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [customerData?.writeOffsList]);

   useEffect(() => {
      if (initializedRef.current) return;
      const hasData = Boolean(customerData?.writeOffsList?.activeWriteOffsData);
      if (!hasData && accountID && userID && token) {
         fetchPageData(1, DEFAULT_PAGE_SIZE, '');
         initializedRef.current = true;
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token]);

   const fetchPageData = async (page = paginationModel.page + 1, pageSize = paginationModel.pageSize, searchValue = searchTerm) => {
      if (!accountID || !userID || !token) return;
      const request = ++requestRef.current;
      setLoading(true);
      setLoadFailed(false);
      try {
         const response = await fetchWriteOffs(accountID, userID, token, page, pageSize, searchValue, entityId);
         if (request !== requestRef.current) return;
         // A failed fetch resolves with an error status and an empty grid.
         if (response?.status >= 400) {
            setLoadFailed(true);
            return;
         }
         if (response?.writeOffsList?.activeWriteOffsData) {
            const { writeOffsList } = response;
            applyFilteredGrid(writeOffsList.activeWriteOffsData, false, entityId);
            // Grid-local only — never write a page into shared customerData.
         }
      } catch (error) {
         console.error('Error fetching write-offs:', error);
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



   return (
      <Box>
         <PageHeader
            title='Write-offs'
            businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={v=>{requestRef.current++;setEntityId(v);setPaginationModel(p=>({...p,page:0}));}} />}
            actions={admin && (
               <NewWriteOffAction>
                  <WriteOff customerData={customerData} setCustomerData={data => setCustomerData(data)} />
               </NewWriteOffAction>
            )}
         />
         <Stack spacing={3}>
            {!admin && <Alert severity='info'>Only admins may apply, edit or remove write-offs.</Alert>}
            {loadFailed && <LoadError message='Write-offs could not be loaded.' onRetry={() => fetchPageData()} />}
            <PaginationGrid
               // Leaves room for the page header above the grid.
               passedHeight={window.innerHeight - 200}
               tableData={loadFailed ? { ...gridData, rows: [] } : gridData}
               emptyLabel={loadFailed ? 'Write-offs could not be loaded.' : undefined}
               checkboxSelection={false}
               enableSingleRowClick={admin}
               rowSelectionOnly
               routeToPass={admin?'/receivables/write-offs/editWriteOff':undefined}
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
