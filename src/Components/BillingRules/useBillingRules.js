import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { context } from '../../App';
import { fetchBillingRules, putBillingRule, putCategoryBusiness } from '../../Services/ApiCalls/BillingRulesCalls';
import { canEditBillingRules, rulesError, sortEntities } from './ruleHelpers';

const LIST_FOR_KIND = { work_description: 'workDescriptions', job_type: 'jobTypes', job_category: 'jobCategories' };
const CHANGED_BUSINESS = 'The selected business changed before saving. Nothing was saved; please try again.';
const NOT_READY = 'Billable rules are not loaded for this business. Nothing was saved; please try again.';

/**
 * Records a saved rule locally. The row's inherited/effective values (and,
 * for a category, those of its job types) can't be known until the server is
 * re-read, so affected rows are marked `pending` and offer no control.
 */
const mergeRule = (data, kind, subjectId, isBillable) => {
   const list = LIST_FOR_KIND[kind];
   if (!data || !list) return data;
   const next = { ...data, [list]: (data[list] || []).map(item => (Number(item.id) === Number(subjectId) ? { ...item, rule: isBillable, pending: true } : item)) };
   if (kind === 'job_category') {
      next.jobTypes = (data.jobTypes || []).map(t => (Number(t.categoryId) === Number(subjectId) ? { ...t, pending: true } : t));
   }
   return next;
};

/**
 * Loads billing rules lazily for one selected business and keeps every write
 * bound to the business it was started for.
 *
 * - `ready` is true only when the loaded rules belong to the selected business,
 *   so a page never shows (or writes) one business's rules under another's name.
 * - Responses that arrive after a newer selection are ignored.
 * - A write's completion is applied only if its business is still selected;
 *   its message always names the business it was written for.
 */
export default function useBillingRules(initialEntityId = null) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const canEdit = canEditBillingRules(loggedInUser);

   const [selectedId, setSelectedId] = useState(initialEntityId);
   const [loaded, setLoaded] = useState(null); // { entityId, data }
   const [entities, setEntities] = useState([]);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState('');
   const [saving, setSaving] = useState(0);
   const [message, setMessage] = useState(null); // { severity, text }

   const seq = useRef(0);
   const selectedRef = useRef(initialEntityId);
   const mounted = useRef(true);

   const load = useCallback(async (entityId, { quiet = false } = {}) => {
      const mine = ++seq.current;
      if (!quiet) setLoading(true);
      setError('');
      try {
         const data = await fetchBillingRules(accountID, userID, entityId);
         if (!mounted.current || mine !== seq.current) return;
         const got = Number(data?.entity?.billing_entity_id);
         if (!Number.isFinite(got) || (entityId != null && got !== Number(entityId))) throw new Error('The rules returned did not match the selected business. Please retry.');
         if (selectedRef.current == null) {
            selectedRef.current = got;
            setSelectedId(got);
         }
         if (Array.isArray(data.entities) && data.entities.length) setEntities(sortEntities(data.entities));
         setLoaded({ entityId: got, data });
      } catch (e) {
         if (!mounted.current || mine !== seq.current) return;
         setError(rulesError(e));
      } finally {
         if (mounted.current && mine === seq.current) setLoading(false);
      }
   }, [accountID, userID]);

   useEffect(() => {
      mounted.current = true;
      load(selectedRef.current);
      return () => {
         mounted.current = false;
      };
   }, [load]);

   const select = useCallback(entityId => {
      const id = entityId == null || entityId === '' ? null : Number(entityId);
      if (id == null || id === selectedRef.current) return;
      selectedRef.current = id;
      setSelectedId(id);
      setMessage(null);
      load(id);
   }, [load]);

   const retry = useCallback(() => load(selectedRef.current), [load]);
   /** Re-read the selected business, e.g. after a new row was added elsewhere. */
   const refresh = useCallback(() => load(selectedRef.current, { quiet: true }), [load]);

   const ready = !loading && !error && Boolean(loaded) && selectedId != null && loaded.entityId === Number(selectedId);
   const data = ready ? loaded.data : null;
   const selectedEntity = entities.find(e => Number(e.billing_entity_id) === Number(selectedId)) || (ready ? data.entity : null);

   /**
    * `shared`: the change is not per-business (category ownership), so it is
    * applied to whichever business is loaded now and that business is re-read,
    * superseding any load that started before the write finished.
    */
   const writeFor = useCallback(async (entityId, entityName, write, applyLocal, { shared = false } = {}) => {
      // `saving` stays raised until the authoritative re-read finishes, so no
      // control is enabled over locally merged (possibly stale) values.
      // Resolves { saved: true } as soon as the write is accepted (the re-read goes
      // on in the background and keeps `saving` up), or { saved: false, message }
      // when the write failed.
      setSaving(n => n + 1);
      try {
         await write();
      } catch (e) {
         const text = `Not saved for ${entityName}: ${rulesError(e)}`;
         if (mounted.current) {
            setMessage({ severity: 'error', text });
            setSaving(n => n - 1);
         }
         return { saved: false, message: text };
      }
      (async () => {
         try {
            if (!mounted.current) return;
            setMessage({ severity: 'success', text: `Saved for ${entityName}.` });
            if (shared) {
               setLoaded(prev => (prev && applyLocal ? { ...prev, data: applyLocal(prev.data) } : prev));
               if (selectedRef.current != null) await load(selectedRef.current, { quiet: true });
            } else if (selectedRef.current === entityId) {
               setLoaded(prev => (prev && prev.entityId === entityId && applyLocal ? { ...prev, data: applyLocal(prev.data) } : prev));
               await load(entityId, { quiet: true });
            }
         } catch (e) {
            if (mounted.current) setMessage({ severity: 'error', text: `Not saved for ${entityName}: ${rulesError(e)}` });
         } finally {
            if (mounted.current) setSaving(n => n - 1);
         }
      })();
      return { saved: true };
   }, [load]);

   /** Starts a rule write for the business that is loaded right now. Resolves when the write is accepted or refused: { saved } (and a message when not saved). */
   const saveRule = useCallback(({ subjectKind, subjectId, isBillable, reason, expectedEntityId }) => {
      if (!ready || !canEdit) return Promise.resolve({ saved: false, message: NOT_READY });
      const entityId = loaded.entityId;
      if (expectedEntityId != null && Number(expectedEntityId) !== entityId) {
         setMessage({ severity: 'error', text: CHANGED_BUSINESS });
         return Promise.resolve({ saved: false, message: CHANGED_BUSINESS });
      }
      const entityName = loaded.data?.entity?.name || selectedEntity?.name || 'this business';
      return writeFor(
         entityId,
         entityName,
         () => putBillingRule(accountID, userID, { entityId, subjectKind, subjectId, isBillable, reason }),
         current => mergeRule(current, subjectKind, subjectId, isBillable)
      );
   }, [ready, canEdit, loaded, selectedEntity, writeFor, accountID, userID]);

   const saveCategoryBusiness = useCallback(({ categoryId, billingEntityId, reason, categoryLabel, expectedEntityId }) => {
      if (!ready || !canEdit) return Promise.resolve({ saved: false, message: NOT_READY });
      const entityId = loaded.entityId;
      if (expectedEntityId != null && Number(expectedEntityId) !== entityId) {
         setMessage({ severity: 'error', text: CHANGED_BUSINESS });
         return Promise.resolve({ saved: false, message: CHANGED_BUSINESS });
      }
      return writeFor(
         entityId,
         `category “${categoryLabel}”`,
         () => putCategoryBusiness(accountID, userID, { categoryId, billingEntityId, reason }),
         current => ({ ...current, jobCategories: (current.jobCategories || []).map(c => (Number(c.id) === Number(categoryId) ? { ...c, billingEntityId } : c)) }),
         { shared: true }
      );
   }, [ready, canEdit, loaded, writeFor, accountID, userID]);

   return {
      canEdit,
      entities,
      selectedId,
      selectedEntity,
      select,
      ready,
      loading,
      error,
      data,
      saving: saving > 0,
      actionsEnabled: ready && canEdit && saving === 0,
      message,
      clearMessage: () => setMessage(null),
      retry,
      refresh,
      saveRule,
      saveCategoryBusiness
   };
}
