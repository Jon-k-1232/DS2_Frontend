import {sameEntity} from '../../../../../Components/BillingEntities/EntityPicker';
import { useState, useEffect, useContext } from 'react';
import { TextField, Autocomplete, Grid, Typography } from '@mui/material';
import LoadError from '../../../../../Components/LoadError';
import { entitiesCall } from '../../../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchCustomerRetainerAndPrepaymentList } from '../../../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../../../App';
import { formatDate } from '../../../../../Components/Design/gridFormatters';
import SplitOptionLabel from '../../../../../Components/SplitOptionLabel';

// Retainer balances are stored as negative credits; show the amount available as a positive dollar figure.
export const remainingLabel = amount => {
   const value = Math.abs(Number(amount));
   return `Remaining: ${amount !== undefined && amount !== null && Number.isFinite(value) ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—'}`;
};

const describeRetainer = option => [option.display_name, option.type_of_hold, formatDate(option.created_at)].filter(Boolean).join(' · ');

export default function RetainerSelection({ selectedItems, setSelectedItems, inGrid = false }) {
   const { selectedCustomer, selectedRetainer } = selectedItems;

   const { accountID, userID, token } = useContext(context).loggedInUser;

   // The last answer, tagged with its client so another client's funds are never offered.
   const [result, setResult] = useState({ customerId: null, rows: [], error: '' });
   const [attempt, setAttempt] = useState(0);
   const answered = Boolean(selectedCustomer) && result.customerId === selectedCustomer.customer_id;
   const customerRetainersAndPrePayments = answered ? result.rows : [];
   const loadError = answered ? result.error : '';

   // Only the chosen business's funds can be applied; say so when the client holds more elsewhere.
   const { entityId } = selectedItems;
   const otherBusinessIds = entityId
      ? [...new Set(customerRetainersAndPrePayments.filter(r => r.billing_entity_id != null && !sameEntity(r, entityId)).map(r => Number(r.billing_entity_id)))]
      : [];
   const hasOtherBusinesses = otherBusinessIds.length > 0;
   // null until the business list answers; empty if it could not be read.
   const [businesses, setBusinesses] = useState(null);
   useEffect(() => {
      if (!hasOtherBusinesses) return;
      let cancelled = false;
      const fetchBusinesses = async () => {
         try {
            const data = await entitiesCall();
            if (!cancelled) setBusinesses(data?.entities || []);
         } catch (err) {
            if (!cancelled) setBusinesses([]);
         }
      };
      fetchBusinesses();
      return () => {
         cancelled = true;
      };
   }, [hasOtherBusinesses, accountID]);
   const otherBusinessNames = otherBusinessIds
      .map(id => customerRetainersAndPrePayments.find(r => Number(r.billing_entity_id) === id)?.billing_entity_name
         || businesses?.find(b => Number(b.billing_entity_id) === id)?.name
         || (businesses && 'another business'))
      .filter(Boolean);

   // Fetch retainers based on the selected customer
   useEffect(() => {
      if (!selectedCustomer) return;
      let cancelled = false;
      const customerId = selectedCustomer.customer_id;
      const fetchRetainers = async () => {
         try {
            const data = await fetchCustomerRetainerAndPrepaymentList(accountID, userID, customerId, token);
            if (!cancelled) setResult({ customerId, rows: data?.activeRetainerData?.activeRetainers || [], error: '' });
         } catch (err) {
            if (!cancelled) setResult({ customerId, rows: [], error: err.message || 'Request failed.' });
         }
      };
      fetchRetainers();
      return () => {
         cancelled = true;
      };
      // eslint-disable-next-line
   }, [selectedCustomer, attempt]);

   if (!loadError && !customerRetainersAndPrePayments.length) return null;
   const field = (
      <Grid item xs={12} sm={6}>
         {loadError && (
            <LoadError message={`Retainers and prepayments for ${selectedCustomer.display_name || 'this client'} could not be checked. ${loadError}`} onRetry={() => setAttempt(n => n + 1)} />
         )}
         {customerRetainersAndPrePayments.length > 0 && (
            <Autocomplete
               fullWidth
               size='small'
               value={selectedRetainer || null}
               isOptionEqualToValue={(option, value) => Number(option.retainer_id) === Number(value.retainer_id)}
               onChange={(event, value) => setSelectedItems({ ...selectedItems, selectedRetainer: value })}
               getOptionLabel={option => `${describeRetainer(option)} ${remainingLabel(option.current_amount)}`}
               renderOption={(props, option) => (
                  <li {...props}>
                     <SplitOptionLabel alignLeft={describeRetainer(option)} alignRight={remainingLabel(option.current_amount)} />
                  </li>
               )}
               options={entityId ? customerRetainersAndPrePayments.filter(r => sameEntity(r, entityId)) : []}
               noOptionsText={entityId ? 'No options' : 'Choose a billing business first'}
               renderInput={params => (
                  <TextField
                     {...params} fullWidth size='small'
                     label='Apply Retainer or Pre-Payment'
                     variant='outlined'
                     helperText="If a prepayment has been made or there is a retainer for this client's job, select the prepayment or retainer that should apply."
                  />
               )}
            />
         )}
         {otherBusinessNames.length > 0 && (
            <Typography variant='caption' color='text.secondary' sx={{ mt: 0.5 }}>
               This client also has retainers under {[...new Set(otherBusinessNames)].join(', ')}.
            </Typography>
         )}
      </Grid>
   );
   return inGrid ? field : <Grid container spacing={2}>{field}</Grid>;
}
