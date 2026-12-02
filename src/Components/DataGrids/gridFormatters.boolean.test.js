import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { booleanColumn, formatBoolean } from '../Design/gridFormatters';
import { presentationColumns } from './presentationColumns';
import PaginationGrid from './PaginationGrid';

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

test.each([
   [true, 'Yes'], [false, 'No'], [1, 'Yes'], [0, 'No'], ['true', 'Yes'], ['False', 'No'],
   [null, '—'], [undefined, '—'], ['', '—'], ['maybe', 'maybe']
])('%p shows as %s', (value, text) => {
   expect(formatBoolean(value)).toBe(text);
});

test('a boolean column shows and exports Yes/No but keeps its raw value for sorting and filtering', () => {
   const column = booleanColumn({ field: 'is_active' });
   expect(column.field).toBe('is_active');
   expect(column.renderCell({ value: true })).toBe('Yes');
   expect(column.valueFormatter({ value: false })).toBe('No');
   expect(column.valueFormatter({ value: null })).toBe('—');
   expect(column.measureValue(true)).toBe('Yes');
});

test('presentationColumns formats is_/has_ fields and boolean-typed columns, and drops none', () => {
   const input = [{ field: 'is_active' }, { field: 'has_balance' }, { field: 'flag', type: 'boolean' }, { field: 'island' }, { field: 'note' }];
   const out = presentationColumns(input);
   expect(out.map(c => c.field).sort()).toEqual(input.map(c => c.field).sort());
   const byField = Object.fromEntries(out.map(c => [c.field, c]));
   for (const field of ['is_active', 'has_balance', 'flag']) expect(byField[field].valueFormatter({ value: true })).toBe('Yes');
   expect(byField.island.valueFormatter).toBeUndefined();
   expect(byField.note.valueFormatter).toBeUndefined();
});

test('flag names and types win over money heuristics: has_balance displays and exports Yes/No', () => {
   const [column] = presentationColumns([{ field: 'has_balance' }]);
   expect(column.renderCell({ value: true })).toBe('Yes');
   expect(column.valueFormatter({ value: false })).toBe('No');
   expect(column.valueFormatter({ value: null })).toBe('—');
   const [typed] = presentationColumns([{ field: 'total_amount', type: 'boolean' }]);
   expect(typed.valueFormatter({ value: true })).toBe('Yes');
});

test('an untyped, unprefixed column holding null, false and true is a flag; mixed or text columns are not', () => {
   const rows = [{ id: 1, paid: null, note: 'x', mixed: true }, { id: 2, paid: false, note: null, mixed: 'maybe' }, { id: 3, paid: true, note: null, mixed: null }];
   const byField = Object.fromEntries(presentationColumns([{ field: 'paid' }, { field: 'note' }, { field: 'mixed' }], rows).map(c => [c.field, c]));
   expect([null, false, true].map(value => byField.paid.valueFormatter({ value }))).toEqual(['—', 'No', 'Yes']);
   expect([null, false, true].map(value => byField.paid.renderCell({ value }))).toEqual(['—', 'No', 'Yes']);
   expect(byField.note.valueFormatter).toBeUndefined();
   expect(byField.mixed.valueFormatter).toBeUndefined();
});

test('a column explicitly typed string whose values are true/false is a flag: shown and exported as Yes/No', () => {
   const rows = [{ id: 1, paid: true }, { id: 2, paid: false }, { id: 3, paid: null }];
   const [typed] = presentationColumns([{ field: 'paid', type: 'string' }], rows);
   expect([true, false, null].map(value => typed.renderCell({ value }))).toEqual(['Yes', 'No', '—']);
   expect([true, false, null].map(value => typed.valueFormatter({ value }))).toEqual(['Yes', 'No', '—']);
   expect(typed.measureValue(true)).toBe('Yes');
   // Its own cell renderer is kept, and the export still says Yes/No.
   const custom = ({ value }) => <b>{String(value)}</b>;
   const [kept] = presentationColumns([{ field: 'paid', type: 'string', renderCell: custom }], rows);
   expect(kept.renderCell).toBe(custom);
   expect(kept.valueFormatter({ value: true })).toBe('Yes');
   // A string column with real text, or a column of another declared type, is left alone.
   const [text] = presentationColumns([{ field: 'paid', type: 'string' }], [{ id: 1, paid: 'maybe' }, { id: 2, paid: true }]);
   expect(text.valueFormatter).toBeUndefined();
   const [number] = presentationColumns([{ field: 'paid', type: 'number' }], rows);
   expect(number.valueFormatter).toBeUndefined();
});

test('a string-typed flag holding true, false and an empty string displays and exports Yes, No and a dash', () => {
   const rows = [{ id: 1, paid: true }, { id: 2, paid: false }, { id: 3, paid: '' }];
   const [typed] = presentationColumns([{ field: 'paid', type: 'string' }], rows);
   expect([true, false, ''].map(value => typed.renderCell({ value }))).toEqual(['Yes', 'No', '—']);
   expect([true, false, ''].map(value => typed.valueFormatter({ value }))).toEqual(['Yes', 'No', '—']);
   // An empty string alone is not evidence of a flag, and a real word still rules it out.
   const [onlyEmpty] = presentationColumns([{ field: 'paid', type: 'string' }], [{ id: 1, paid: '' }, { id: 2, paid: null }]);
   expect(onlyEmpty.valueFormatter).toBeUndefined();
   const [word] = presentationColumns([{ field: 'paid', type: 'string' }], [{ id: 1, paid: true }, { id: 2, paid: '' }, { id: 3, paid: 'maybe' }]);
   expect(word.valueFormatter).toBeUndefined();
   const tableData = { columns: [{ field: 'name' }, { field: 'paid', type: 'string' }], rows: [{ id: 1, name: 'A', paid: true }, { id: 2, name: 'B', paid: false }, { id: 3, name: 'C', paid: '' }] };
   render(<MemoryRouter><PaginationGrid tableData={tableData} useClientPagination passedHeight={600} /></MemoryRouter>);
   const rowOf = name => screen.getAllByRole('row').find(row => within(row).queryByText(name));
   expect(within(rowOf('A')).getByText('Yes')).toBeInTheDocument();
   expect(within(rowOf('B')).getByText('No')).toBeInTheDocument();
   expect(within(rowOf('C')).getByText('—')).toBeInTheDocument();
   expect(screen.queryByText('true')).not.toBeInTheDocument();
   expect(screen.queryByText('false')).not.toBeInTheDocument();
});

test('a string-typed flag with its own formatter is still inferred: its text for true/false, the shared dash for missing', () => {
   const own = ({ value }) => (value ? 'Paid in full' : 'Unpaid');
   const rows = [{ id: 1, paid: true }, { id: 2, paid: false }, { id: 3, paid: null }, { id: 4, paid: '' }];
   const [column] = presentationColumns([{ field: 'paid', type: 'string', valueFormatter: own }], rows);
   expect([true, false, null, undefined, ''].map(value => column.valueFormatter({ value }))).toEqual(['Paid in full', 'Unpaid', '—', '—', '—']);
   // Real text on the column still rules inference out, so the formatter is left exactly as supplied.
   const [text] = presentationColumns([{ field: 'paid', type: 'string', valueFormatter: own }], [{ id: 1, paid: true }, { id: 2, paid: 'maybe' }]);
   expect(text.valueFormatter).toBe(own);
   const tableData = { columns: [{ field: 'name' }, { field: 'paid', type: 'string', valueFormatter: own }], rows: rows.map((row, index) => ({ ...row, name: `Row ${index + 1}` })) };
   render(<MemoryRouter><PaginationGrid tableData={tableData} useClientPagination passedHeight={600} /></MemoryRouter>);
   const rowOf = name => screen.getAllByRole('row').find(row => within(row).queryByText(name));
   expect(within(rowOf('Row 1')).getByText('Paid in full')).toBeInTheDocument();
   expect(within(rowOf('Row 2')).getByText('Unpaid')).toBeInTheDocument();
   expect(within(rowOf('Row 3')).getByText('—')).toBeInTheDocument();
});

test('a flat row with a numeric children field does not break flag detection, and children are scanned only when they are an array', () => {
   const flat = [{ id: 1, paid: true, children: 2 }, { id: 2, paid: false, children: 0 }, { id: 3, paid: null, children: 1 }];
   let columns;
   expect(() => { columns = presentationColumns([{ field: 'paid' }], flat); }).not.toThrow();
   expect([true, false, null].map(value => columns[0].valueFormatter({ value }))).toEqual(['Yes', 'No', '—']);
   // A real child array still counts: a word on a child rules the column out.
   const tree = [{ id: 1, paid: true, children: [{ id: 2, paid: 'maybe' }] }];
   expect(presentationColumns([{ field: 'paid' }], tree)[0].valueFormatter).toBeUndefined();
   const flags = [{ id: 1, paid: null, children: [{ id: 2, paid: false }] }];
   expect(presentationColumns([{ field: 'paid' }], flags)[0].valueFormatter({ value: false })).toBe('No');
});

test('a flag with a custom cell keeps it and still exports Yes/No (the Billable chip)', () => {
   const { jobGridColumnOverrides } = require('../../Pages/Jobs/NonBillableChip');
   const [column] = presentationColumns([{ field: 'is_billable', ...jobGridColumnOverrides.is_billable }]);
   expect(column.headerName).toBe('Billable');
   render(column.renderCell({ row: { is_billable: false }, value: false }));
   expect(screen.getByText('Non-billable')).toBeInTheDocument();
   expect(column.valueFormatter({ value: false })).toBe('No');
   expect(column.valueFormatter({ value: true })).toBe('Yes');
});

test('a grid shows Yes and No for flags, never true or false', () => {
   const tableData = { columns: [{ field: 'name' }, { field: 'is_active' }], rows: [{ id: 1, name: 'A', is_active: true }, { id: 2, name: 'B', is_active: false }, { id: 3, name: 'C', is_active: null }] };
   render(<MemoryRouter><PaginationGrid tableData={tableData} useClientPagination passedHeight={600} /></MemoryRouter>);
   expect(screen.getAllByText('Yes').length).toBeGreaterThan(0);
   expect(screen.getAllByText('No').length).toBeGreaterThan(0);
   expect(screen.queryByText('true')).not.toBeInTheDocument();
   expect(screen.queryByText('false')).not.toBeInTheDocument();
   expect(screen.getByText('Is active')).toBeInTheDocument();
});

test('a string-typed flag column displays Yes/No in a mounted grid', () => {
   const tableData = { columns: [{ field: 'name' }, { field: 'paid', type: 'string' }], rows: [{ id: 1, name: 'A', paid: true }, { id: 2, name: 'B', paid: false }] };
   render(<MemoryRouter><PaginationGrid tableData={tableData} useClientPagination passedHeight={600} /></MemoryRouter>);
   expect(screen.getByText('Yes')).toBeInTheDocument();
   expect(screen.getByText('No')).toBeInTheDocument();
   expect(screen.queryByText('true')).not.toBeInTheDocument();
   expect(screen.queryByText('false')).not.toBeInTheDocument();
});
