export const positiveAmountMessage = 'Enter a positive amount with at most two decimal places.';
export const nonnegativeAmountMessage = 'Enter zero or a positive amount with at most two decimal places.';

export const isNonnegativeAmount = value =>
   /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(String(value)) && Number.isFinite(Number(value));

export const isPositiveAmount = value => isNonnegativeAmount(value) && Number(value) > 0;

export const creditAmountMessage = 'Enter a non-zero amount with at most two decimal places.';
export const remainingAmountMessage = 'Enter an amount with at most two decimal places.';

export function isCreditAmount(value, allowZero = false) {
   const magnitude = String(value).replace(/^-/, '');
   return allowZero ? isNonnegativeAmount(magnitude) : isPositiveAmount(magnitude);
}

export function creditAmountFieldProps(value, allowZero = false) {
   const error = value !== '' && !isCreditAmount(value, allowZero);
   return {
      inputProps: { step: '0.01' },
      error,
      helperText: error ? (allowZero ? remainingAmountMessage : creditAmountMessage) : undefined
   };
}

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
