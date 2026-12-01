import { useEffect, useState } from 'react';
import { sameEntity } from '../../../Components/BillingEntities/EntityPicker';
import { recurringCall, recurringError } from '../../../Services/ApiCalls/RecurringCalls';

// The client's active recurring plans at the selected business. A plan with no billing_entity_id belongs
// to the account default business. plans is null until the list has been read.
export default function useRecurringPlans(customerId, entityId, isDefault) {
   const [result, setResult] = useState({});
   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      if (!customerId) return;
      let live = true;
      setResult({});
      recurringCall('/plans')
         .then(({ plans }) => {
            if (!Array.isArray(plans)) throw new Error('Unable to load recurring plans.');
            if (live) setResult({ customerId, plans });
         })
         .catch(e => {
            if (live) setResult({ customerId, error: recurringError(e) });
         });
      return () => {
         live = false;
      };
   }, [customerId, attempt]);

   const current = result.customerId === customerId ? result : {};
   const plans = current.plans?.filter(
      plan => Number(plan.customer_id) === Number(customerId) && plan.is_recurring_customer_active && sameEntity(plan, entityId, isDefault)
   );

   return { plans: plans || null, error: current.error, retry: () => setAttempt(count => count + 1) };
}
