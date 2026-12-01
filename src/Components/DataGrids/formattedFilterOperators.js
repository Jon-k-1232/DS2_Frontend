import { getGridStringOperators } from '@mui/x-data-grid';

// The grid's text filter operators, comparing the formatted cell value, so a
// filter matches what the cell shows. The raw value is untouched, so it still sorts.
export default function formattedFilterOperators(format) {
   return getGridStringOperators().map(operator => ({
      ...operator,
      ...(operator.getApplyFilterFn
         ? {
              getApplyFilterFn: (item, column) => {
                 const apply = operator.getApplyFilterFn(item, column);
                 return apply && (params => apply({ ...params, value: format(params.value) }));
              }
           }
         : {}),
      // Later 6.x releases prefer this form.
      ...(operator.getApplyFilterFnV7
         ? {
              getApplyFilterFnV7: (item, column) => {
                 const apply = operator.getApplyFilterFnV7(item, column);
                 return apply && ((value, ...rest) => apply(format(value), ...rest));
              }
           }
         : {})
   }));
}
