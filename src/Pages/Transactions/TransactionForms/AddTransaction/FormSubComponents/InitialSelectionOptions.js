import useJobSearch from '../../../../../Components/Lookups/useJobSearch';
import useJobChoices from '../../../../../Components/Lookups/useJobChoices';
import {useCustomerChoices} from '../../../../../Components/Lookups/CustomerPicker';
import clientMenuOptions from '../../../../../Components/Lookups/clientMenuOptions';
import EntityPicker from '../../../../../Components/BillingEntities/EntityPicker';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Grid, Box, Stack, Tooltip, IconButton, TextField, Autocomplete } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import AutoCompleteWithDialog from '../../../../../Components/Dialogs/AutoCompleteWithDialog';
import NewJob from '../../../../Jobs/JobForms/AddJob/NewJob';
import NewCustomer from '../../../../Customer/CustomerForms/AddCustomer/NewCustomer';
import { getOpenInvoicesForPayment } from '../../../../../Services/SharedFunctions';
import { formatMoney } from '../../../../../Components/Design/gridFormatters';
import SplitOptionLabel from '../../../../../Components/SplitOptionLabel';

export default function InitialSelectionOptions({
   customerData,
   selectedItems,
   setSelectedItems,
   customerProfileData,
   invoicePickerDisabled = false,
   invoicePickerHint,
   setCustomerData,
   passedSelectedDate,
   page,
   children,
   preferredEntityId,
   awaitingPreferredEntity = false,
   showTeamMember = true,
   // Optional, from forms that validate on submit: messages for the failing fields (entity, date, customer, job, teamMember) and a ref to the client input.
   fieldErrors = {},
   customerInputRef
}) {
   // Combine data from various sources
   const combinedData = { ...customerData, ...selectedItems, ...customerProfileData };
   const { selectedCustomer, selectedJob, selectedTeamMember, selectedDate, selectedInvoice } = combinedData;

   const activeUsers = combinedData.teamMembersList?.activeUserData?.activeUsers || [];
   const customerInvoiceData = combinedData.customerInvoiceData?.customerInvoices || [];


   const [jobSearch,setJobSearch,jobScope]=useJobSearch(selectedCustomer?.customer_id,selectedItems.entityId);
   const manualEntityId = useRef(null);
   const [customerSearch,setCustomerSearch]=useState('');
   const clients=useCustomerChoices(customerData,customerSearch,selectedCustomer?.customer_id);
   const reviewRows = customerData?.reviewClientRows;
   const reviewOptions = useMemo(() => {
      if (!reviewRows) return null;
      return clientMenuOptions(clients.remote ? [...reviewRows, ...clients.rows] : clients.rows);
   }, [reviewRows, clients.remote, clients.rows]);
   const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
   const [jobDialogOpen, setJobDialogOpen] = useState(false);

   // Local date state to mirror parent's selectedDate
   const [dateValue, setDateValue] = useState(dayjs());

   // Whenever parent updates selectedDate (like on load), sync local state
   useEffect(() => {
      if (selectedDate) {
         setDateValue(selectedDate);
      } else {
         setDateValue(dayjs());
      }
   }, [selectedDate]);

   // If there's a passedSelectedDate, we can also sync that to the parent once
   useEffect(() => {
      if (passedSelectedDate) {
         setSelectedItems(prev => ({
            ...prev,
            selectedDate: dayjs(passedSelectedDate)
         }));
      }
      // eslint-disable-next-line
   }, [passedSelectedDate]);

   // Called when user changes the date
   const handleDateChange = newDate => {
      setDateValue(newDate);
      setSelectedItems(prev => ({
         ...prev,
         selectedDate: dayjs(newDate)
      }));
   };

   // Called when user selects a new Customer, Invoice, Job, TeamMember, etc.
   const handleAutocompleteChange = (key, value) => {
      // If the user picks a new customer, only reset specific fields if desired.
      // For instance, reset 'selectedJob', but keep 'minutes', 'selectedDate', etc.
      if (key === 'selectedCustomer') {
         const chosenEntityId = manualEntityId.current;
         setSelectedItems(prev => ({
            ...prev,
            [key]: value,
            entityId: prev.entityLocked || prev.entityId === chosenEntityId ? prev.entityId : null,
            customerInvoicesID:null,
            selectedJob: null,
            // An invoice belongs to one customer — carrying the selection across
            // a customer switch posted payments against the wrong customer's invoice.
            selectedInvoice: null,
            selectedRetainer: null,
            foundInvoiceID: null
            // preserve everything else
         }));
         return;
      }

      // If the user picks a new invoice, reset the job (optional)
      if (key === 'selectedInvoice') {
         setSelectedItems(prev => ({
            ...prev,
            [key]: value,
            selectedJob: null
         }));
         return;
      }

      // Otherwise, just set the chosen field
      setSelectedItems(prev => ({ ...prev, [key]: value }));
   };

   const handleEntityChange = (entityId, chosenBusiness) => {
      manualEntityId.current = chosenBusiness ? entityId : null;
      setSelectedItems(prev => ({
         ...prev,
         entityId,
         ...(prev.entityId && prev.entityId !== entityId ? { selectedJob: null, selectedInvoice: null, selectedRetainer: null, foundInvoiceID: null, customerInvoicesID: null } : {})
      }));
   };

   const [externalJobBump,setExternalJobBump]=useState(0);
   const jobChoices=useJobChoices(page==='Retainer'||page==='WriteOff'?undefined:selectedCustomer?.customer_id,selectedItems.entityId,jobSearch,externalJobBump,selectedJob?.customer_job_id);
   const customerJobs=jobChoices.rows,refreshingJobsLocal=jobChoices.loading;
   const fetchJobsForCustomer=()=>setExternalJobBump(n=>n+1);
   useEffect(()=>{const refresh=()=>setExternalJobBump(n=>n+1);window.addEventListener('jobs:updated',refresh);return()=>window.removeEventListener('jobs:updated',refresh);},[]);

   const jobAutoCompleteProps = {
      autoCompleteLabel: 'Select job',
      variant: 'outlined',
      disabled: !selectedCustomer,
      helperText: !selectedCustomer ? 'Choose a client first' : undefined,
      invalidText: fieldErrors.job,
      autoCompleteOptionsList: customerJobs,
      onSearch:setJobSearch,loading:jobChoices.loading,error:jobChoices.error,remote:true,
      onChangeKey: 'selectedJob',
      optionLabelProperty: 'job_description',
      valueTestProperty: 'customer_job_id',
      addedOptionLabel: 'Add job',
      selectedOption: selectedJob,
      handleAutocompleteChange
   };

   const customerAutoCompleteProps = {
      autoCompleteLabel: 'Select client',
      variant: 'outlined',
      invalidText: fieldErrors.customer,
      inputRef: customerInputRef,
      autoCompleteOptionsList: reviewOptions ? Array.from(reviewOptions.values(), option => option.client) : clients.rows,
      getOptionLabel: reviewOptions && (client => reviewOptions.get(String(client.customer_id))?.label || client.display_name),
      onSearch:setCustomerSearch,loading:clients.loading,error:clients.error,remote:clients.remote,
      onChangeKey: 'selectedCustomer',
      optionLabelProperty: 'display_name',
      valueTestProperty: 'customer_id',
      addedOptionLabel: 'Add client',
      selectedOption: selectedCustomer,
      handleAutocompleteChange
   };

   // Open invoices a payment may target — current chain(s) only. Older chains
   // were absorbed into the newest invoice's beginning balance; offering them
   // here is how payments used to vanish from future bills.
   const openInvoices = page === 'Payment' && !invoicePickerDisabled ? getOpenInvoicesForPayment(customerInvoiceData, selectedItems.entityId) : [];

   let invoiceEmptyText = 'No matching invoice';
   if (!selectedItems.entityId) invoiceEmptyText = 'Choose a billing business first';
   else if (!selectedCustomer) invoiceEmptyText = 'Select a client first';
   else if (!invoicePickerDisabled && !openInvoices.length) {
      invoiceEmptyText = 'No open invoice — the current statement shows $0 due. Record the funds as a retainer/prepayment, or audit the account.';
   }

   return (
      <LocalizationProvider dateAdapter={AdapterDayjs}>
         <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
               <EntityPicker disabled={selectedItems.entityLocked} value={selectedItems.entityId} preferredId={preferredEntityId || selectedItems.selectedJob?.billing_entity_id} awaitingPreference={awaitingPreferredEntity} ignoreSaved={page==='Payment'||page==='WriteOff'} errorText={selectedItems.entityLocked ? undefined : fieldErrors.entity} customerId={selectedItems.selectedCustomer?.customer_id} onChange={handleEntityChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
               <DatePicker
                  required
                  label='Select date'
                  maxDate={page === 'WriteOff' ? dayjs() : undefined}
                  value={dateValue}
                  onChange={handleDateChange}
                  slotProps={{ textField: { variant: 'outlined', size: 'small', fullWidth: true, ...(fieldErrors.date ? { error: true, helperText: fieldErrors.date } : {}) } }}
               />
            </Grid>
            <Grid item xs={12} sm={6} sx={{ '& > .MuiAutocomplete-root': { width: '100%' } }}>
               <AutoCompleteWithDialog dialogTitle='New client' dialogOpen={customerDialogOpen} setDialogOpen={setCustomerDialogOpen} autoCompleteProps={customerAutoCompleteProps}>
                  {/* NewCustomer is the child form for adding a new customer */}
                  <NewCustomer customerData={customerData} setCustomerData={setCustomerData} />
               </AutoCompleteWithDialog>
            </Grid>
            {page !== 'Retainer' && page !== 'WriteOff' && page !== 'Payment' && (
               <Grid item xs={12} sm={6}>
                  <Stack direction='row' alignItems='center' spacing={0.5}>
                     <Box sx={{ flex: 1, minWidth: 0, '& > .MuiAutocomplete-root': { width: '100%' } }}>
                        <AutoCompleteWithDialog
                           key={jobScope}
                           dialogTitle='New job'
                           dialogOpen={jobDialogOpen}
                           setDialogOpen={setJobDialogOpen}
                           autoCompleteProps={jobAutoCompleteProps}
                           onAdded={newJob => {
                              // Auto-select the just-created job so the user doesn't have
                              // to re-open the dropdown and find it manually.
                              if (newJob) handleAutocompleteChange('selectedJob', newJob);
                              setExternalJobBump(n => n + 1);
                           }}
                        >
                           <NewJob
                              customerData={customerData}
                              setCustomerData={data => setCustomerData(data)}
                              defaultCustomer={selectedCustomer}
                           />
                        </AutoCompleteWithDialog>
                     </Box>
                     <Tooltip title={selectedCustomer ? 'Refresh jobs list for this client' : 'Pick a client first'}>
                        <span>
                           <IconButton
                              size='small'
                              aria-label='Reload jobs for this client'
                              onClick={fetchJobsForCustomer}
                              disabled={!selectedCustomer || refreshingJobsLocal}
                              sx={{ alignSelf: 'flex-end', mb: 0.5 }}
                              color='primary'
                           >
                              <RefreshIcon fontSize='small' />
                           </IconButton>
                        </span>
                     </Tooltip>
                  </Stack>
               </Grid>
            )}
            {children}
            {page === 'Payment' && (
               <>
                  <Grid item xs={12} sm={6}>
                     <Autocomplete
                        fullWidth
                        size='small'
                        disabled={invoicePickerDisabled}
                        value={selectedInvoice || null}
                        isOptionEqualToValue={(option, value) => Number(option.customer_invoice_id) === Number(value.customer_invoice_id)}
                        onChange={(event, value) => handleAutocompleteChange('selectedInvoice', value)}
                        getOptionLabel={option => `${option.invoice_number} Remaining: ${formatMoney(option.remaining_balance_on_invoice)}`}
                        renderOption={(props, option) => (
                           <li {...props}>
                              <SplitOptionLabel alignLeft={option.invoice_number} alignRight={`Remaining: ${formatMoney(option.remaining_balance_on_invoice)}`} />
                           </li>
                        )}
                        options={openInvoices}
                        noOptionsText={invoiceEmptyText}
                        renderInput={params => <TextField {...params} fullWidth size='small' label='Select invoice for invoice payment' variant='outlined' helperText={selectedItems.entityId ? invoicePickerHint : invoiceEmptyText} />}
                     />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                     <Autocomplete
                        fullWidth
                        size='small'
                        key={jobScope}
                        value={selectedJob}
                        disabled={!selectedCustomer}
                        onChange={(event, value) => handleAutocompleteChange('selectedJob', value)}
                        getOptionLabel={option => option.job_description}
                        // Jobs for the selected customer (same source as the "Select Job"
                        // dropdown above) — this used to derive options from the selected
                        // invoice's transaction history, which relied on customerTransactionData
                        // / customerJobData that aren't populated on the Payment form, so the
                        // dropdown was always empty.
                        options={customerJobs || []}
                        onInputChange={(_,v,reason)=>{if(reason==='input'||reason==='clear')setJobSearch(v);}}
                        filterOptions={x=>x}
                        noOptionsText={selectedCustomer ? 'No jobs found for this client' : 'Select a client first'}
                        renderInput={params => (
                           <TextField
                              {...params} fullWidth size='small'
                              label='(Optional) select job for invoice payment'
                              variant='outlined'
                              helperText={selectedCustomer ? 'Optionally select a job on the selected invoice to make a job-specific payment' : 'Choose a client first'}
                           />
                        )}
                     />
                  </Grid>
               </>
            )}
            {showTeamMember && (
               <Grid item xs={12} sm={6}>
                  <Autocomplete
                     fullWidth
                     size='small'
                     value={selectedTeamMember}
                     onChange={(event, value) => handleAutocompleteChange('selectedTeamMember', value)}
                     getOptionLabel={option => option.user_name || option.display_name || ''}
                     options={activeUsers || []}
                     renderInput={params => <TextField {...params} fullWidth size='small' label='Select team member' variant='outlined' error={Boolean(fieldErrors.teamMember)} helperText={fieldErrors.teamMember} />}
                  />
               </Grid>
            )}
         </Grid>
      </LocalizationProvider>
   );
}
