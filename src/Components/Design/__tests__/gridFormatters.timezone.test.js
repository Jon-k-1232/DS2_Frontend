/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { dateColumn, formatDate } from '../gridFormatters';

const detail = (column, value) => column.renderCell({ value, tabIndex: -1 }).props.title;
const plain = dateColumn({ field: 'when' });
const calendar = dateColumn({ field: 'when', calendarDate: true });

it('runs west of UTC', () => {
   expect(new Date('2026-05-22T12:00:00Z').getTimezoneOffset()).toBe(420);
});

it.each([
   ['2026-05-22T00:00:00.000Z', 'May 21, 2026', 'May 21, 2026 5:00 PM'],
   ['2026-05-22T00:00:00.001Z', 'May 21, 2026', 'May 21, 2026 5:00 PM'],
   ['2026-05-22T00:00:00+00:00', 'May 21, 2026', 'May 21, 2026 5:00 PM'],
   ['2026-05-22T15:05:00.000Z', 'May 22, 2026', 'May 22, 2026 8:05 AM']
])('shows the timestamp %s in local time, as a string or a Date', (text, day, full) => {
   for (const value of [text, new Date(text)]) {
      expect(formatDate(value)).toBe(day);
      expect(plain.valueFormatter({ value })).toBe(day);
      expect(detail(plain, value)).toBe(full);
   }
});

it('keeps the day of a date-only string', () => {
   expect(formatDate('2026-05-22')).toBe('May 22, 2026');
   expect(detail(plain, '2026-05-22')).toBe('May 22, 2026 12:00 AM');
});

it.each(['2026-05-22', '2026-05-22T00:00:00', '2026-05-22 00:00:00', '2026-05-22T00:00:00.000Z', '2026-05-22T00:00:00.001Z', '2026-05-22T00:00:00+00:00'])(
   'labels %s with its UTC day in a calendar date column, as a string or a Date',
   text => {
      // A Date made from a date-only or Z string is midnight UTC; one without a zone is already local.
      const values = /[T ][\d:.]+$/.test(text) ? [text] : [text, new Date(text)];
      for (const value of values) {
         expect(formatDate(value, { calendarDate: true })).toBe('May 22, 2026');
         expect(calendar.valueFormatter({ value })).toBe('May 22, 2026');
         expect(calendar.renderCell({ value, tabIndex: -1 }).props.children.props.children).toBe('May 22, 2026');
         // The tooltip is the original time.
         expect(detail(calendar, value)).toBe(detail(plain, value));
      }
   }
);

it('sorts and details two times on the same UTC day by their original timestamps', () => {
   const morning = '2026-05-22T09:30:00Z';
   const evening = '2026-05-22T17:45:00Z';
   for (const [first, second] of [[morning, evening], [new Date(morning), new Date(evening)]]) {
      expect(calendar.valueFormatter({ value: first })).toBe('May 22, 2026');
      expect(calendar.valueFormatter({ value: second })).toBe('May 22, 2026');
      expect(calendar.sortComparator(first, second)).toBe(-1);
      expect(calendar.sortComparator(second, first)).toBe(1);
      expect(detail(calendar, first)).toBe('May 22, 2026 2:30 AM');
      expect(detail(calendar, second)).toBe('May 22, 2026 10:45 AM');
   }
});

it('sorts a calendar value without a zone within its labelled day', () => {
   expect(calendar.sortComparator('2026-05-22', '2026-05-22T01:00:00Z')).toBe(-1);
   expect(calendar.sortComparator('2026-05-22T23:00:00', '2026-05-23T00:00:00Z')).toBe(-1);
});

it.each([
   null, '', 'not a date', new Date('nope'), '2026-05-22garbage', '2026-05-22T09:30:00Zgarbage',
   '2026-05-22T09:30garbage', '2026-05-22T99:99:00', '2026-02-30'
])('shows a dash for the unreadable calendar date %p', value => {
   expect(formatDate(value, { calendarDate: true })).toBe('—');
   expect(calendar.valueFormatter({ value })).toBe('—');
   expect(calendar.renderCell({ value, tabIndex: -1 })).toBe('—');
   expect(calendar.sortComparator(value, '2026-05-22')).toBe(-1);
});
