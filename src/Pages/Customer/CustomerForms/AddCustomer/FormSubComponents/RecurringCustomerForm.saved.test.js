import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import dayjs from 'dayjs';
import RecurringCustomerForm, { matchFrequency } from './RecurringCustomerForm';

// Only the start date picker is stood in for; the frequency and bill day controls are the real ones.
jest.mock('@mui/x-date-pickers', () => ({
   LocalizationProvider: ({ children }) => children,
   DatePicker: ({ label }) => <input aria-label={label} />
}));

let latest;
const Harness = ({ initial }) => {
   const [selectedItems, setSelectedItems] = useState({ selectedStartDate: dayjs('2026-09-15'), recurringAmount: 100, ...initial });
   latest = selectedItems;
   return <RecurringCustomerForm selectedItems={selectedItems} setSelectedItems={setSelectedItems} showBusinessPicker={false} />;
};

test.each([
   ['monthly', 'Monthly'],
   ['QUARTERLY', 'Quarterly'],
   ['semiannual', 'Semiannual'],
   ['annual', 'Annual']
])('a saved frequency of %s shows %s selected and is left as saved', (saved, shown) => {
   render(<Harness initial={{ subscriptionFrequency: saved, billingCycle: 1 }} />);
   expect(screen.getByLabelText('Subscription frequency')).toHaveValue(shown);
   expect(latest.subscriptionFrequency).toBe(saved);
});

test('matchFrequency ignores case and blanks', () => {
   expect(matchFrequency('semiAnnual')).toBe('Semiannual');
   expect(matchFrequency(null)).toBeNull();
   expect(matchFrequency('weekly')).toBeNull();
});

test('a saved bill day other than 1 or 15 stays selected as an extra choice and is left as saved', () => {
   render(<Harness initial={{ subscriptionFrequency: 'monthly', billingCycle: 5 }} />);
   expect(screen.getByLabelText('Day 5 (current)')).toBeChecked();
   expect(screen.getByLabelText('First of the month')).not.toBeChecked();
   expect(screen.getByLabelText('Fifteenth of the month')).not.toBeChecked();
   expect(latest.billingCycle).toBe(5);
});

test('no extra bill day appears for 1 or 15, and a standard day can still be chosen', () => {
   render(<Harness initial={{ subscriptionFrequency: 'Monthly', billingCycle: 15 }} />);
   expect(screen.getByLabelText('Fifteenth of the month')).toBeChecked();
   expect(screen.queryByLabelText(/\(current\)/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByLabelText('First of the month'));
   expect(latest.billingCycle).toBe('1');
});

test('the bill day group has a visible label', () => {
   render(<Harness initial={{ subscriptionFrequency: 'Monthly', billingCycle: '' }} />);
   expect(screen.getByRole('radiogroup', { name: 'Bill on' })).toBeInTheDocument();
});

test('a new client defaults to Monthly', () => {
   render(<Harness initial={{ subscriptionFrequency: null, billingCycle: '' }} />);
   expect(screen.getByLabelText('Subscription frequency')).toHaveValue('Monthly');
   expect(latest.subscriptionFrequency).toBe('Monthly');
});
