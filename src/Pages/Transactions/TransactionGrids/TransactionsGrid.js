import { Navigate, useSearchParams } from 'react-router-dom';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import EntityPicker from '../../../Components/BillingEntities/EntityPicker';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, TextField, InputAdornment } from '@mui/material';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import ServerExportMenu from '../../../Components/DataGrids/ServerExportMenu';
import Charge from '../TransactionForms/AddTransaction/Charge';
import Time from '../TransactionForms/AddTransaction/Time';
import MoreTimeIcon from '@mui/icons-material/MoreTime';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import SearchIcon from '@mui/icons-material/Search';
import palette from '../../../Theme/palette';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { fetchTransactions, exportAllTransactions } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';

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
            variant='standard'
            inputRef={searchInputRef}
            InputProps={{
               startAdornment: (
                  <InputAdornment position='start'>
                     <SearchIcon fontSize='small' />
                  </InputAdornment>
               )
            }}
            // The top margin centres the shorter search field on the picker's input.
            sx={{ minWidth: 220, mt: 0.5 }}
            aria-label='Search transactions'
         />
      ),
      [searchInput, stopToolbarKeyEvent]
   );

   const gridButtons = [
      {
         dialogTitle: 'New Charge',
         tooltipText: 'New charge',
         icon: () => <LibraryAddIcon style={{ color: palette.primary.main }} />,
         component: () => <Charge customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      },
      {
         dialogTitle: 'Add Time',
         tooltipText: 'Add Time',
         icon: () => <MoreTimeIcon style={{ color: palette.primary.main }} />,
         component: () => <Time customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      }
   ];

   const getTransactionRowId = useCallback(row => row.transaction_id || row.id, []);

   // `scope` is the business the rows were read for; none means all businesses.
   const applyFilteredGrid = (activeTransactionsData, syncQuery = false, scope = null) => {
      if (!activeTransactionsData?.grid) return;

      const filteredGrid = filterGridByColumnName(activeTransactionsData.grid, TRANSACTION_COLUMNS, { oneBusiness: Boolean(scope) });
      const totalCount = activeTransactionsData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;

      setGridData({
         rows: filteredGrid.rows,
         columns: filteredGrid.columns,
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
      <Stack spacing={3}>
         {searchParams.get('entry')==='time' && <GeneralDialog dialogTitle='Add Time' openDialogWindow onClose={closeTime}><Time customerData={customerData} setCustomerData={setCustomerData}/></GeneralDialog>}
         {loadFailed && <LoadError message='Charges and time could not be loaded.' onRetry={() => fetchPageData()} />}
         <PaginationGrid
            title='Charges and Time'
            passedHeight={window.innerHeight - 140}
            tableData={loadFailed ? { ...gridData, rows: [] } : gridData}
            emptyLabel={loadFailed ? 'Charges and time could not be loaded.' : undefined}
            checkboxSelection={false}
            enableSingleRowClick
            rowSelectionOnly
            arrayOfButtons={gridButtons}
            routeToPass={'/work/entries/editTransaction'}
            paginationModel={paginationModel}
            onPaginationModelChange={setPaginationModel}
            loading={loading}
            getRowId={getTransactionRowId}
            showQuickFilter={false}
            // Side by side; the top padding leaves room for the picker's floating label.
            renderToolbarContent={() => <Stack direction='row' spacing={2} alignItems='flex-start' sx={{ pt: 1.5 }}>{searchField}<EntityPicker all value={entityId} onChange={v=>{requestRef.current++;setEntityId(v);setPaginationModel(p=>({...p,page:0}));}} /></Stack>}
            renderExport={renderExportComponent}
         />
      </Stack>
   );
}
