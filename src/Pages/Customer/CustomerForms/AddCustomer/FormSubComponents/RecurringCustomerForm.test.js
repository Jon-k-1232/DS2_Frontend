import dayjs from 'dayjs';
import { startDatePatch } from './RecurringCustomerForm';

describe('RecurringCustomerForm startDatePatch', () => {
  it('sends a plain calendar date for a picked date', () => {
    expect(startDatePatch(dayjs('2026-12-01T00:00:00')).startDate).toBe('2026-12-01');
  });

  it('sends no startDate when the picker is cleared', () => {
    expect(startDatePatch(null)).toEqual({ selectedStartDate: null, startDate: null });
  });

  it('never sends the literal "Invalid Date" for a half-typed date', () => {
    const patch = startDatePatch(dayjs('not a date'));
    expect(patch.startDate).toBeNull();
  });
});
