import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import dayjs from 'dayjs';
import RecurringCustomerForm from './RecurringCustomerForm';
import RecurringOptions from '../../../../RecurringCustomer/RecurringCustomerForms/AddCustomer/FormSubComponents/RecurringOptions';
import { formObjectForNewRecurringCustomerPost } from '../../../../../Services/SharedPostObjects/SharedPostObjects';

jest.mock('../../../../../Components/Lookups/CustomerPicker', () => () => null);
// Stands in for typing into the picker. Only a DatePicker is provided: a start date has no time of day.
jest.mock('@mui/x-date-pickers', () => ({
   LocalizationProvider: ({ children }) => children,
   DatePicker: ({ label, value, onChange }) => (
      <input aria-label={label} defaultValue={require('dayjs')(value).format('YYYY-MM-DD')} onChange={e => onChange(require('dayjs')(e.target.value))} />
   )
}));

let latest;
const Harness = ({ Form }) => {
   const [selectedItems, setSelectedItems] = useState({ selectedStartDate: dayjs('2026-09-15'), recurringAmount: '', billingCycle: '1' });
   latest = selectedItems;
   return <Form selectedItems={selectedItems} setSelectedItems={setSelectedItems} showBusinessPicker={false} />;
};

test.each([
   ['client', RecurringCustomerForm],
   ['recurring plan', RecurringOptions]
])('the %s start date is picked and held as a calendar day', (_, Form) => {
   render(<Harness Form={Form} />);
   fireEvent.change(screen.getByLabelText('Select Start Date'), { target: { value: '2026-11-20' } });
   expect(latest.startDate).toBe('2026-11-20');
});

test('a new recurring plan posts the picked day alone', () => {
   render(<Harness Form={RecurringOptions} />);
   fireEvent.change(screen.getByLabelText('Select Start Date'), { target: { value: '2026-11-20' } });
   const posted = formObjectForNewRecurringCustomerPost({ ...latest, selectedCustomer: { customer_id: 1 } }, { accountID: 1, userID: 1 });
   expect(posted.startDate).toBe('2026-11-20');
});
