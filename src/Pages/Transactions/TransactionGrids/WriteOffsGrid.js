import { Alert, Box, Button, Snackbar, Stack } from '@mui/material';
import {isAdjustmentAdmin} from '../../../Components/AdminAdjustment';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import WriteOff from '../TransactionForms/AddTransaction/WriteOff';
import PlaylistRemoveIcon from '@mui/icons-material/PlaylistRemove';
import { SearchFilterToolbar } from '../../../Components/Design/FilterToolbar';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';
import { BusinessScopePicker, PageHeader } from '../../../Components/Design';

const DEFAULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

// The header's add action. The dialog closes on Cancel or after a successful save, which shows its message here.
function NewWriteOffAction({ customerData, setCustomerData, entityId }) {
   const [open, setOpen] = useState(false);
   const [success, setSuccess] = useState('');
   const close = useCallback(() => setOpen(false), []);
   return (
      <>
         <Button size='small' variant='contained' startIcon={<PlaylistRemoveIcon />} onClick={() => setOpen(true)}>
            Add write-off
         </Button>
         <GeneralDialog dialogTitle='Add write-off' openDialogWindow={open} onClose={close}>
            <WriteOff customerData={customerData} setCustomerData={setCustomerData} defaultEntityId={entityId} onSaved={message => {
               close();
               setSuccess(message);
            }} />
         </GeneralDialog>
         <Snackbar open={Boolean(success)} autoHideDuration={6000} onClose={() => setSuccess('')}>
            <Alert severity='success' onClose={() => setSuccess('')}>{success}</Alert>
         </Snackbar>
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

   useEffect(() => {
      const handler = setTimeout(() => setSearchTerm(prev => (prev === searchInput ? prev : searchInput)), SEARCH_DEBOUNCE_MS);
      return () => clearTimeout(handler);
   }, [searchInput]);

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
      const totalCount = activeWriteOffsData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;

      // A write-off's transaction_type is the kind of write-off, not a work entry type.
      const columns = filteredGrid.columns.map(c => (c.field === 'transaction_type' ? { ...c, exactHeader: 'Type' } : c));
      setGridData({ rows: filteredGrid.rows, columns, totalCount });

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
               <NewWriteOffAction customerData={customerData} setCustomerData={data => setCustomerData(data)} entityId={entityId} />
            )}
         />
         <Stack spacing={3}>
            {!admin && <Alert severity='info'>Only admins may apply, edit or remove write-offs.</Alert>}
            {loadFailed && <LoadError message='Write-offs could not be loaded.' onRetry={() => fetchPageData()} />}
            <SearchFilterToolbar label='Search write-offs' value={searchInput} onChange={setSearchInput} />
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
               fitHeaders
               fitSentLockLabels
               alwaysShowSentLock
            />
         </Stack>
      </Box>
   );
}
