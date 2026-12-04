import { LoadError, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import React, { useMemo, useState } from 'react';
import { Stack, LinearProgress, Button, TextField, Autocomplete, Dialog, DialogTitle, DialogContent, DialogActions, IconButton } from '@mui/material';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import { FilterToolbar } from '../../../../Components/Design';
import CloseIcon from '@mui/icons-material/Close';
import { DataGrid } from '@mui/x-data-grid';
import usePendingPaymentList from '../usePendingPaymentList';
import dayjs from 'dayjs';
import { getProcessedPaymentColumns } from '../components/PendingPaymentColumns';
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

const generateMonthOptions = () => {
   const options = [];
   const now = dayjs();
   for (let i = 0; i < 24; i++) {
      const date = now.subtract(i, 'month');
      options.push({
         label: date.format('MMMM YYYY'),
         month: date.month() + 1,
         year: date.year()
      });
   }
   return options;
};

export default function ProcessedPaymentsTab() {
   const monthOptions = generateMonthOptions();
   const [selectedMonth, setSelectedMonth] = useState(monthOptions[0]);
   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [viewFileName, setViewFileName] = useState(null);

   const {rows,totalCount,loading,error,loadData}=usePendingPaymentList({status: 'processed', paginationModel, month: selectedMonth?.month, year: selectedMonth?.year});

   const columns = getProcessedPaymentColumns({ onViewFile: fileName => setViewFileName(fileName) });
   // Row actions in the grid are secondary, so its buttons default to outlined.
   const theme = useTheme();
   const gridTheme = useMemo(() => ({
      ...theme,
      components: { ...theme.components, MuiButton: { ...theme.components?.MuiButton, defaultProps: { ...theme.components?.MuiButton?.defaultProps, variant: 'outlined' } } }
   }), [theme]);

   return (
      <Stack spacing={2}>
         <FilterToolbar embedded>
            <Autocomplete
               size='small'
               sx={{ width: 300, maxWidth: '100%' }}
               value={selectedMonth}
               onChange={(_, value) => {
                  setSelectedMonth(value);
                  setPaginationModel(prev => ({ ...prev, page: 0 }));
               }}
               options={monthOptions}
               getOptionLabel={option => option.label}
               isOptionEqualToValue={(option, value) => option.month === value?.month && option.year === value?.year}
               renderInput={params => <TextField {...params} label='Month' variant='outlined' size='small' />}
               disableClearable
            />
         </FilterToolbar>

         {error && <LoadError message={error} onRetry={loadData} />}
         {loading && (rows ? <LinearProgress aria-label='Refreshing payments' /> : <SectionSkeleton label='Loading payments' />)}
         {!error && rows && <ThemeProvider theme={gridTheme}><DataGrid
            localeText={{noRowsLabel: 'No processed payments for this month. Choose another month to see earlier payments.', noResultsOverlayLabel: 'No payments match these filters.'}}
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

         {/* PDF Viewer Dialog */}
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
