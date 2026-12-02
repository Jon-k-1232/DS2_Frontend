import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, InputAdornment } from '@mui/material';
import PaginationGrid from '../../../Components/DataGrids/PaginationGrid';
import NewCustomer from '../CustomerForms/AddCustomer/NewCustomer';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { Fragment, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { fetchCustomers } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import LoadError from '../../../Components/LoadError';
import { FilterToolbar, PageHeader } from '../../../Components/Design';
import DialogFormContext, { useFormActionsRegistry } from '../../../Components/Dialogs/DialogFormContext';

const DEFAULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

// The header's add action. The form opens in a dialog and stays open until it is closed.
// Each opening is its own session with a fresh form. The close callback given to the
// form closes only the session that received it, so a save still pending from an
// earlier, cancelled opening cannot close (and discard) a later one.
function AddClientAction({ children }) {
   const titleId = useId();
   const [open, setOpen] = useState(false);
   const [session, setSession] = useState(0);
   const sessionRef = useRef(0);
   const openDialog = () => {
      sessionRef.current += 1;
      setSession(sessionRef.current);
      setOpen(true);
   };
   const closeSession = id => () => {
      if (sessionRef.current === id) setOpen(false);
   };
   const close = useCallback(() => setOpen(false), []);
   // A host like GeneralDialog: a form that renders FormActions gets its footer here, with this Cancel.
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();
   const dialogForm = useMemo(() => ({ onCancel: close, registerFormActions, footerNode }), [close, registerFormActions, footerNode]);
   return (
      <>
         <Button size='small' variant='contained' startIcon={<AddIcon />} onClick={openDialog}>
            Add client
         </Button>
         <Dialog aria-labelledby={titleId} maxWidth='md' fullWidth open={open} onClose={close}>
            <DialogTitle id={titleId}>Add client</DialogTitle>
            <DialogContent>
               <DialogFormContext.Provider value={dialogForm}>
                  <Fragment key={session}>{typeof children === 'function' ? children(closeSession(session)) : children}</Fragment>
               </DialogFormContext.Provider>
            </DialogContent>
            {hasFormActions ? (
               <DialogActions ref={footerRef} sx={{ px: 3, pb: 2 }} />
            ) : (
               <DialogActions>
                  <Button variant='text' onClick={close}>Cancel</Button>
               </DialogActions>
            )}
         </Dialog>
      </>
   );
}

export default function Customers({ customerData, setCustomerData }) {
   const { accountID, userID, token } = useContext(context).loggedInUser;

   const [gridData, setGridData] = useState({ rows: [], columns: [], totalCount: 0 });
   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [loading, setLoading] = useState(false);
   const [searchInput, setSearchInput] = useState('');
   const [searchTerm, setSearchTerm] = useState('');
   const [loadFailed, setLoadFailed] = useState(false);
   const [savedTick, setSavedTick] = useState(0);

   // Request counter: a page fetch resolving after a newer one must be dropped.
   // Typing that has not been committed by the debounce sends no replacement
   // request, so it must not discard the answer for the committed search.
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
            placeholder='Search clients'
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
            aria-label='Search clients'
         />
      ),
      [searchInput, stopToolbarKeyEvent]
   );

   const arrayOfColumnNames = [
      'customer_id',
      'business_name',
      'customer_name',
      'display_name',
      'customer_street',
      'customer_city',
      'customer_state',
      'customer_zip',
      'customer_phone',
      'is_billable',
      'is_recurring',
      'is_customer_active'
   ];
   const getRowId = useCallback(row => row.customer_id || row.id, []);

   const applyFilteredGrid = activeCustomerData => {
      if (!activeCustomerData?.grid) return;
      const filteredGrid = filterGridByColumnName(activeCustomerData.grid, arrayOfColumnNames);
      const totalCount = activeCustomerData.pagination?.totalItems ?? filteredGrid.rows.length ?? 0;

      // A page response never writes back to the search box or page controls.
      setGridData({ rows: filteredGrid.rows, columns: filteredGrid.columns, totalCount, loaded: true });
   };

   // First mount: always fetch a clean page 1 with no search.
   // Deliberately ignore any cached customersList that may have a stale
   // search term — otherwise navigating back from a customer profile
   // re-populates the search bar with the previous term, which triggers an
   // extra refetch and makes the table flicker between cached and fresh
   // results.
   useEffect(() => {
      if (initializedRef.current) return;
      if (!accountID || !userID || !token) return;
      initializedRef.current = true;
      previousSearchTermRef.current = '';
      fetchPageData(1, DEFAULT_PAGE_SIZE, '');
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token]);

   // Reference-directory patches invalidate this query; a directory is never
   // a grid page, and a save cannot replace a filtered/paged table with it.
   // A saved client also lands here (savedTick): when its response patched the
   // directory the revision moves in the same commit, so the two triggers are
   // one effect run and one read; when it did not, savedTick alone refreshes.
   useEffect(()=>{
      if(initializedRef.current && (customerData?.customersList?.activeCustomerData?.revision || savedTick))fetchPageData();
      // eslint-disable-next-line react-hooks/exhaustive-deps
   },[customerData?.customersList?.activeCustomerData?.revision, savedTick]);

   const fetchPageData = async (page = paginationModel.page + 1, pageSize = paginationModel.pageSize, searchValue = searchTerm) => {
      if (!accountID || !userID || !token) return;
      const request = ++requestRef.current;
      setLoading(true);
      setLoadFailed(false);
      try {
         const response = await fetchCustomers(accountID, userID, token, page, pageSize, searchValue);
         if (request !== requestRef.current) return;
         // A failed fetch resolves with an error status and an empty grid.
         if (response?.status >= 400) {
            setLoadFailed(true);
            return;
         }
         if (response?.customersList?.activeCustomerData) {
            const { customersList } = response;
            applyFilteredGrid(customersList.activeCustomerData);
            // Page data stays local to this grid. Writing it into the shared
            // customerData context replaced the full active-customers list
            // (initialBlob) with the current 20-row page, which silently
            // emptied the customer dropdowns on the payment/transaction/
            // write-off forms until the next full reload.
         }
      } catch (error) {
         console.error('Error fetching customers:', error);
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
   }, [paginationModel.page, paginationModel.pageSize, searchTerm]);

   useEffect(() => {
      if (!initializedRef.current) return;
      // A delayed grid response must not steal typing from an open form.
      if (document.querySelector('[role="dialog"]')) return;
      const input = searchInputRef.current;
      const focused = document.activeElement;
      const canRestore = !focused || focused === document.body || focused.id === 'main-content';
      if (input && canRestore && !document.querySelector('[role="dialog"]')) {
         input.focus({ preventScroll: true });
         const caret = input.value.length;
         input.setSelectionRange(caret, caret);
      }
   }, [gridData.rows, searchInput]);

   // No count until a page has loaded, so a pending or failed read never shows as zero clients.
   const clientCount = gridData.loaded && !loadFailed ? `${Number(gridData.totalCount).toLocaleString('en-US')} ${Number(gridData.totalCount) === 1 ? 'client' : 'clients'}` : undefined;

   return (
      <Box>
         <PageHeader
            title='Clients'
            subtitle={clientCount}
            actions={
               <AddClientAction>
                  {close => (
                     <NewCustomer
                        hostFooter
                        customerData={customerData}
                        setCustomerData={data => setCustomerData(data)}
                        onSuccess={() => {
                           close();
                           // The refresh effect reads the grid's current page and
                           // search, even when the save resolves long after its form rendered.
                           setSavedTick(tick => tick + 1);
                        }}
                     />
                  )}
               </AddClientAction>
            }
         />
         <Stack spacing={3}>
            {loadFailed && <LoadError message='Clients could not be loaded.' onRetry={() => fetchPageData()} />}
            <PaginationGrid
               tableData={loadFailed ? { ...gridData, rows: [] } : gridData}
               emptyLabel={loadFailed ? 'Clients could not be loaded.' : undefined}
               checkboxSelection={false}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={row => `/clients/${row.customer_id}/statements`}
               paginationModel={paginationModel}
               onPaginationModelChange={setPaginationModel}
               loading={loading}
               getRowId={getRowId}
               showQuickFilter={false}
               renderToolbarContent={() => <FilterToolbar>{searchField}</FilterToolbar>}
               // Leaves room for the page header above the grid.
               passedHeight={window.innerHeight - 200}
            />
         </Stack>
      </Box>
   );
}
