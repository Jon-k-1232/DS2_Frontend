import getDynamicColumnWidths from './DynamicColumnSizing';

// react-scripts sets resetMocks, which strips a jest.fn implementation before
// every test, so the stub is installed in beforeEach.
const measureText = jest.fn();
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText });
});
beforeEach(() => {
   measureText.mockReset();
   measureText.mockImplementation(text => ({ width: String(text).length * 7 }));
});

const columns = [
   { field: 'display_name', headerName: 'Customer' },
   { field: 'status', headerName: 'Status' },
   { field: 'amount', headerName: 'Amount' }
];

// The widths the column sizing always produced: the widest raw value or header, plus padding.
const reference = (rows, cols) => cols.map(col => {
   const widest = Math.max(String(col.headerName).length * 7, ...rows.map(row => String(row[col.field]).length * 7));
   return widest + 80;
});

test('each distinct text is measured once, however often it repeats, with the same widths', () => {
   const rows = Array.from({ length: 300 }, (_, i) => ({ display_name: `Client ${i % 50}`, status: i % 2 ? 'Pending' : 'Ready', amount: 0 }));
   const widths = getDynamicColumnWidths(rows, columns).map(col => col.width);

   expect(widths).toEqual(reference(rows, columns));
   // 50 names + 2 statuses + 1 amount + 3 headers, against 3 * 300 + 3 without reuse.
   expect(measureText).toHaveBeenCalledTimes(56);
});

test('the widest value still decides the width when a longer one comes after repeats', () => {
   const rows = [{ display_name: 'Ann', status: 'x', amount: 1 }, { display_name: 'Ann', status: 'x', amount: 1 }, { display_name: 'A much longer name', status: 'x', amount: 1 }];
   const widths = getDynamicColumnWidths(rows, columns).map(col => col.width);

   expect(widths).toEqual(reference(rows, columns));
   expect(widths[0]).toBe('A much longer name'.length * 7 + 80);
});

test('values the canvas draws as the same text share one measurement', () => {
   getDynamicColumnWidths([{ display_name: 'a', status: 5, amount: '5' }], columns);
   expect(measureText.mock.calls.filter(([text]) => String(text) === '5')).toHaveLength(1);
});
