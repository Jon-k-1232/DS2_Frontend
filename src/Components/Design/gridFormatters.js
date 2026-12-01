import { Tooltip } from '@mui/material';
import dayjs from 'dayjs';
import './gridFormatters.css';

// Column helpers for MUI DataGrid. A missing or unreadable value shows as a dash, never as zero.
const blank = '—';
const numericClass = 'ds2-tabular-nums';
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const decimals = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

const formatNumber = (value, format) => {
   if (!String(value ?? '').trim() || !Number.isFinite(Number(value))) return blank;
   // `|| 0` keeps a negative zero from showing a minus sign.
   return format(Number(value) || 0);
};

export const formatMoney = n => formatNumber(n, dollars.format);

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

export const formatDate = (d, { calendarDate = false } = {}) => showDate(d, 'MMM D, YYYY', calendarDate);

// A date-only value, or the midnight that stores a calendar date: it carries no time of its own.
const midnight = /^\d{4}-\d{2}-\d{2}(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00(?::?00)?)?)?$/i;

// What a file or printout says, where there is no tooltip: the local day and time of the value, or
// only the day for a calendar date without a time. Empty for a missing or unreadable value.
export const recordDate = (value, { calendarDate = false, pattern = 'MMMM D, YYYY hh:mm A' } = {}) => {
   if (!parseDate(value, calendarDate)) return '';
   const dayOnly = calendarDate && midnight.test(value instanceof Date ? value.toISOString() : String(value));
   return dayOnly ? formatDate(value, { calendarDate }) : showDate(value, pattern);
};

const withNumericClass = existing => typeof existing === 'function'
   ? params => [existing(params), numericClass].filter(Boolean).join(' ')
   : [existing, numericClass].filter(Boolean).join(' ');

const numberColumn = (col, format) => ({
   ...col,
   type: 'number',
   align: 'right',
   headerAlign: 'right',
   valueFormatter: ({ value }) => format(value),
   cellClassName: withNumericClass(col.cellClassName)
});

export const moneyColumn = col => numberColumn(col, formatMoney);
export const hoursColumn = col => numberColumn(col, value => formatNumber(value, decimals.format));
// The value is already in percent: 45.5 shows as "45.5%".
export const percentColumn = col => numberColumn(col, value => formatNumber(value, n => `${percentage.format(n)}%`));

// The row keeps its raw value, which sorts chronologically (missing dates first when ascending).
// Set `calendarDate: true` on a column whose calendar dates are stored as UTC timestamps. It changes only the
// day label: sorting and the tooltip keep the original time.
export const dateColumn = col => {
   const { calendarDate } = col;
   const time = value => {
      if (!parseDate(value, calendarDate)) return -Number.MAX_VALUE;
      // In a calendar date column a string without a zone sorts as UTC, to stay within its labelled day.
      const [, day, clock = '00:00', zone] = (calendarDate && typeof value === 'string' && isoValue.exec(value)) || [];
      return dayjs(day && !zone ? `${day}T${clock}Z` : value).valueOf();
   };
   return {
      ...col,
      valueFormatter: ({ value }) => formatDate(value, { calendarDate }),
      sortComparator: col.sortComparator || ((a, b) => Math.sign(time(a) - time(b))),
      // The grid's tabIndex lets keyboard navigation focus the date, which opens its tooltip.
      renderCell: ({ value, tabIndex }) => parseDate(value, calendarDate) ? (
         <Tooltip describeChild title={showDate(value, 'MMM D, YYYY h:mm A')}>
            {/* A printout shows `data-print` in place of the short day: see the stylesheet. */}
            <span tabIndex={tabIndex} className='ds2-date' data-print={recordDate(value, { calendarDate, pattern: 'MMM D, YYYY h:mm A' })}>{formatDate(value, { calendarDate })}</span>
         </Tooltip>
      ) : blank
   };
};

export const applyStandardColumnTypes = (columns, { money = [], dates = [], hours = [] } = {}) => columns.map(col => {
   if (money.includes(col.field)) return moneyColumn(col);
   if (dates.includes(col.field)) return dateColumn(col);
   if (hours.includes(col.field)) return hoursColumn(col);
   return col;
});
