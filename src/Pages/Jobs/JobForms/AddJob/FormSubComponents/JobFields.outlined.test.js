import { act, render, screen } from '@testing-library/react';
import NewJobCategorySelections from './NewJobCategory';
import NewJobDescriptionSelections from './NewJobDescriptionSelections';
import NewJobSelections from './NewJobSelections';

jest.mock('../../../../../Components/Lookups/CustomerPicker', () => () => null);

// Every job field is a small outlined control of its own; no page has to restyle it.
// `role` may be null for a field whose input has no implicit role (Job Description has type='string').
const expectSmallOutlined = (role, name) => {
   const field = role ? screen.getByRole(role, { name }) : screen.getByLabelText(name);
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

test('the new job category field is a small outlined input that keeps its label', () => {
   render(<NewJobCategorySelections customerData={{}} selectedItems={{ selectedNewJobCategory: '' }} setSelectedItems={jest.fn()} />);
   expectSmallOutlined('textbox', 'New job category');
});

test('the job type fields are small outlined inputs that keep their labels', () => {
   render(<NewJobDescriptionSelections customerData={{}} selectedItems={{ jobDescription: '', customerJobCategory: null, bookRate: '', estimatedStraightTime: '' }} setSelectedItems={jest.fn()} />);
   expectSmallOutlined(null, 'Job description');
   expectSmallOutlined('combobox', 'Job category');
   expectSmallOutlined('spinbutton', 'Book rate');
   expectSmallOutlined('spinbutton', 'Estimated time in hours');
});

test('the job fields are small outlined inputs that keep their labels', () => {
   const blank = { selectedCustomer: null, selectedJobDescription: null, isQuote: false, quoteAmount: '', agreedJobAmount: '', isJobComplete: false, notes: '', isBillable: true };
   render(<NewJobSelections customerData={{}} selectedItems={blank} setSelectedItems={jest.fn()} />);
   expectSmallOutlined('spinbutton', 'Job quote amount');
   expectSmallOutlined('combobox', 'Filter job types by category');
   expectSmallOutlined('spinbutton', 'Agreed job amount');
   expectSmallOutlined('combobox', 'Type of job');
   expectSmallOutlined('textbox', 'Job notes');
});
