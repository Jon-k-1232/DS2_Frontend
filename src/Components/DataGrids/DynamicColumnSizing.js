// One shared measuring context — creating a canvas per call added GC pressure
// on grids that recompute widths during typing.
let sharedCtx = null;
const getMeasureContext = () => {
   if (!sharedCtx) {
      sharedCtx = document.createElement('canvas').getContext('2d');
   }
   sharedCtx.font = '14px Roboto';
   return sharedCtx;
};

const getDynamicColumnWidths = (rows, columns) => {
   const ctx = getMeasureContext();

   const basePadding = 20;

   // Grids repeat the same displayed values down a column (statuses, zero amounts, dates); each
   // distinct text is measured once per pass. Keyed by the text the canvas would draw.
   const widths = new Map();
   const textWidth = text => {
      const key = String(text);
      let width = widths.get(key);
      if (width === undefined) {
         width = ctx.measureText(text).width;
         widths.set(key, width);
      }
      return width;
   };

   return columns.map(column => {
      // Respect hidden columns: keep their provided width or default to a tiny width
      if (column.hide) {
         return { ...column, width: column.width ?? 1 };
      }
      if (column.field === 'invoiceNote') {
         return { ...column, width: 350 };
      }

      if (column.field === 'showWriteOffs') {
         return { ...column, width: 150 };
      }

      // A control column has no cell values to measure.
      if (column.field === 'job_versions') {
         return { ...column, width: 110 };
      }

      const headerWidth = textWidth(column.headerName);
      // Raw values are measured. A column's valueFormatter is never called here: some, such as the
      // selection checkbox's, need the grid API. A column whose text differs from its raw value says
      // how to measure it, with `widthSample` or a `measureValue` that needs only the value.
      const shown = row => (column.measureValue ? column.measureValue(row[column.field]) : row[column.field]);
      const maxWidth = column.widthSample
         ? Math.max(headerWidth, textWidth(column.widthSample))
         : rows.reduce((maxWidth, row) => Math.max(maxWidth, textWidth(shown(row))), headerWidth);
      return { ...column, width: maxWidth + 60 + basePadding };
   });
};

export default getDynamicColumnWidths;
