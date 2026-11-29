import dayjs from 'dayjs';

// Per-business billing increment (billing_entities.billing_increment_minutes).
export const BILLING_INCREMENTS = [1, 5, 6, 10, 15];
export const DEFAULT_BILLING_INCREMENT = 6;

/** A missing or unsupported value falls back to six minutes. */
export const billingIncrement = value => (BILLING_INCREMENTS.includes(Number(value)) ? Number(value) : DEFAULT_BILLING_INCREMENT);

// Same rule as backend timeAmounts: round each duration UP to the business increment.
// This is the one hours formula; quantities carry at most four decimals.
export const incrementHours = (minutes, increment) => {
   const size = billingIncrement(increment);
   return Number((Math.ceil(minutes / size) * size / 60).toFixed(4));
};

// Float error of a few units in the last place, relative to the value.
const FLOAT_NOISE = 8 * Number.EPSILON;

/**
 * The minutes in typed decimal hours, with fractions kept: 0.09 h is 5.4
 * minutes, 0.083334 h is 5.00004 and 0.2500000000001 h is 15.000000000006,
 * each billed as the next increment. Only the float error of the
 * multiplication itself is dropped, i.e. a result within a few units in the
 * last place of a fifteen-digit value: 1.05 * 60 = 63.00000000000001 is 63, and
 * spinner steps such as 2 * 5 / 60 h stay whole minutes.
 */
export const hoursToMinutes = hours => {
   const minutes = Number(hours) * 60;
   if (!Number.isFinite(minutes)) return minutes;
   const clean = Number(minutes.toPrecision(15));
   return Math.abs(clean - minutes) <= Math.abs(minutes) * FLOAT_NOISE ? clean : minutes;
};

/**
 * The shortest hours text (two decimals at least) whose minutes are exactly
 * these, so re-entering the shown duration bills the same: 6 minutes is
 * "0.10", 15.1 minutes is 0.25166… h rather than 0.25 (which is 15 minutes).
 */
export const minutesToHoursText = minutes => {
   const target = Number(minutes);
   const hours = target / 60;
   if (!Number.isFinite(hours)) return '';
   for (let places = 2; places <= 20; places += 1) {
      const text = hours.toFixed(places);
      if (hoursToMinutes(text) === target) return text;
   }
   return String(hours);
};

/** The billable durations within one hour, e.g. 6, 12, ... 60. */
export const billingMinuteChoices = increment => {
   const size = billingIncrement(increment);
   return Array.from({ length: 60 / size }, (_, index) => (index + 1) * size);
};

/** The step of an hours input: one increment, unrounded so repeated steps stay on whole increments. */
export const billingHoursStep = increment => billingMinuteChoices(increment)[0] / 60;

/** "6 minutes (0.1 h)" */
export const billingIncrementLabel = increment => {
   const size = billingIncrement(increment);
   return `${size} ${size === 1 ? 'minute' : 'minutes'} (${incrementHours(size, size)} h)`;
};

export const incrementTimeCalculation = (startTime, endTime, userInputMinutes, increment) => {
   const supplied = userInputMinutes !== undefined && userInputMinutes !== null && userInputMinutes !== '';
   const minutes = supplied ? Number(userInputMinutes) : dayjs(endTime).diff(dayjs(startTime), 'minutes', true);
   if (!Number.isFinite(minutes) || minutes < 0) return NaN;
   return incrementHours(minutes, increment);
};

/** The form values with the billed hours of their entered duration at this increment. */
export const withBilledHours = (items, increment) => ({ ...items, quantity: incrementHours(items.minutes, increment) });

/** Billed hours for display: two to four decimals, e.g. 0.10, 1.25, 0.1667. */
export const formatBilledHours = quantity => Number(quantity).toFixed(4).replace(/0{1,2}$/, '');

// Integer quantity units x integer rate cents, rounded once to cents.
const priceUnits = (quantity, rate, perUnit) => Math.round(Math.round(Number(quantity) * perUnit) * Math.round(Number(rate) * 100) / perUnit) / 100;

/** Charges: the quantity counts in hundredths. */
export const priceQuantity = (quantity, rate) => priceUnits(quantity, rate, 100);

/** Billed time: the hours count in ten-thousandths. */
export const priceTimeQuantity = (quantity, rate) => priceUnits(quantity, rate, 10000);

export const priceTransaction = (transactionType, quantity, rate) =>
   (String(transactionType || '').toUpperCase() === 'TIME' ? priceTimeQuantity : priceQuantity)(quantity, rate);
