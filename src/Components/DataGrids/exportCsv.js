// CSV for rows the grid is not currently holding, using the grid's own columns so
// headers and formatted values match "Export this page".
const cellValue = (column, row, id) => {
   const { field } = column;
   const raw = column.valueGetter ? column.valueGetter({ row, field, id, value: row[field], colDef: column }) : row[field];
   return column.valueFormatter ? column.valueFormatter({ value: raw, field, id }) : raw;
};

// Both CSV writers, this one and the grid's own, put a quote mark before a string that starts like a formula, which
// spreadsheets then read as text. A signed decimal held as text, such as '-1234.56', is a number and not a formula,
// so it travels as an object that prints its digits: a JavaScript number would round a long one. Any other text stays
// a string and is escaped.
const signedDecimal = /^[+-](\d+(\.\d+)?|\.\d+)$/;
class DecimalText {
   constructor(text) {
      this.text = text;
   }

   toString() {
      return this.text;
   }
}
export const csvDecimal = value => (typeof value === 'string' && signedDecimal.test(value) ? new DecimalText(value) : value);

const escapeCell = value => {
   let text = value === null || value === undefined ? '' : String(value);
   // A spreadsheet must not run typed text as a formula. Negative numbers stay numbers.
   if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-(\d+|\$\d{1,3}(,\d{3})*)(\.\d+)?$/.test(text)) text = `'${text}`;
   return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (columns, rows, getRowId) =>
   [columns.map(c => escapeCell(c.headerName || c.field)), ...rows.map(row => columns.map(c => escapeCell(cellValue(c, row, getRowId(row)))))].map(cells => cells.join(',')).join('\r\n');

export const downloadCsv = (csv, fileName) => {
   const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
   const link = document.createElement('a');
   link.href = url;
   link.setAttribute('download', fileName);
   document.body.appendChild(link);
   link.click();
   document.body.removeChild(link);
   window.URL.revokeObjectURL(url);
};
