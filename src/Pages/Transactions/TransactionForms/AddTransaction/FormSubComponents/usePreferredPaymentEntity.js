import profileRows from '../../../../../Services/profileRows';
import { useContext, useEffect, useState } from 'react';
import { context } from '../../../../../App';
import { fetchCustomerProfileInformation } from '../../../../../Services/ApiCalls/FetchCalls';
import { getOpenInvoicesForPayment } from '../../../../../Services/SharedFunctions';

// The only business in a set of invoice rows, or null when there are none or several.
const onlyBusiness = rows => {
   const ids = new Set(rows.map(row => Number(row.billing_entity_id)));
   return ids.size === 1 ? [...ids][0] : null;
};

/**
 * The business a client's payment belongs to, when that is unambiguous: the business of the referenced
 * invoice (by number or ID), else the only business where the client has an open invoice. Null leaves the
 * choice to the business picker, which falls back to the account default business.
 */
export const preferredPaymentEntity = (invoiceRows, invoiceReference) => {
   const rows = (invoiceRows || []).filter(row => row.billing_entity_id != null);
   if (invoiceReference) {
      const matched = onlyBusiness(rows.filter(row => [row.invoice_number, row.customer_invoice_id].some(value => String(value) === String(invoiceReference))));
      if (matched) return matched;
   }
   // "Open" is judged business by business: each has its own newest statement.
   const businesses = [...new Set(rows.map(row => Number(row.billing_entity_id)))];
   const open = businesses.filter(id => getOpenInvoicesForPayment(rows, id).length);
   return open.length === 1 ? open[0] : null;
};

/**
 * Looks up the client's invoices across all businesses. `pending` is true until that lookup answers.
 * A failed lookup sets `error`: it says nothing about the client's invoices, so no business should be
 * chosen automatically until `retry` succeeds.
 */
export default function usePreferredPaymentEntity(customerId, invoiceReference) {
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const key = `${accountID}:${userID}:${customerId}`;
   const [lookup, setLookup] = useState(null);
   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      // An answer belongs to this selection only. Clearing or changing the client, or closing the
      // dialog, discards it, so choosing the same client again waits for a fresh one.
      setLookup(null);
      if (!customerId) return undefined;
      let live = true;
      const load = async () => {
         let answer;
         try {
            const profile = await fetchCustomerProfileInformation(accountID, userID, customerId, token, null, 'invoices');
            const rows = profileRows(profile?.customerInvoiceData, 'customerInvoices');
            // A failed lookup resolves with an error status; it is not a client with no invoices.
            if (profile?.status >= 400 || !Array.isArray(rows)) throw new Error(profile?.message || 'Missing invoice data.');
            answer = { key, rows };
         } catch (error) {
            answer = { key, error: error.message || 'Request failed.' };
         }
         if (live) setLookup(answer);
      };
      load();
      return () => {
         live = false;
      };
   }, [accountID, userID, token, customerId, key, attempt]);

   const answer = customerId && lookup?.key === key ? lookup : null;
   return {
      pending: Boolean(customerId) && !answer,
      error: answer?.error || '',
      preferredId: answer?.rows ? preferredPaymentEntity(answer.rows, invoiceReference) : null,
      retry: () => setAttempt(n => n + 1)
   };
}
