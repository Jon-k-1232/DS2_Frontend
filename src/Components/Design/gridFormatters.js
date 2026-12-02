import { Tooltip } from '@mui/material';
import dayjs from 'dayjs';
import amountFilterOperators from '../DataGrids/amountFilterOperators';
import { csvDecimal } from '../DataGrids/exportCsv';
import formattedFilterOperators from '../DataGrids/formattedFilterOperators';
import './gridFormatters.css';

// Column helpers for MUI DataGrid. A missing or unreadable value shows as a dash, never as zero.
const blank = '—';
const numericClass = 'ds2-tabular-nums';
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
// A billing increment can be a fraction of an hour such as 0.1667, so up to four decimals are kept.
const quantities = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percentage = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

// DATE database columns. They arrive as midnight-UTC strings that name a calendar day, not an instant: each shows
// as its UTC day, without a time, in every time zone.
export const DATE_ONLY_FIELDS = new Set([
   'anchor_start_date', 'as_of', 'cutover_date', 'date', 'due_date', 'effective_date', 'end_date', 'event_date',
   'first_automated_period', 'fully_paid_date', 'invoice_date', 'obligation_date', 'payment_date', 'period_end',
   'period_start', 'receipt_date', 'rollout_date', 'start_date', 'time_tracker_end_date', 'time_tracker_start_date',
   'transaction_date', 'work_through_date', 'writeoff_date',
   // Report fields that name one of the days above, such as the oldest or latest of them.
   'last_bill_date', 'last_issued_date', 'last_payment_date', 'oldest_date', 'service_date', 'tracker_date'
]);

const isMissing = value => !String(value ?? '').trim() || !Number.isFinite(Number(value));

const formatNumber = (value, format) => {
   if (isMissing(value)) return blank;
   // `|| 0` keeps a negative zero from showing a minus sign.
   return format(Number(value) || 0);
};

export const formatMoney = n => formatNumber(n, dollars.format);
export const formatQuantity = n => formatNumber(n, quantities.format);

// A whole date or timestamp string, captured as day, time and zone.
const isoValue = /^(\d{4}-\d{2}-\d{2})(?:[T ]((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i;

// The day of a value that is a calendar date stored as a UTC timestamp: the day as written when there is no
// time zone, else the day in UTC. A string must be a real date or timestamp from end to end.
const utcDay = value => {
   if (typeof value === 'string') {
      const [, day, , zone] = isoValue.exec(value) || [];
      if (!day || dayjs(day).format('YYYY-MM-DD') !== day) return null;
      if (!zone) return day;
   }
   const instant = new Date(value);
   return Number.isNaN(instant.getTime()) ? null : instant.toISOString().slice(0, 10);
};

// A date-only string is that calendar day. A timestamp, string or Date, is an instant shown in local time,
// unless `calendarDate` asks for the day it stands for.
const parseDate = (value, calendarDate) => {
   if (value == null || value === '') return null;
   const day = calendarDate ? utcDay(value) : value;
   if (day == null) return null;
   const parsed = dayjs(day);
   return parsed.isValid() ? parsed : null;
};
const showDate = (value, pattern, calendarDate) => parseDate(value, calendarDate)?.format(pattern) ?? blank;

// The calendar day of a DATE value as local midnight of that day, for a date picker; null when unreadable.
export const calendarDay = value => parseDate(value, true);

// The picker value of a saved record's DATE: its calendar day, or an invalid date when there is no real day to read,
// so a form shows an empty picker and refuses to submit instead of guessing a day. A form for a new record chooses
// its own default.
export const savedDay = value => calendarDay(value) ?? dayjs(null);

// Naming the `field` makes a DATE column show its calendar day.
export const formatDate = (d, { field, calendarDate = DATE_ONLY_FIELDS.has(field) } = {}) => showDate(d, 'MMM D, YYYY', calendarDate);

// A date-only value, or the midnight that stores a calendar date: it carries no time of its own.
const midnight = /^\d{4}-\d{2}-\d{2}(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00(?::?00)?)?)?$/i;

// What a file or printout says, where there is no tooltip: the local day and time of the value, or only the day
// for a DATE column and for a calendar date without a time. Empty for a missing or unreadable value.
export const recordDate = (value, { field, dateOnly = DATE_ONLY_FIELDS.has(field), calendarDate = false, pattern = 'MMMM D, YYYY hh:mm A' } = {}) => {
   const calendar = dateOnly || calendarDate;
   if (!parseDate(value, calendar)) return '';
   const dayOnly = dateOnly || (calendar && midnight.test(value instanceof Date ? value.toISOString() : String(value)));
   return dayOnly ? formatDate(value, { calendarDate: true }) : showDate(value, pattern);
};

// A timestamp outside a grid: its local day, with the full local time in a tooltip that opens on hover or keyboard
// focus. A printout shows the time in place of the day: see the stylesheet.
export function TimestampText({ value }) {
   const full = recordDate(value);
   if (!full) return blank;
   return (
      <Tooltip describeChild title={full}>
         <span tabIndex={0} className='ds2-date' data-print={recordDate(value, { pattern: 'MMM D, YYYY h:mm A' })}>{formatDate(value)}</span>
      </Tooltip>
   );
}

// Quick search finds part of any of a cell's texts, whatever the column type.
// The empty V7 entry keeps the type's own search from taking precedence.
const quickSearch = textsOf => ({
   getApplyQuickFilterFnV7: undefined,
   getApplyQuickFilterFn: term => {
      const needle = String(term ?? '').toLowerCase();
      return needle ? params => textsOf(params).some(text => text != null && String(text).toLowerCase().includes(needle)) : null;
   }
});

const withNumericClass = existing => typeof existing === 'function'
   ? params => [existing(params), numericClass].filter(Boolean).join(' ')
   : [existing, numericClass].filter(Boolean).join(' ');

const rightAligned = col => ({
   type: 'number',
   align: 'right',
   headerAlign: 'right',
   cellClassName: withNumericClass(col.cellClassName)
});

const sortableNumber = value => (isMissing(value) ? -Number.MAX_VALUE : Number(value));
// Orders amounts as numbers, with missing values first when ascending.
export const compareNumbers = (a, b) => Math.sign(sortableNumber(a) - sortableNumber(b));

// An amount or quantity is formatted only where it is read: the cell and the printout. The CSV export holds the
// stored value, decimal text digit for digit (see exportCsv), sorting compares numbers, and the column filter offers
// text matching beside number comparisons.
const storedNumberColumn = (col, format) => ({
   filterOperators: amountFilterOperators(),
   // The text operators read the typed text; the number operators convert it themselves.
   valueParser: value => value,
   sortComparator: compareNumbers,
   // Column sizing measures the formatted text.
   measureValue: format,
   ...quickSearch(({ value }) => [value, format(value)]),
   renderCell: ({ value }) => format(value),
   ...col,
   ...rightAligned(col),
   // The CSV export reads this. Without it a number column writes its own rounded format.
   valueFormatter: ({ value }) => csvDecimal(value ?? '')
});

export const moneyColumn = col => storedNumberColumn(col, formatMoney);
export const hoursColumn = col => storedNumberColumn(col, formatQuantity);
// The value is already in percent: 45.5 shows as "45.5%".
export const percentColumn = col => ({
   ...col,
   ...rightAligned(col),
   valueFormatter: ({ value }) => formatNumber(value, n => `${percentage.format(n)}%`)
});

// The row keeps its raw value, which sorts chronologically (missing dates first when ascending).
// A DATE column (by field name, or `dateOnly: true`) shows only its calendar day. Set `calendarDate: true` on
// another column whose calendar dates are stored as UTC timestamps: it changes the day label and what filters
// match, while sorting and the tooltip keep the original time.
export const dateColumn = col => {
   const dateOnly = col.dateOnly ?? DATE_ONLY_FIELDS.has(col.field);
   const calendarDate = dateOnly || Boolean(col.calendarDate);
   const time = value => {
      const parsed = parseDate(value, calendarDate);
      if (!parsed) return -Number.MAX_VALUE;
      if (dateOnly) return parsed.valueOf();
      // In a calendar date column a string without a zone sorts as UTC, to stay within its labelled day.
      const [, day, clock = '00:00', zone] = (calendarDate && typeof value === 'string' && isoValue.exec(value)) || [];
      return dayjs(day && !zone ? `${day}T${clock}Z` : value).valueOf();
   };
   // Filters and search match the short day shown, and the day with its full month name (a timestamp's with its
   // full local time). A missing date has no text, so "is empty" finds it.
   const shortText = value => (parseDate(value, calendarDate) ? formatDate(value, { calendarDate }) : '');
   const longText = value => (calendarDate ? parseDate(value, true)?.format('MMMM D, YYYY') ?? '' : recordDate(value));
   return {
      // Every date takes about the same room, so column sizing measures one sample and parses no rows.
      widthSample: 'Sep 30, 2026',
      filterOperators: formattedFilterOperators(shortText, longText),
      ...quickSearch(({ value, formattedValue }) => [shortText(value), longText(value), formattedValue]),
      ...col,
      calendarDate,
      valueFormatter: ({ value }) => formatDate(value, { calendarDate }),
      sortComparator: col.sortComparator || ((a, b) => Math.sign(time(a) - time(b))),
      renderCell: dateOnly
         ? ({ value }) => formatDate(value, { calendarDate })
         // The grid's tabIndex lets keyboard navigation focus the date, which opens its tooltip.
         : ({ value, tabIndex }) => parseDate(value, calendarDate) ? (
            <Tooltip describeChild title={showDate(value, 'MMM D, YYYY h:mm A')}>
               {/* A printout shows `data-print` in place of the short day: see the stylesheet. */}
               <span tabIndex={tabIndex} className='ds2-date' data-print={recordDate(value, { calendarDate, pattern: 'MMM D, YYYY h:mm A' })}>{formatDate(value, { calendarDate })}</span>
            </Tooltip>
         ) : blank
   };
};

// A yes/no flag shows as Yes or No, never the raw true/false; a missing value is a dash.
// Text and 1/0 flags from the API are read as flags too; anything else shows as it is.
export const formatBoolean = value => {
   if (value == null || value === '') return blank;
   if (value === true || value === 1) return 'Yes';
   if (value === false || value === 0) return 'No';
   const text = String(value).trim().toLowerCase();
   if (text === 'true' || text === '1') return 'Yes';
   if (text === 'false' || text === '0') return 'No';
   return String(value);
};

// The cell, the export and column sizing all read the same Yes/No text. The raw value still sorts and filters.
export const booleanColumn = col => ({
   measureValue: formatBoolean,
   ...col,
   renderCell: ({ value }) => formatBoolean(value),
   valueFormatter: ({ value }) => formatBoolean(value)
});

export const applyStandardColumnTypes = (columns, { money = [], dates = [], hours = [] } = {}) => columns.map(col => {
   if (money.includes(col.field)) return moneyColumn(col);
   if (dates.includes(col.field)) return dateColumn(col);
   if (hours.includes(col.field)) return hoursColumn(col);
   return col;
});
