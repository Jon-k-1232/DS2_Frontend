import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import Checkbox from '@mui/material/Checkbox';
import { context } from '../../../App';
import { fetchAccountAutomations } from '../../../Services/ApiCalls/FetchCalls';
import { updateAccountAutomationSetting } from '../../../Services/ApiCalls/PutCalls';
import LoadError from '../../../Components/LoadError';
import { PageHeader, SectionSkeleton } from '../../../Components/Design';

// Named delivery chosen but nobody picked: this is never saved.
const needsRecipients = automation => !automation.sendToAll && automation.recipientUserIds.length === 0;

// A recipient with no email address can never receive the message.
const hasEmail = user => Boolean(String(user?.email || '').trim());
const filterByTyping = createFilterOptions();
const filterEmailOptions = (options, state) => filterByTyping(options.filter(hasEmail), state);

const AccountAutomations = () => {
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const [automations, setAutomations] = useState([]);
   const [availableUsers, setAvailableUsers] = useState([]);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState('');
   const [loadError, setLoadError] = useState('');
   const [updatingKeys, setUpdatingKeys] = useState({});
   const previousRecipientsRef = useRef({});

   const loadAutomations = useCallback(async () => {
      setLoading(true);
      setError('');
      setLoadError('');
      try {
         const response = await fetchAccountAutomations(accountID, userID, token);
         if (response.status !== 200) {
            setLoadError(response.message || 'Unable to load automation settings.');
         } else {
            const normalizedAutomations = (response.automations || []).map(automation => {
               const recipientUserIds = Array.isArray(automation.recipientUserIds) ? automation.recipientUserIds : [];
               return {
                  ...automation,
                  recipientUserIds,
                  sendToAll: recipientUserIds.length === 0
               };
            });
            setAutomations(normalizedAutomations);
            setAvailableUsers(response.availableUsers || []);
            previousRecipientsRef.current = {};
         }
      } catch (err) {
         setLoadError(err?.response?.data?.message || err.message || 'Unable to load automation settings.');
      } finally {
         setLoading(false);
      }
   }, [accountID, token, userID]);

   useEffect(() => {
      loadAutomations();
   }, [loadAutomations]);

   const handleToggle = async automation => {
      const { key, isEnabled } = automation;
      const nextValue = !isEnabled;
      const previousState = {
         ...automation,
         recipientUserIds: [...automation.recipientUserIds],
         sendToAll: automation.sendToAll
      };

      setError('');
      setAutomations(prev => prev.map(item => (item.key === key ? { ...item, isEnabled: nextValue } : item)));
      setUpdatingKeys(prev => ({ ...prev, [key]: true }));

      try {
         const response = await updateAccountAutomationSetting(accountID, userID, { automationKey: key, isEnabled: nextValue }, token);
         if (response.status !== 200) {
            throw new Error(response.message || 'Unable to update automation setting.');
         }

         const updatedAutomation = response.automation || {};
         setAutomations(prev =>
            prev.map(item => {
               if (item.key !== key) return item;
               const isEnabled = updatedAutomation.isEnabled ?? nextValue;
               // An unsaved "no one picked yet" choice stays on screen.
               if (needsRecipients(item)) return { ...item, isEnabled };
               const recipientUserIds = Array.isArray(updatedAutomation.recipientUserIds) ? updatedAutomation.recipientUserIds : [...item.recipientUserIds];
               return { ...item, isEnabled, recipientUserIds, sendToAll: recipientUserIds.length === 0 };
            })
         );
      } catch (err) {
         setAutomations(prev => prev.map(item => (item.key === key ? previousState : item)));
         setError(err?.response?.data?.message || err.message || 'Unable to update automation setting.');
      } finally {
         setUpdatingKeys(prev => {
            const next = { ...prev };
            delete next[key];
            return next;
         });
      }
   };

   const updateRecipients = async (automationKey, nextRecipientUserIds, previousState) => {
      setUpdatingKeys(prev => ({ ...prev, [automationKey]: true }));

      try {
         const response = await updateAccountAutomationSetting(accountID, userID, { automationKey, recipientUserIds: nextRecipientUserIds }, token);
         if (response.status !== 200) {
            throw new Error(response.message || 'Unable to update automation recipients.');
         }

         const updatedAutomation = response.automation || {};
         const recipientUserIds = Array.isArray(updatedAutomation.recipientUserIds) ? updatedAutomation.recipientUserIds : [...nextRecipientUserIds];
         setAutomations(prev => prev.map(item => (item.key === automationKey ? { ...item, recipientUserIds, sendToAll: recipientUserIds.length === 0 } : item)));
      } catch (err) {
         setAutomations(prev => prev.map(item => (item.key === automationKey ? previousState : item)));
         setError(err?.response?.data?.message || err.message || 'Unable to update automation recipients.');
      } finally {
         setUpdatingKeys(prev => {
            const next = { ...prev };
            delete next[automationKey];
            return next;
         });
      }
   };

   const handleRecipientsChange = async (automation, selectedOptions) => {
      const key = automation.key;
      const previousState = {
         ...automation,
         recipientUserIds: [...automation.recipientUserIds],
         sendToAll: automation.sendToAll
      };
      const nextRecipientUserIds = selectedOptions.map(option => option.userId);

      setError('');
      setAutomations(prev =>
         prev.map(item =>
            item.key === key
               ? {
                    ...item,
                    recipientUserIds: nextRecipientUserIds,
                    sendToAll: false
                 }
               : item
         )
      );

      // An empty list means "all active users" to the server, so it is saved only
      // when that is chosen with its own switch.
      if (!nextRecipientUserIds.length) return;

      await updateRecipients(key, nextRecipientUserIds, previousState);
   };

   const handleSendToAllToggle = async automation => {
      const key = automation.key;
      const currentlySendingToAll = automation.sendToAll;
      const previousState = {
         ...automation,
         recipientUserIds: [...automation.recipientUserIds],
         sendToAll: automation.sendToAll
      };

      setError('');

      if (!currentlySendingToAll) {
         previousRecipientsRef.current[key] = [...automation.recipientUserIds];
         setAutomations(prev =>
            prev.map(item =>
               item.key === key
                  ? {
                       ...item,
                       recipientUserIds: [],
                       sendToAll: true
                    }
                  : item
            )
         );
         await updateRecipients(key, [], previousState);
         return;
      }

      const restored = previousRecipientsRef.current[key] || [];
      setAutomations(prev =>
         prev.map(item =>
            item.key === key
               ? {
                    ...item,
                    recipientUserIds: restored,
                    sendToAll: false
                 }
               : item
         )
      );

      if (!restored.length) return;

      await updateRecipients(key, restored, previousState);
   };

   const userOptions = useMemo(
      () =>
         (availableUsers || []).map(user => ({
            ...user,
            label: user.displayName || 'Unnamed User'
         })),
      [availableUsers]
   );

   return (
      <Stack spacing={2} sx={{ p: { xs: 2, md: 3 } }}>
         {/* The header carries its own bottom margin; the stack supplies the spacing here. */}
         <Box sx={{ '& > div': { mb: 0 } }}>
            <PageHeader title='Automations' />
         </Box>

         {error && (
            <Alert severity='error' onClose={() => setError('')}>
               {error}
            </Alert>
         )}

         {loading ? (
            <SectionSkeleton label='Loading automations' />
         ) : loadError ? (
            <LoadError message={loadError} onRetry={loadAutomations} />
         ) : automations.length ? (
            <Stack spacing={2}>
               {automations
                  .filter(a => a.key !== 'ai_training_weekly_upload')
                  .map(automation => {
                     const recipientsDisabled = automation.sendToAll;
                     const selectedOptions = userOptions.filter(option => automation.recipientUserIds.includes(option.userId));
                     return (
                        <Paper key={automation.key} variant='outlined' sx={{ p: 2, borderRadius: 2 }}>
                           <Stack spacing={2}>
                              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent='space-between' alignItems={{ xs: 'flex-start', sm: 'center' }}>
                                 <Stack spacing={0.5}>
                                    <Typography variant='subtitle1'>{automation.label}</Typography>
                                    <Typography variant='body2' color='text.secondary'>
                                       {automation.description}
                                    </Typography>
                                 </Stack>
                                 <Stack direction='row' spacing={1} alignItems='center'>
                                    <Switch
                                       color='primary'
                                       checked={Boolean(automation.isEnabled)}
                                       onChange={() => handleToggle(automation)}
                                       disabled={Boolean(updatingKeys[automation.key])}
                                       inputProps={{ 'aria-label': `${automation.label} automation toggle` }}
                                    />
                                    <Typography variant='body2' color='text.secondary'>
                                       {automation.isEnabled ? 'On' : 'Off'}
                                    </Typography>
                                 </Stack>
                              </Stack>

                              {automation.key !== 'ai_training_weekly_upload' && (
                                 <>
                                    <FormControlLabel
                                       control={
                                          <Switch color='primary' checked={recipientsDisabled} onChange={() => handleSendToAllToggle(automation)} disabled={Boolean(updatingKeys[automation.key])} />
                                       }
                                       label='Send to all active users with email addresses'
                                    />

                                    <Autocomplete
                                       multiple
                                       disableCloseOnSelect
                                       clearOnBlur={false}
                                       selectOnFocus
                                       // Only people who can receive email are offered in the list. A
                                       // saved recipient without one stays a chip, so it can be removed.
                                       options={userOptions}
                                       filterOptions={filterEmailOptions}
                                       disabled={recipientsDisabled || Boolean(updatingKeys[automation.key])}
                                       value={selectedOptions}
                                       onChange={(event, value) => handleRecipientsChange(automation, value)}
                                       getOptionLabel={option => option.label}
                                       ListboxProps={{
                                          style: { maxHeight: 280 }
                                       }}
                                       sx={{ width: { xs: '100%', md: 360 } }}
                                       renderOption={(props, option, { selected }) => (
                                          <li {...props}>
                                             <Checkbox size='small' checked={selected} sx={{ mr: 1 }} />
                                             <Stack>
                                                <Typography variant='body2'>{option.label}</Typography>
                                                {option.email && (
                                                   <Typography variant='caption' color='text.secondary'>
                                                      {option.email}
                                                   </Typography>
                                                )}
                                             </Stack>
                                          </li>
                                       )}
                                       renderInput={params => (
                                          <TextField
                                             {...params}
                                             size='small'
                                             label='Select specific recipients'
                                             placeholder='Choose team members'
                                             helperText={
                                                recipientsDisabled
                                                   ? 'Currently goes to all active users. Turn off “Send to all” to limit delivery to specific people.'
                                                   : needsRecipients(automation)
                                                   ? undefined
                                                   : 'Only the selected users will receive this automation.'
                                             }
                                          />
                                       )}
                                       noOptionsText='No team members available.'
                                    />

                                    {needsRecipients(automation) && (
                                       <Alert severity='warning'>
                                          Not saved. Pick at least one person, or choose All active users with the “Send to all active users” switch. Until then, the last saved recipients still apply.
                                       </Alert>
                                    )}
                                 </>
                              )}
                           </Stack>
                        </Paper>
                     );
                  })}
            </Stack>
         ) : (
            <Alert severity='info'>No automations are currently available for configuration.</Alert>
         )}
      </Stack>
   );
};

export default AccountAutomations;
