// A test for rows the grid is not holding, built from the grid's active filter
// model and its own filter operators, so an export keeps the rows the screen would.
// The model is read once, when this is called.
export default function gridRowFilter(apiRef) {
   const { items = [], logicOperator = 'and' } = apiRef.current.state.filter.filterModel;
   // An item without a usable value filters nothing, as on screen.
   const tests = items
      .map(item => {
         const column = apiRef.current.getColumn(item.field);
         const operator = column?.filterOperators?.find(o => o.value === item.operator);
         if (!operator) return null;
         const { field } = item;
         // The filter panel holds typed text. As on screen, the column's parser reads it first.
         const parse = column.valueParser;
         const parsed = parse ? { ...item, value: Array.isArray(item.value) ? item.value.map(value => parse(value)) : parse(item.value) } : item;
         const valueOf = (row, id) => (column.valueGetter ? column.valueGetter({ row, field, id, value: row[field] }) : row[field]);
         if (operator.getApplyFilterFnV7) {
            const apply = operator.getApplyFilterFnV7(parsed, column);
            return apply && ((row, id) => apply(valueOf(row, id), row, column, apiRef));
         }
         const apply = operator.getApplyFilterFn(parsed, column);
         return apply && ((row, id) => apply({ row, id, field, value: valueOf(row, id), colDef: column }));
      })
      .filter(Boolean);
   if (!tests.length) return () => true;
   const combine = logicOperator === 'or' ? 'some' : 'every';
   return (row, id) => tests[combine](test => test(row, id));
}
