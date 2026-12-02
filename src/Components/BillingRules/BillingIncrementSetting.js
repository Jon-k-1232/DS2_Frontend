import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Button, CircularProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { context } from '../../App';
import { entitiesCall, entityError } from '../../Services/ApiCalls/BillingEntitiesCalls';
import { putEntityBillingIncrement } from '../../Services/ApiCalls/BillingRulesCalls';
import { BILLING_INCREMENTS, billingIncrement, billingIncrementLabel } from '../../Pages/Transactions/TransactionForms/AddTransaction/FormSubComponents/TimeTrackingIncrements';
import LoadError from '../LoadError';
import { REASON_MAX, SETTINGS_REASON_MIN, canEditBillingRules, reasonValid, rulesError, trimmedReason } from './ruleHelpers';

/**
 * Billing increment for one business (billing_entities.billing_increment_minutes).
 * Admins change it with the page's "Reason for change"; others only see it.
 * Mount with `key={entityId}` so nothing carries over between businesses.
 */
export default function BillingIncrementSetting({ entityId, reason = '', disabled = false }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const canEdit = canEditBillingRules(loggedInUser);
   const id = Number(entityId);

   const [state, setState] = useState(null); // { name, value }
   const [choice, setChoice] = useState(null);
   const [loadError, setLoadError] = useState('');
   const [error, setError] = useState('');
   const [message, setMessage] = useState('');
   const [busy, setBusy] = useState(false);
   const gate = useRef(false);
   const seq = useRef(0);

   const load = useCallback(async () => {
      const mine = ++seq.current;
      setLoadError('');
      try {
         const data = await entitiesCall();
         if (mine !== seq.current) return;
         const entity = (data?.entities || []).find(e => Number(e.billing_entity_id) === id);
         if (!entity) throw new Error('This business was not returned. Please retry.');
         const value = billingIncrement(entity.billing_increment_minutes);
         setState({ name: entity.name, value });
         setChoice(value);
      } catch (e) {
         if (mine === seq.current) setLoadError(entityError(e));
      }
   }, [id]);

   useEffect(() => {
      load();
      return () => {
         seq.current += 1;
      };
   }, [load]);

   const save = async () => {
      if (gate.current) return;
      setMessage('');
      if (!reasonValid(reason, SETTINGS_REASON_MIN)) {
         setError(`Enter a reason for change (${SETTINGS_REASON_MIN} to ${REASON_MAX} characters) before saving the billing increment.`);
         return;
      }
      gate.current = true;
      setBusy(true);
      setError('');
      const billingIncrementMinutes = choice;
      try {
         await putEntityBillingIncrement(accountID, userID, { entityId: id, billingIncrementMinutes, reason: trimmedReason(reason) });
         setState(s => ({ ...s, value: billingIncrementMinutes }));
         setMessage(`Saved for ${state.name}.`);
      } catch (e) {
         setError(rulesError(e));
      } finally {
         gate.current = false;
         setBusy(false);
      }
   };

   return (
      <Paper variant='outlined' sx={{ p: 2 }}>
         <Stack spacing={1}>
            <Typography variant='h6'>Billing increment</Typography>
            {loadError && <LoadError message={`Could not load the billing increment: ${loadError}`} onRetry={load} />}
            {!state && !loadError && <Typography variant='body2'>Loading…</Typography>}
            {state && !canEdit && <Typography>{billingIncrementLabel(state.value)}</Typography>}
            {state && canEdit && (
               <>
                  <TextField
                     select
                     size='small'
                     label='Billing increment'
                     value={choice}
                     disabled={disabled || busy}
                     onChange={e => {
                        setMessage('');
                        setError('');
                        setChoice(Number(e.target.value));
                     }}
                     helperText='Saved with the reason for change entered above.'
                     sx={{ maxWidth: 420 }}
                  >
                     {BILLING_INCREMENTS.map(minutes => <MenuItem key={minutes} value={minutes}>{billingIncrementLabel(minutes)}</MenuItem>)}
                  </TextField>
                  <Button variant='outlined' onClick={save} disabled={disabled || busy || choice === state.value} sx={{ alignSelf: 'start' }} aria-busy={busy || undefined} startIcon={busy ? <CircularProgress size={16} color='inherit' /> : undefined}>
                     Save billing increment
                  </Button>
               </>
            )}
            <Typography variant='body2' color='text.secondary'>
               Time entered or changed for this business is rounded up to this increment. Saved lines keep their hours until their time is changed.
            </Typography>
            {error && <Alert severity='error'>{error}</Alert>}
            {message && <Alert severity='success'>{message}</Alert>}
         </Stack>
      </Paper>
   );
}
