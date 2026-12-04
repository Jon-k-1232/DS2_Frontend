import { isPositiveAmount, positiveAmountMessage } from '../../../../../utils/moneyInput';
import { useRef, useState } from 'react';
import dayjs from 'dayjs';

// A ref closes the interval before React renders the disabled button. Failed
// requests preserve form values and release the guard for an explicit retry.
export default function useFinancialSubmit(setPostStatus) {
  const pending = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const submit = async (operation, validationError) => {
    if (pending.current) return;
    if (validationError) { setPostStatus({ status: 400, message: validationError }); return; }
    pending.current = true;
    setSubmitting(true);
    try { await operation(); }
    catch (error) { setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || error.message || 'Unable to save. Please retry.' }); }
    finally { pending.current = false; setSubmitting(false); }
  };
  return { submitting, submit };
}

export function transactionDateError(items) {
  return items.selectedDate?.isValid?.() ? null : 'Select a valid transaction date.';
}

// The date picker's maxDate does not stop a typed date.
export function writeOffDateError(items) {
  return transactionDateError(items) || (items.selectedDate.isAfter(dayjs(), 'day') ? "A write-off can't be dated after today." : null);
}

export function validateFinancialForm(items, kind) {
  if (!items.selectedCustomer) return 'Select a client.';
  if (transactionDateError(items)) return transactionDateError(items);
  if (kind === 'WriteOff' && writeOffDateError(items)) return writeOffDateError(items);
  if (kind === 'Retainer' && !items.entityId) return 'Select a billing business.';
  const number = v => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));
  if (kind === 'Time' || kind === 'Charge') {
    if (!items.selectedJob) return 'Select a job.';
    if (!items.selectedTeamMember) return 'Select a team member.';
    if (!items.selectedGeneralWorkDescription) return 'Select a general work description.';
    if (kind === 'Time' && (!number(items.minutes) || Number(items.minutes) <= 0)) return 'Enter a positive time duration.';
    if (!number(items.quantity) || Number(items.quantity) < 0) return 'Enter a valid, nonnegative quantity.';
    if (!number(items.unitCost) || Number(items.unitCost) < 0) return 'Enter a valid, nonnegative unit cost.';
  } else {
    if (!isPositiveAmount(items.unitCost)) return positiveAmountMessage;
    if (Math.abs(Number(items.unitCost)) > 99999999.99) return 'The amount exceeds the supported maximum of $99999999.99.';
  }
  return null;
}
