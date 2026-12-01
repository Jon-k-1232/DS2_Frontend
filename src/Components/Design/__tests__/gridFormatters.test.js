import { fireEvent, render, screen } from '@testing-library/react';
import { DataGrid } from '@mui/x-data-grid';
import { applyStandardColumnTypes, dateColumn, formatDate, formatMoney, hoursColumn, moneyColumn, percentColumn } from '../gridFormatters';

const shown = (column, value) => column.valueFormatter({ value });
// Amounts and quantities are formatted in the cell; their value formatter writes the export.
const cellOf = (column, value) => column.renderCell({ value });

describe('money', () => {
   it.each([
      ['positive', 1234.56, '$1,234.56'],
      ['negative', -1234.56, '-$1,234.56'],
      ['zero', 0, '$0.00'],
      ['negative zero', -0, '$0.00'],
      ['numeric string', '1234.5', '$1,234.50'],
      ['negative string', '-5', '-$5.00'],
      ['null', null, '—'],
      ['undefined', undefined, '—'],
      ['blank string', '   ', '—'],
      ['text', 'abc', '—']
   ])('formats a %s value in formatMoney and moneyColumn', (_, value, text) => {
      expect(formatMoney(value)).toBe(text);
      expect(cellOf(moneyColumn({ field: 'amount' }), value)).toBe(text);
      // The file holds the stored value.
      expect(String(shown(moneyColumn({ field: 'amount' }), value))).toBe(String(value ?? ''));
   });

   it.each(['-5', '+5.00'])('files the signed text %p digit for digit, in a form a CSV writer does not escape', value => {
      const filed = shown(moneyColumn({ field: 'amount' }), value);
      // Not a string, so neither writer reads the sign as the start of a formula; not a number, so nothing rounds.
      expect(typeof filed).toBe('object');
      expect(`${filed}`).toBe(value);
   });

   it.each(['=1+1', '-1+1', '+SUM(A1)', '-$5.00', '-'])('files the text %p unchanged, for the CSV writers to escape', value => {
      expect(shown(moneyColumn({ field: 'amount' }), value)).toBe(value);
   });

   it('sorts as numbers, missing values first', () => {
      const { sortComparator } = moneyColumn({ field: 'amount' });
      expect([1000, '99', null, -5, '1234.56'].sort(sortComparator)).toEqual([null, -5, '99', 1000, '1234.56']);
   });

   it('makes a right-aligned numeric column and keeps the rest of the definition', () => {
      expect(moneyColumn({ field: 'amount', headerName: 'Amount', width: 120, cellClassName: 'owed' })).toMatchObject({
         field: 'amount', headerName: 'Amount', width: 120, type: 'number', align: 'right', headerAlign: 'right', cellClassName: 'owed ds2-tabular-nums'
      });
   });

   it('keeps a class chosen per cell', () => {
      const column = moneyColumn({ field: 'amount', cellClassName: ({ value }) => (value < 0 ? 'credit' : '') });
      expect(column.cellClassName({ value: -1 })).toBe('credit ds2-tabular-nums');
      expect(column.cellClassName({ value: 1 })).toBe('ds2-tabular-nums');
   });
});

it('formats hours to two through four decimals and percentages from percent values', () => {
   const hours = hoursColumn({ field: 'hours' });
   expect(hours).toMatchObject({ type: 'number', align: 'right', headerAlign: 'right' });
   expect(cellOf(hours, '2')).toBe('2.00');
   expect(cellOf(hours, 1.5)).toBe('1.50');
   expect(cellOf(hours, '0.1667')).toBe('0.1667');
   expect(cellOf(hours, 1234.5)).toBe('1,234.50');
   expect(cellOf(hours, null)).toBe('—');
   expect(shown(hours, '0.1667')).toBe('0.1667');
   expect(shown(hours, 0)).toBe(0);

   const percent = percentColumn({ field: 'share' });
   expect(percent).toMatchObject({ type: 'number', align: 'right' });
   expect(shown(percent, 45)).toBe('45%');
   expect(shown(percent, '45.46')).toBe('45.5%');
   expect(shown(percent, '')).toBe('—');
});

describe('dates', () => {
   it('formats date-only and local values without moving the day', () => {
      for (const value of ['2026-05-22', '2026-05-22T15:05:00', new Date(2026, 4, 22, 15, 5)]) {
         expect(formatDate(value)).toBe('May 22, 2026');
      }
   });

   it.each([null, undefined, '', '   ', 'not a date'])('shows a dash for %p', value => {
      expect(formatDate(value)).toBe('—');
      expect(dateColumn({ field: 'when' }).renderCell({ value })).toBe('—');
   });

   it('shows the day in the cell and the time in a tooltip', async () => {
      render(dateColumn({ field: 'when' }).renderCell({ value: '2026-05-22T15:05:00' }));
      fireEvent.mouseOver(screen.getByText('May 22, 2026'));
      expect(await screen.findByRole('tooltip')).toHaveTextContent('May 22, 2026 3:05 PM');
   });
});

it('applies the column types by field and leaves other columns alone', () => {
   const other = { field: 'name' };
   const [amount, when, hours, name] = applyStandardColumnTypes(
      [{ field: 'amount' }, { field: 'when' }, { field: 'hours' }, other],
      { money: ['amount'], dates: ['when'], hours: ['hours'] }
   );
   expect(cellOf(amount, 1)).toBe('$1.00');
   expect(shown(when, '2026-05-22')).toBe('May 22, 2026');
   expect(cellOf(hours, 1)).toBe('1.00');
   expect(name).toBe(other);
   expect(applyStandardColumnTypes([other])).toEqual([other]);
});

it('formats cells in a real grid while sorting dates by their raw value', () => {
   const columns = applyStandardColumnTypes([{ field: 'amount' }, { field: 'when' }], { money: ['amount'], dates: ['when'] });
   const { container } = render(
      <DataGrid autoHeight disableVirtualization columns={columns}
         rows={[{ id: 1, amount: -2, when: '2026-10-01' }, { id: 2, amount: 1000, when: '2026-09-30' }]}
         initialState={{ sorting: { sortModel: [{ field: 'when', sort: 'asc' }] } }} />
   );
   const cells = field => [...container.querySelectorAll(`.MuiDataGrid-cell[data-field="${field}"]`)];
   expect(cells('when').map(cell => cell.textContent)).toEqual(['Sep 30, 2026', 'Oct 1, 2026']);
   expect(cells('amount').map(cell => cell.textContent)).toEqual(['$1,000.00', '-$2.00']);
   expect(cells('amount')[0]).toHaveClass('ds2-tabular-nums');
});

// As text, `earlier` sorts after `later`; in time it comes eight hours before it.
const earlier = '2026-05-22T01:00:00+10:00';
const later = '2026-05-21T23:00:00Z';

it.each([
   ['asc', [null, earlier, later]],
   ['desc', [later, earlier, null]]
])('sorts offset timestamps chronologically in a real grid (%s)', (sort, order) => {
   const { container } = render(
      <DataGrid autoHeight disableVirtualization columns={[dateColumn({ field: 'when' })]}
         rows={[later, null, earlier].map((when, id) => ({ id, when }))}
         initialState={{ sorting: { sortModel: [{ field: 'when', sort }] } }} />
   );
   const cells = [...container.querySelectorAll('.MuiDataGrid-cell[data-field="when"]')];
   expect(cells.map(cell => cell.textContent)).toEqual(order.map(value => formatDate(value)));
   // The two local days can match, so the row ids show the order too.
   const ids = [...container.querySelectorAll('.MuiDataGrid-row')].map(row => row.getAttribute('data-id'));
   expect(ids).toEqual(sort === 'asc' ? ['1', '2', '0'] : ['0', '2', '1']);
});

it('keeps a sort comparator the column already defines', () => {
   const sortComparator = () => 0;
   expect(dateColumn({ field: 'when', sortComparator }).sortComparator).toBe(sortComparator);
});

it('reveals the full time when keyboard navigation reaches a date', async () => {
   const { container } = render(
      <DataGrid autoHeight disableVirtualization columns={[{ field: 'name' }, dateColumn({ field: 'when' })]}
         rows={[{ id: 1, name: 'Fixture', when: '2026-05-22T15:05:00' }]} />
   );
   const name = container.querySelector('.MuiDataGrid-cell[data-field="name"]');
   fireEvent.mouseUp(name);
   fireEvent.click(name);
   expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

   fireEvent.keyDown(name, { key: 'ArrowRight' });
   expect(screen.getByText('May 22, 2026')).toHaveFocus();
   expect(await screen.findByRole('tooltip')).toHaveTextContent('May 22, 2026 3:05 PM');
});
