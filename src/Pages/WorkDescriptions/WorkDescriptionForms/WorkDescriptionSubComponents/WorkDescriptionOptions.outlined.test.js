import { act, render, screen } from '@testing-library/react';
import WorkDescriptionOptions from './WorkDescriptionOptions';

// The work description fields are small outlined controls of their own; no page has to restyle them.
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

test('the work description fields are small outlined inputs that keep their labels', () => {
   render(<WorkDescriptionOptions selectedItems={{ estimatedTime: '', generalWorkDescription: '', isGeneralWorkDescriptionActive: true }} setSelectedItems={jest.fn()} />);
   expectSmallOutlined('textbox', 'Generalized work description');
   expectSmallOutlined('spinbutton', 'Estimated time for task');
   expect(screen.getByRole('checkbox', { name: 'Active' })).toBeChecked();
});
