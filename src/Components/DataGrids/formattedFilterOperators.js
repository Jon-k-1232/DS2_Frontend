import { getGridStringOperators } from '@mui/x-data-grid';

// Apply each operator to the displayed value. With several formats, any one can match.
export function filterDisplayedValues(operators, ...formats) {
   return operators.map(operator => ({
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

export default function formattedFilterOperators(...formats) {
   return filterDisplayedValues(getGridStringOperators(), ...formats);
}
