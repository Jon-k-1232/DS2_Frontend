import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Button, FormControlLabel, Paper, Stack, Switch, Typography } from '@mui/material';
import { context } from '../../App';
import { fetchBillingRules, putEntityBillUnlisted } from '../../Services/ApiCalls/BillingRulesCalls';
import ReasonDialog from './ReasonDialog';
import { SETTINGS_REASON_MIN, canEditBillingRules, rulesError } from './ruleHelpers';

/**
 * "Bill work types that aren't checked" (billing_entities.bill_unlisted_work)
 * for one business. Reads and writes are bound to the business they started for.
 */
export default function BillUnlistedSetting({ entityId }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const canEdit = canEditBillingRules(loggedInUser);
   const id = Number(entityId);

   const [state, setState] = useState(null); // { entityId, name, value }
   const [error, setError] = useState('');
   const [message, setMessage] = useState('');
   const [pending, setPending] = useState(null); // requested value awaiting a reason
   const current = useRef(id);
   const seq = useRef(0);
   current.current = id;

   const load = useCallback(async () => {
      const mine = ++seq.current;
      setError('');
      try {
         const data = await fetchBillingRules(accountID, userID, id);
         if (mine !== seq.current) return;
         if (Number(data?.entity?.billing_entity_id) !== id) throw new Error('The setting returned did not match this business. Please retry.');
         setState({ entityId: id, name: data.entity.name, value: data.entity.bill_unlisted_work !== false });
      } catch (e) {
         if (mine === seq.current) setError(rulesError(e));
      }
   }, [accountID, userID, id]);

   useEffect(() => {
      setState(null);
      setMessage('');
      setPending(null);
      if (Number.isFinite(id)) load();
      return () => {
         seq.current += 1;
      };
   }, [id, load]);

   const ready = state && state.entityId === id;

   const save = async reason => {
      const target = state.entityId;
      const name = state.name;
      const billUnlistedWork = pending;
      const result = await putEntityBillUnlisted(accountID, userID, { entityId: target, billUnlistedWork, reason });
      if (current.current !== target) return;
      const saved = result?.entity?.bill_unlisted_work;
      setState(s => (s && s.entityId === target ? { ...s, value: typeof saved === 'boolean' ? saved : billUnlistedWork } : s));
      setMessage(`Saved for ${name}.`);
      setPending(null);
   };

   // Keep the dialog wording stable while it animates closed.
   const asked = useRef(true);
   if (pending !== null) asked.current = pending;
   const description = asked.current
      ? `Work types without an explicit rule can now be billed for ${state?.name}. Explicit not-billable rules still apply.`
      : `Only work types checked Billable for ${state?.name} will be billed. Work types without an explicit rule will come in unbilled.`;

   return (
      <Paper variant='outlined' sx={{ p: 2 }}>
         <Stack spacing={1}>
            <Typography variant='h6'>Billable work types</Typography>
            {error && <Alert severity='error' action={<Button color='inherit' size='small' onClick={load}>Retry</Button>}>{`Could not load this setting: ${error}`}</Alert>}
            <FormControlLabel
               label="Bill work types that aren't checked"
               control={
                  <Switch
                     checked={Boolean(ready && state.value)}
                     disabled={!ready || !canEdit || pending !== null}
                     onChange={e => {
                        setMessage('');
                        setPending(e.target.checked);
                     }}
                  />
               }
            />
            <Typography variant='body2' color='text.secondary'>
               {!ready ? 'Loading…' : state.value ? 'Work types without a Billable rule are billed. Explicit not-billable rules still apply.' : 'Only work types checked Billable on the Work descriptions page are billed for this business.'}
            </Typography>
            {message && <Alert severity='success'>{message}</Alert>}
         </Stack>
         <ReasonDialog
            open={pending !== null}
            title={asked.current ? 'Bill unchecked work types' : 'Bill only checked work types'}
            description={description}
            minLength={SETTINGS_REASON_MIN}
            reasonLabel='Reason for this setting'
            onCancel={() => setPending(null)}
            onConfirm={save}
         />
      </Paper>
   );
}
