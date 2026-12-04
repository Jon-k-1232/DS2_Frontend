import { LoadError, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import React, { useMemo, useState } from 'react';
import { Stack, LinearProgress, Button, Dialog, DialogTitle, DialogContent, DialogActions, IconButton } from '@mui/material';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import { DataGrid } from '@mui/x-data-grid';
import usePendingPaymentList from '../usePendingPaymentList';
import { getAllPaymentColumns } from '../components/PendingPaymentColumns';
import PaymentPdfPreview from '../components/PaymentPdfPreview';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../../../Components/DataGrids/pageSizes';

// The grid's page controls are secondary actions, so show them as outlined Previous/Next buttons.
export function OutlinedPaginationActions({ count, page, rowsPerPage, onPageChange, getItemAriaLabel, disabled, backIconButtonProps, nextIconButtonProps, className }) {
   const lastPage = count === -1 ? Infinity : Math.ceil(count / rowsPerPage) - 1;
   return (
      <Stack direction='row' spacing={1} className={className} sx={{ flexShrink: 0, ml: 2.5 }}>
         <Button variant='outlined' size='small' aria-label={getItemAriaLabel('previous', page)} title={getItemAriaLabel('previous', page)} {...backIconButtonProps} disabled={disabled || backIconButtonProps?.disabled || page === 0} onClick={event => onPageChange(event, page - 1)}>Previous</Button>
         <Button variant='outlined' size='small' aria-label={getItemAriaLabel('next', page)} title={getItemAriaLabel('next', page)} {...nextIconButtonProps} disabled={disabled || nextIconButtonProps?.disabled || page >= lastPage} onClick={event => onPageChange(event, page + 1)}>Next</Button>
      </Stack>
   );
}

export default function AllPaymentsTab() {
   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [viewFileName, setViewFileName] = useState(null);

   const {rows,totalCount,loading,error,loadData}=usePendingPaymentList({status: 'all', paginationModel});

   const columns = getAllPaymentColumns({ onViewFile: fileName => setViewFileName(fileName) });
   // Row actions in the grid are secondary, so its buttons default to outlined.
   const theme = useTheme();
   const gridTheme = useMemo(() => ({
      ...theme,
      components: { ...theme.components, MuiButton: { ...theme.components?.MuiButton, defaultProps: { ...theme.components?.MuiButton?.defaultProps, variant: 'outlined' } } }
   }), [theme]);

   return (
      <Stack spacing={2}>
         {error && <LoadError message={error} onRetry={loadData} />}
         {loading && (rows ? <LinearProgress aria-label='Refreshing payments' /> : <SectionSkeleton label='Loading payments' />)}
         {!error && rows && <ThemeProvider theme={gridTheme}><DataGrid
            localeText={{noRowsLabel: 'No imported payments. Use Upload to add a payment file.', noResultsOverlayLabel: 'No payments match these filters.'}}
            rows={rows}
            columns={columns}
            getRowId={row => row.payment_id}
            paginationModel={paginationModel}
            onPaginationModelChange={setPaginationModel}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            rowCount={totalCount}
            paginationMode='server'
            slotProps={{ pagination: { ActionsComponent: OutlinedPaginationActions } }}
            autoHeight
         /></ThemeProvider>}

         <Dialog open={Boolean(viewFileName)} onClose={() => setViewFileName(null)} maxWidth='lg' fullWidth>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
               {viewFileName}
               <IconButton aria-label='Close preview' onClick={() => setViewFileName(null)} size='small'>
                  <CloseIcon />
               </IconButton>
            </DialogTitle>
            <DialogContent sx={{ minHeight: 650, p: 2 }}>
               {viewFileName && <PaymentPdfPreview fileName={viewFileName} />}
            </DialogContent>
            <DialogActions>
               <Button variant='text' onClick={() => setViewFileName(null)}>Close</Button>
            </DialogActions>
         </Dialog>
      </Stack>
   );
}
