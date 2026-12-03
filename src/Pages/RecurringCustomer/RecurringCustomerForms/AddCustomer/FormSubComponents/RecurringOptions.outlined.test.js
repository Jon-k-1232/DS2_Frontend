import { act, render, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import RecurringOptions from './RecurringOptions';

jest.mock('../../../../../Components/Lookups/CustomerPicker', () => () => null);

// The recurring plan fields, start date included, are small outlined controls; none carries the shared
// myDatePicker class whose stylesheet strips the outline.
const expectSmallOutlined = field => {
   const box = field.closest('.MuiInputBase-root');
   expect(box).toHaveClass('MuiOutlinedInput-root');
   expect(box).toHaveClass('MuiInputBase-sizeSmall');
   expect(box).not.toHaveClass('MuiInput-underline');
   expect(box.querySelector('fieldset.MuiOutlinedInput-notchedOutline')).not.toBeNull();
   expect(field.closest('.myDatePicker')).toBeNull();
   act(() => field.focus());
   expect(box).toHaveClass('Mui-focused');
   act(() => field.blur());
   expect(box).not.toHaveClass('Mui-focused');
};

test('the recurring plan fields, start date included, are small outlined inputs that keep their labels', () => {
   render(
      <RecurringOptions
         customerData={{}}
         selectedItems={{ selectedCustomer: null, selectedBillingDay: null, selectedFrequency: null, recurringAmount: '', selectedStartDate: dayjs('2026-09-15') }}
         setSelectedItems={jest.fn()}
      />
   );
   expectSmallOutlined(screen.getByLabelText(/^Select start date/));
   expectSmallOutlined(screen.getByRole('combobox', { name: 'Select billing day' }));
   expectSmallOutlined(screen.getByRole('combobox', { name: 'Select billing frequency' }));
   expectSmallOutlined(screen.getByRole('spinbutton', { name: 'Recurring amount' }));
});
