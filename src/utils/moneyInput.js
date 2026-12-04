export const positiveAmountMessage = 'Enter a positive amount with at most two decimal places.';
export const nonnegativeAmountMessage = 'Enter zero or a positive amount with at most two decimal places.';

export const isNonnegativeAmount = value =>
   /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(String(value)) && Number.isFinite(Number(value));

export const isPositiveAmount = value => isNonnegativeAmount(value) && Number(value) > 0;

export function amountFieldProps(value, allowZero = false) {
   const showError = value !== '' && !(allowZero ? isNonnegativeAmount(value) : isPositiveAmount(value));
   return {
      inputProps: { step: '0.01', min: allowZero ? '0' : '0.01' },
      error: showError,
      helperText: showError ? (allowZero ? nonnegativeAmountMessage : positiveAmountMessage) : undefined
   };
}

// Credits can arrive signed. Keep string precision intact when loading a saved amount.
export function shownAmount(value) {
   if (typeof value === 'number') return Math.abs(value);
   return typeof value === 'string' ? value.replace(/^\s*-/, '') : '';
}
