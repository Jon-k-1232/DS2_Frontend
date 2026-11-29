import React, { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import { Autocomplete, TextField, Checkbox, Tooltip } from '@mui/material';
import { context } from '../../App';
import { fetchExclusions } from '../../Services/ApiCalls/AnalyticsCalls';
import LoadError from '../../Components/LoadError';

const storageKey = accountID => `ds2_analytics_exclude_${accountID}`;

const readStored = accountID => {
   try {
      const raw = window.sessionStorage.getItem(storageKey(accountID));
      if (!raw) return null;
      const ids = JSON.parse(raw);
      return Array.isArray(ids) ? ids.map(Number).filter(id => Number.isInteger(id) && id > 0) : null;
   } catch {
      return null;
   }
};

/**
 * Shared "filter out" control for the analytics pages.
 *
 * Loads the customer list + default-excluded ids once, renders a multi-select,
 * and persists the selection across the analytics section in sessionStorage —
 * so the firm's own related entities (LTDFH*, JFK&A, KFP, Jim Kimmel Insurance)
 * stay excluded by default while the user can add or remove any customer.
 *
 * Returns `{ ready, excludedIds, filter, exclusionsError }`. Pages gate their
 * data fetch on `ready`, pass `excludedIds` to the fetch (and include it in the
 * effect deps), drop `filter` into their toolbar and show `exclusionsError` (an
 * error with Retry, or null). `ready` stays false after a failed load unless
 * this session already holds a selection: without one the exclusions are unknown.
 */
export default function useExcludedCustomers() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [customers, setCustomers] = useState([]);
   const [excludedIds, setExcludedIds] = useState([]);
   const [ready, setReady] = useState(false);
   const [loadedAccount, setLoadedAccount] = useState(null);
   const [loadFailed, setLoadFailed] = useState(false);
   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      let cancelled = false;
      setReady(false);
      setLoadFailed(false);
      setCustomers([]);
      setExcludedIds([]);
      const load = async () => {
         try {
            const res = await fetchExclusions(accountID, userID);
            if (cancelled) return;
            if (!res?.exclusions) throw new Error(res?.message || 'Unable to load analytics exclusions.');
            const list = res.exclusions.customers || [];
            const defaults = res.exclusions.defaultExcludedIds || [];
            setCustomers(list);
            // Stored selection wins so the choice sticks across pages/reloads;
            // first visit falls back to the firm's default exclusions.
            const stored = readStored(accountID);
            setExcludedIds(stored ?? defaults);
            setReady(true);
         } catch (err) {
            if (cancelled) return;
            console.error('Error loading analytics exclusions:', err);
            const stored = readStored(accountID);
            setCustomers([]);
            setExcludedIds(stored ?? []);
            setLoadFailed(true);
            // Only a selection already made here is known without the server.
            setReady(stored !== null);
         } finally {
            if (!cancelled) setLoadedAccount(accountID);
         }
      };
      if (accountID && userID) load();
      return () => {
         cancelled = true;
      };
   }, [accountID, userID, attempt]);

   const handleChange = useCallback((_event, selected) => {
      const ids = selected.map(c => c.customer_id);
      setExcludedIds(ids);
      try {
         window.sessionStorage.setItem(storageKey(accountID), JSON.stringify(ids));
      } catch {
         // sessionStorage unavailable — selection is still live in state.
      }
   }, [accountID]);

   const value = useMemo(() => customers.filter(c => excludedIds.includes(c.customer_id)), [customers, excludedIds]);

   const filter = (
      <Tooltip disableInteractive title='Customers excluded from every analytics page. Defaults to the firm’s own related entities.'>
         <Autocomplete
            multiple
            disabled={loadFailed}
            size='small'
            limitTags={1}
            sx={{ minWidth: 280, maxWidth: 460 }}
            options={customers}
            value={value}
            onChange={handleChange}
            disableCloseOnSelect
            getOptionLabel={option => option.display_name || ''}
            isOptionEqualToValue={(option, val) => option.customer_id === val.customer_id}
            ChipProps={{ size: 'small' }}
            // Checkbox per option marks what's selected; multiple stays open while picking.
            renderOption={(props, option, { selected }) => {
               const { key, ...optionProps } = props;
               return (
                  <li key={option.customer_id} {...optionProps}>
                     <Checkbox size='small' style={{ marginRight: 8 }} checked={selected} />
                     {option.display_name}
                  </li>
               );
            }}
            // Collapsed (unfocused) the field shows the first name then "+N"; focus expands all.
            getLimitTagsText={more => `+${more}`}
            renderInput={params => <TextField {...params} label='Filter out (exclude)' variant='outlined' placeholder={value.length ? '' : 'None'} />}
         />
      </Tooltip>
   );

   const current = loadedAccount === accountID;
   const exclusionsError =
      current && loadFailed ? (
         <LoadError
            message={ready ? 'The exclusion list could not be loaded. Your saved exclusions still apply.' : 'The default exclusions could not be loaded, so the report has not been run.'}
            onRetry={() => setAttempt(n => n + 1)}
         />
      ) : null;

   return { ready: ready && current, excludedIds: current ? excludedIds : [], filter, exclusionsError };
}
