import { getGridNumericOperators, getGridStringOperators } from '@mui/x-data-grid';

// MUI's number operators compare numbers, while the filter panel holds typed text.
const toNumber = value => (value === '' || value == null ? value : Number(value));
const withNumbers = item => ({ ...item, value: Array.isArray(item.value) ? item.value.map(toNumber) : toNumber(item.value) });

const comparingNumbers = operator => ({
   ...operator,
   ...(operator.getApplyFilterFn ? { getApplyFilterFn: (item, ...rest) => operator.getApplyFilterFn(withNumbers(item), ...rest) } : {}),
   // Later 6.x releases prefer this form.
   ...(operator.getApplyFilterFnV7 ? { getApplyFilterFnV7: (item, ...rest) => operator.getApplyFilterFnV7(withNumbers(item), ...rest) } : {})
});

// Filters for an amount or hours column: the text operators, which find part of the stored value,
// then the number comparisons. Both kinds have these names, so one of each is listed: "is empty"
// and "is not empty" as text, "is any of" as numbers.
// The column must keep the typed text (an identity `valueParser`), or the text operators cannot read it.
export default function amountFilterOperators() {
   const text = getGridStringOperators().filter(operator => operator.value !== 'isAnyOf');
   const taken = text.map(operator => operator.value);
   return [...text, ...getGridNumericOperators().filter(operator => !taken.includes(operator.value)).map(comparingNumbers)];
}
