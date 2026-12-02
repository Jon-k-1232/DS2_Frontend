import { act, render, screen } from '@testing-library/react';
import TeamMemberName from './TeamMemberNameForm';
import RateSelections from './RateSelections';
import AccessSelections from './AccessSelections';

// Every user field is a small outlined control of its own; no page has to restyle it.
const expectSmallOutlined = (role, name) => {
   const field = screen.getByRole(role, { name });
   const box = field.closest('.MuiInputBase-root');
   expect(box).toHaveClass('MuiOutlinedInput-root');
   expect(box).toHaveClass('MuiInputBase-sizeSmall');
   expect(box).not.toHaveClass('MuiInput-underline');
   expect(box.querySelector('fieldset.MuiOutlinedInput-notchedOutline')).not.toBeNull();
   expect(screen.getByText(name, { selector: 'label' })).toHaveClass('MuiInputLabel-outlined');
   act(() => field.focus());
   expect(box).toHaveClass('Mui-focused');
   act(() => field.blur());
   expect(box).not.toHaveClass('Mui-focused');
};

test('the name and email fields are small outlined inputs that keep their labels', () => {
   render(<TeamMemberName selectedItems={{ userFirstName: '', userLastName: '', userDisplayName: '', userEmail: '' }} setSelectedItems={jest.fn()} />);
   for (const name of ['First Name', 'Last Name', 'Display Name', 'Email']) expectSmallOutlined('textbox', name);
});

test('on the edit page only the display name and email show, still small and outlined', () => {
   render(<TeamMemberName page='editUser' selectedItems={{ userDisplayName: 'Pat', userEmail: 'pat@example.com' }} setSelectedItems={jest.fn()} />);
   expect(screen.queryByRole('textbox', { name: 'First Name' })).toBeNull();
   expect(screen.queryByRole('textbox', { name: 'Last Name' })).toBeNull();
   for (const name of ['Display Name', 'Email']) expectSmallOutlined('textbox', name);
});

test('the rate fields are small outlined number inputs that keep their labels', () => {
   render(<RateSelections selectedItems={{ costRate: '', billingRate: '' }} setSelectedItems={jest.fn()} />);
   for (const name of ['Cost Rate', 'Billing Rate']) expectSmallOutlined('spinbutton', name);
});

test('the role and access level fields are small outlined inputs that keep their labels', () => {
   render(<AccessSelections selectedItems={{ role: '', accessLevel: null }} setSelectedItems={jest.fn()} />);
   expectSmallOutlined('textbox', 'Role');
   expectSmallOutlined('combobox', 'Access Level');
});
