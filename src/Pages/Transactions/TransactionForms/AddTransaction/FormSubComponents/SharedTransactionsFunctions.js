import { useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import { savedDay } from '../../../../../Components/Design/gridFormatters';
import { incrementTimeCalculation } from './TimeTrackingIncrements';
export const hasRecurringCoverage = (customerData, selectedItems) => {
   const customerId = selectedItems.selectedCustomer?.customer_id;
   const entityId = selectedItems.entityId;
   if (!customerId || !entityId) return false;
   const date = dayjs(selectedItems.selectedDate || undefined).format('YYYY-MM-DD');
   const plans = customerData?.recurringCustomersList?.activeRecurringCustomersData?.activeRecurringCustomers || [];
   return plans.some(p => Number(p.customer_id) === Number(customerId) && Number(p.billing_entity_id) === Number(entityId) && p.is_recurring_customer_active &&
      String(p.start_date).slice(0, 10) <= date && (!p.end_date || String(p.end_date).slice(0, 10) >= date));
};

// Recalculate defaults only when coverage or the explicit excess choice changes.
// A saved billable choice survives opening an edit form and changing its hours.
export function useRecurringBillability(customerData, selectedItems, setSelectedItems) {
   const covered = hasRecurringCoverage(customerData, selectedItems);
   const previous = useRef({ covered: false, transactionID: null, excess: undefined });
   const { transactionID, isInAdditionToMonthlyCharge } = selectedItems;
   useEffect(() => {
      const prior = previous.current;
      previous.current = { covered, transactionID, excess: isInAdditionToMonthlyCharge };
      if (transactionID && (transactionID !== prior.transactionID || prior.excess === isInAdditionToMonthlyCharge)) return;
      if (covered || prior.covered) setSelectedItems(value => ({ ...value, isTransactionBillable: covered ? Boolean(isInAdditionToMonthlyCharge) : true }));
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [covered, isInAdditionToMonthlyCharge, transactionID]);
   return covered;
}

/**
 * Conditionally toggle 'isTransactionBillable' based on recurring logic
 */
export const handleBillableStatus = (customer, isInAdditionToMonthlyCharge, currentBillable) => {
   if (customer?.is_recurring && !isInAdditionToMonthlyCharge && currentBillable) {
      return false;
   }
   if (customer?.is_recurring && isInAdditionToMonthlyCharge && !currentBillable) {
      return true;
   }
   return currentBillable;
};

/**
 * Perform the time calculation and update the parent state's quantity & unitCost.
 * `onError` receives the message for the form to show inline (no browser alert).
 */
export const handleTimeCalculation = (minuteDuration, selectedTeamMember, startTime, endTime, updateSelectedItems, billingIncrementMinutes, onError) => {
   if (!selectedTeamMember || !(Number(minuteDuration) > 0) || !Number.isFinite(Number(minuteDuration))) {
      updateSelectedItems('quantity', 1);
      updateSelectedItems('unitCost', 0);
      // Clear the stale duration too, so a cleared/invalid hours field can't
      // leave `minutes` (sent as duration_minutes on Manual Submission)
      // pointing at a duration that no longer matches quantity/unitCost above.
      updateSelectedItems('minutes', null);

      if (onError) onError(selectedTeamMember ? '' : 'Select a team member first');
      return;
   }
   if (onError) onError('');

   const loggedTime = incrementTimeCalculation(startTime, endTime, minuteDuration, billingIncrementMinutes);
   const employeeRate = selectedTeamMember.billing_rate;

   if (!isNaN(loggedTime)) {
      updateSelectedItems('quantity', loggedTime);
      // An employee without a rate still records the entered duration (so the
      // hours box never shows time the draft lacks); the rate is left empty,
      // which keeps Submit blocked until a rated employee reprices it.
      const rateMissing = employeeRate === undefined || employeeRate === null || employeeRate === '' || isNaN(employeeRate);
      updateSelectedItems('unitCost', rateMissing ? '' : employeeRate);
      // Preserve the entered duration; every billing path applies the same
      // increment rule, while tracker analytics can still show actual time.
      updateSelectedItems('minutes', Number(minuteDuration));
   }
};

/**
 * Create or update the 'selectedItems' state based on passedTransactionData.
 */
export const populateState = (passedTransactionData, customerData, initialState) => {
   const { category, date, duration, notes, user_id, timesheet_entry_id, ai_suggestion, company_name, first_name, last_name } = passedTransactionData || {};

   const {
      customersList: { activeCustomerData: { activeCustomers = [] } = {} } = {},
      teamMembersList: { activeUserData: { activeUsers = [] } = {} } = {},
      workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions = [] } = {} } = {},
      accountJobsList: { activeJobData: { activeJobs = [] } = {} } = {}
   } = customerData || {};

   // Try to prefill the customer without using AI by matching names
   const normalize = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');
   const company = normalize(company_name);
   const first = normalize(first_name);
   const last = normalize(last_name);
   const fullNameSpace = first && last ? `${first} ${last}` : '';
   const fullNameComma = first && last ? `${last}, ${first}` : '';

   const foundCustomer = passedTransactionData?.resolvedCustomer !== undefined ? passedTransactionData.resolvedCustomer :
      activeCustomers.find(c => {
         const display = normalize(c?.display_name);
         return (company && display === company) || (fullNameSpace && display === fullNameSpace) || (fullNameComma && display === fullNameComma);
      }) || null;

   const foundTeamMember = user_id != null && activeUsers.find(u => u.user_id === user_id);
   const foundWorkDescription =
      workDescriptions.find(jobType => jobType.general_work_description_id === ai_suggestion?.suggested_general_work_description_id) ||
      workDescriptions.find(jobType => jobType.general_work_description?.toLowerCase() === (category || '').toLowerCase());

   // Pre-select a job for this customer if the tracker category matches an open job's job_description.
   // Uses word-overlap so "Computer Maintenance" → "Computer Maintenance/Updates" picks up.
   const wordsOf = s => normalize(s).split(/\s+/).filter(w => w.length >= 4);
   const catWords = wordsOf(category);
   let foundJob = null;
   if (foundCustomer && catWords.length > 0) {
      const customerOpenJobs = activeJobs.filter(
         j => Number(j.customer_id) === Number(foundCustomer.customer_id) && !j.is_job_complete
      );
      const scored = customerOpenJobs
         .map(j => {
            const jdWords = wordsOf(j.job_description);
            const overlap = catWords.filter(c => jdWords.includes(c)).length;
            return { j, overlap, age: new Date(j.created_at).getTime() || 0 };
         })
         .filter(s => s.overlap > 0)
         .sort((a, b) => b.overlap - a.overlap || b.age - a.age);
      foundJob = scored[0]?.j || null;
   }

   return {
      ...initialState,
      entityId: passedTransactionData?.billing_entity_id || passedTransactionData?.entityId || null,
      ...(passedTransactionData?.entityLocked ? { entityLocked: true } : {}),
      selectedCustomer: foundCustomer || initialState.selectedCustomer,
      selectedJob: foundJob,
      selectedTeamMember: foundTeamMember || null,
      selectedGeneralWorkDescription: foundWorkDescription || null,
      detailedJobDescription: notes || '',
      // A new entry without a date defaults to today; a saved date that is not a real day stays invalid.
      selectedDate: date ? savedDay(date) : dayjs(),
      minutes: duration || '',
      timesheetEntryID: timesheet_entry_id || null,
      aiSuggestion: ai_suggestion || null,
      // Preserve original category text when provided, else fallback to matched work description label
      category: category || foundWorkDescription?.general_work_description || null
   };
};
