import { act, render, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import NameForm from './NameForm';
import AddressForm from './AddressForm';
import RecurringCustomerForm from './RecurringCustomerForm';

// Every client field is a small outlined control of its own; no page has to restyle it.
const expectSmallOutlined = field => {
   const box = field.closest('.MuiInputBase-root');
   expect(box).toHaveClass('MuiOutlinedInput-root');
   expect(box).toHaveClass('MuiInputBase-sizeSmall');
   expect(box).not.toHaveClass('MuiInput-underline');
   expect(box.querySelector('fieldset.MuiOutlinedInput-notchedOutline')).not.toBeNull();
   return box;
};
const expectFocusRing = field => {
   const box = field.closest('.MuiInputBase-root');
   act(() => field.focus());
   expect(box).toHaveClass('Mui-focused');
   act(() => field.blur());
   expect(box).not.toHaveClass('Mui-focused');
};

const nameItems = { customerFirstName: '', customerLastName: 'Van Buren', customerBusinessName: '', isCommercialCustomer: true };
const addressItems = { customerStreet: '', customerCity: '', customerState: '', customerZip: '', customerPhone: '', customerEmail: '' };

test('the name fields are small outlined inputs that keep their labels, focus and error states', () => {
   render(<NameForm selectedItems={nameItems} setSelectedItems={jest.fn()} errors={{ customerFirstName: 'First name is required.', customerBusinessName: 'Business name is required.' }} />);
   for (const name of ['Business name', 'First name', 'Last name']) {
      const field = screen.getByRole('textbox', { name });
      expectSmallOutlined(field);
      expectFocusRing(field);
   }
   const first = screen.getByRole('textbox', { name: 'First name' });
   expect(first).toBeInvalid();
   expect(first.closest('.MuiInputBase-root')).toHaveClass('Mui-error');
   expect(first).toHaveAccessibleDescription('First name is required.');
   const last = screen.getByRole('textbox', { name: 'Last name' });
   expect(last).toBeValid();
   expect(last.closest('.MuiInputBase-root')).not.toHaveClass('Mui-error');
});

test('the address fields, State included, are small outlined inputs that keep their labels', () => {
   render(<AddressForm selectedItems={addressItems} setSelectedItems={jest.fn()} />);
   for (const name of ['Street address', 'City', 'Zip', 'Phone', 'Email']) {
      const field = screen.getByRole('textbox', { name });
      expectSmallOutlined(field);
      expectFocusRing(field);
   }
   const state = screen.getByRole('combobox', { name: 'State' });
   expectSmallOutlined(state);
   expectFocusRing(state);
});

test('the recurring fields, start date included, are small outlined inputs without the underline override', () => {
   render(<RecurringCustomerForm selectedItems={{ selectedStartDate: dayjs('2026-09-15'), recurringAmount: 100, billingCycle: '1', subscriptionFrequency: 'Monthly' }} setSelectedItems={jest.fn()} showBusinessPicker={false} />);
   const start = screen.getByLabelText(/^Select start date/);
   expectSmallOutlined(start);
   expect(start.closest('.recurringDate')).toBeNull();
   const frequency = screen.getByRole('combobox', { name: 'Subscription frequency' });
   expectSmallOutlined(frequency);
   expectFocusRing(frequency);
   const amount = screen.getByRole('spinbutton', { name: 'Recurring amount' });
   expectSmallOutlined(amount);
   expectFocusRing(amount);
});
