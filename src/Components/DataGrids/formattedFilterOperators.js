import { getGridStringOperators } from '@mui/x-data-grid';

// The grid's text filter operators, comparing formatted text, so a filter matches what the cell says. With
// several formats, a row matches when any of its texts does. The raw value is untouched, so it still sorts.
export default function formattedFilterOperators(...formats) {
   return getGridStringOperators().map(operator => ({
      ...operator,
      ...(operator.getApplyFilterFn
         ? {
              getApplyFilterFn: (item, column) => {
                 const apply = operator.getApplyFilterFn(item, column);
                 return apply && (params => formats.some(format => apply({ ...params, value: format(params.value) })));
              }
           }
         : {}),
      // Later 6.x releases prefer this form.
      ...(operator.getApplyFilterFnV7
         ? {
              getApplyFilterFnV7: (item, column) => {
                 const apply = operator.getApplyFilterFnV7(item, column);
                 return apply && ((value, ...rest) => formats.some(format => apply(format(value), ...rest)));
              }
           }
         : {})
   }));
}
