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
   expectSmallOutlined('textbox', 'New Job Category');
});

test('the job type fields are small outlined inputs that keep their labels', () => {
   render(<NewJobDescriptionSelections customerData={{}} selectedItems={{ jobDescription: '', customerJobCategory: null, bookRate: '', estimatedStraightTime: '' }} setSelectedItems={jest.fn()} />);
   expectSmallOutlined(null, 'Job Description');
   expectSmallOutlined('combobox', 'Job Category');
   expectSmallOutlined('spinbutton', 'Book Rate');
   expectSmallOutlined('spinbutton', 'Estimated Time In Hours');
});

test('the job fields are small outlined inputs that keep their labels', () => {
   const blank = { selectedCustomer: null, selectedJobDescription: null, isQuote: false, quoteAmount: '', agreedJobAmount: '', isJobComplete: false, notes: '', isBillable: true };
   render(<NewJobSelections customerData={{}} selectedItems={blank} setSelectedItems={jest.fn()} />);
   expectSmallOutlined('spinbutton', 'Job Quote Amount');
   expectSmallOutlined('combobox', 'Filter Job Types By Category');
   expectSmallOutlined('spinbutton', 'Agreed Job Amount');
   expectSmallOutlined('combobox', 'Type Of Job');
   expectSmallOutlined('textbox', 'Job Notes');
});
