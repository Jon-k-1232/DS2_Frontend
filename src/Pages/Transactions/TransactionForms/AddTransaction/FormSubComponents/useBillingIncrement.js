import { useEffect, useState } from 'react';
import { entitiesCall, entityError } from '../../../../../Services/ApiCalls/BillingEntitiesCalls';
import { billingIncrement } from './TimeTrackingIncrements';

/**
 * The billing increment on the selected business's record. `increment` is null
 * until that record has been read: no business selected, still loading, a failed
 * lookup, or an answer without the business. An answer for a previously selected
 * business is never applied to the current one.
 */
export default function useBillingIncrement(entityId) {
   const [loaded, setLoaded] = useState(null); // { entityId, increment, error }
   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      if (!entityId) return undefined;
      let live = true;
      const load = async () => {
         try {
            const data = await entitiesCall();
            const entity = (data?.entities || []).find(e => Number(e.billing_entity_id) === Number(entityId));
            if (!entity) throw new Error('This business was not returned. Please retry.');
            if (live) setLoaded({ entityId, increment: billingIncrement(entity.billing_increment_minutes), error: '' });
         } catch (e) {
            if (live) setLoaded({ entityId, increment: null, error: entityError(e) });
         }
      };
      load();
      return () => {
         live = false;
      };
   }, [entityId, attempt]);

   const current = entityId && loaded && Number(loaded.entityId) === Number(entityId) ? loaded : null;

   return {
      increment: current?.increment || null,
      error: current?.error || '',
      retry: () => {
         setLoaded(null);
         setAttempt(n => n + 1);
      }
   };
}

/** Why a new or repriced duration cannot be saved yet, or null once the business's record is read. */
export const billingIncrementError = (billing, entityId) => {
   if (!entityId) return 'Choose a billing business before saving time.';
   if (billing.increment) return null;
   if (billing.error) return `The time was not saved because this business's billing increment could not be loaded. ${billing.error}`;
   return "This business's billing increment is still loading. Submit again in a moment.";
};
