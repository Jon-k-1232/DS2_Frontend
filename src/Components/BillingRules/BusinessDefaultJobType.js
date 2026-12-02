import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { context } from '../../App';
import { fetchBillingRules, putEntityDefaultJobType } from '../../Services/ApiCalls/BillingRulesCalls';
import ReasonDialog from './ReasonDialog';
import { SETTINGS_REASON_MIN, canEditBillingRules, rulesError } from './ruleHelpers';

const NONE = '';

/**
 * Default job type for one business (billing_entities.default_job_type_id).
 * Tracker work for this business, for a client that has no job of this business
 * yet, gets a job of this type created automatically instead of waiting in Work
 * review. Only active job types whose category is not owned by another business
 * can be chosen (the server refuses the rest).
 */
export default function BusinessDefaultJobType({ entityId }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const canEdit = canEditBillingRules(loggedInUser);
   const id = Number(entityId);

   const [state, setState] = useState(null); // { entityId, name, value, options }
   const [error, setError] = useState('');
   const [message, setMessage] = useState('');
   const [pending, setPending] = useState(null); // { value } awaiting a reason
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
         const owners = new Map((data.jobCategories || []).map(c => [c.id, c.billingEntityId ?? null]));
         const labelOfType = t => (t.categoryLabel ? `${t.label} (${t.categoryLabel})` : t.label);
         const options = (data.jobTypes || [])
            .filter(t => t.active !== false)
            .filter(t => { const owner = owners.get(t.categoryId) ?? null; return owner === null || Number(owner) === id; })
            .map(t => ({ id: t.id, label: labelOfType(t) }));
         const value = data.entity.default_job_type_id ?? null;
         // A saved default that can no longer be chosen (inactive, or its category was reassigned) stays shown, not blanked.
         if (value !== null && !options.some(o => o.id === value)) {
            const saved = (data.jobTypes || []).find(t => t.id === value);
            options.push({ id: value, label: `${saved ? labelOfType(saved) : `Job type #${value}`} (inactive)`, saved: true });
         }
         setState({ entityId: id, name: data.entity.name, value, options });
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
   const labelOf = value => state?.options.find(o => o.id === value)?.label || (value == null ? 'None' : `Job type #${value}`);

   const save = async reason => {
      const target = state.entityId;
      const name = state.name;
      const defaultJobTypeId = pending.value;
      const result = await putEntityDefaultJobType(accountID, userID, { entityId: target, defaultJobTypeId, reason });
      if (current.current !== target) return;
      const saved = result?.default_job_type_id;
      setState(s => (s && s.entityId === target ? { ...s, value: saved === undefined ? defaultJobTypeId : saved } : s));
      setMessage(`Saved for ${name}.`);
      setPending(null);
   };

   // Keep the dialog wording stable while it animates closed.
   const asked = useRef(null);
   if (pending !== null) asked.current = pending.value;
   const description = asked.current == null
      ? `Tracker work for ${state?.name} will wait in Work review when the client has no job of this business.`
      : `Tracker work for ${state?.name} will create a “${labelOf(asked.current)}” job for a client that has no job of this business yet. Existing jobs are not changed.`;

   return (
      <Paper variant='outlined' sx={{ p: 2 }}>
         <Stack spacing={1}>
            <Typography variant='h6'>Default job type</Typography>
            {error && <Alert severity='error' action={<Button color='inherit' size='small' onClick={load}>Retry</Button>}>{`Could not load this setting: ${error}`}</Alert>}
            <TextField
               select
               size='small'
               label='Job for clients without one'
               InputLabelProps={{ shrink: true }}
               SelectProps={{ displayEmpty: true }}
               value={ready ? state.value ?? NONE : NONE}
               disabled={!ready || !canEdit || pending !== null}
               onChange={e => {
                  setMessage('');
                  const value = e.target.value === NONE ? null : Number(e.target.value);
                  if (value !== state.value) setPending({ value });
               }}
               sx={{ maxWidth: 420 }}
            >
               <MenuItem value={NONE}>None (hold the work for review)</MenuItem>
               {(ready ? state.options : []).filter(o => !o.saved || o.id === state.value).map(o => <MenuItem key={o.id} value={o.id}>{o.label}</MenuItem>)}
            </TextField>
            <Typography variant='body2' color='text.secondary'>
               {!ready ? 'Loading…' : state.value == null
                  ? 'Tracker work for a client with no job of this business waits in Work review.'
                  : 'Tracker work for a client with no job of this business creates this job automatically. Existing jobs are used first.'}
            </Typography>
            {message && <Alert severity='success'>{message}</Alert>}
         </Stack>
         <ReasonDialog
            open={pending !== null}
            title={asked.current == null ? 'Clear the default job type' : 'Set the default job type'}
            description={description}
            minLength={SETTINGS_REASON_MIN}
            reasonLabel='Reason for this setting'
            onCancel={() => setPending(null)}
            onConfirm={save}
         />
      </Paper>
   );
}
