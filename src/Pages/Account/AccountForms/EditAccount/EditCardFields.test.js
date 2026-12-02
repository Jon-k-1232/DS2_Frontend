import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TextField } from '@mui/material';
import { context } from '../../../../App';
import EditUser from './EditUser';
import EditJob from '../../../Jobs/JobForms/EditJob/EditJob';
import EditWorkDescription, { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTeamMember: jest.fn(), postEditCustomerJob: jest.fn(), postEditWorkDescriptions: jest.fn() }));

const customerData = { customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };
const mount = page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
   </MemoryRouter>
);

// The shared fields are MUI small outlined inputs themselves; the card does not have to draw an outline for them.
const expectOutlined = (role, name) => {
   const field = screen.getByRole(role, { name });
   const box = field.closest('.MuiInputBase-root');
   expect(box).toHaveClass('MuiOutlinedInput-root');
   expect(box).toHaveClass('MuiInputBase-sizeSmall');
   expect(box).not.toHaveClass('MuiInput-root');
   expect(box).not.toHaveClass('MuiInput-underline');
   expect(box.querySelector('fieldset.MuiOutlinedInput-notchedOutline')).not.toBeNull();
   act(() => field.focus());
   expect(box).toHaveClass('Mui-focused');
   const label = screen.getByText(name, { selector: 'label' });
   expect(label).toHaveClass('MuiInputLabel-outlined');
   expect(label).toHaveClass('MuiInputLabel-shrink');
   act(() => field.blur());
   expect(box).not.toHaveClass('Mui-focused');
};

test('the user editor outlines its shared text field and autocomplete', () => {
   mount(<EditUser customerData={{}} setCustomerData={jest.fn()} userData={{ user_id: 7, job_title: 'Preparer', access_level: 'Admin' }} />);
   expectOutlined('textbox', 'Role');
   expectOutlined('combobox', 'Access Level');
});

test('the job editor outlines its shared text field and autocomplete', () => {
   mount(<EditJob customerData={customerData} setCustomerData={jest.fn()} jobData={{ customer_job_id: 9, notes: 'Extension', is_quote: false, is_job_complete: false }} />);
   expectOutlined('textbox', 'Job Notes');
   expectOutlined('combobox', 'Type Of Job');
});

test('the work description editor outlines its shared text field', () => {
   mount(<EditWorkDescription customerData={{}} setCustomerData={jest.fn()} workDescriptionData={{ general_work_description_id: 18, general_work_description: 'Prepare return', estimated_time: 1, is_general_work_description_active: true }} />);
   expectOutlined('textbox', 'Generalized Work Description');
});

// jsdom does no layout and drops `min()` from computed styles, so these read the rules the cards emit.
const emittedCss = () => Array.from(document.querySelectorAll('style'), style => style.textContent).join('').replace(/\s/g, '');

test('the work description editor lets its fixed-width fields shrink to a narrow card', () => {
   mount(<EditWorkDescription customerData={{}} setCustomerData={jest.fn()} workDescriptionData={{ general_work_description_id: 18, general_work_description: 'Prepare return', estimated_time: 1, is_general_work_description_active: true }} />);
   const grid = screen.getByRole('textbox', { name: 'Generalized Work Description' }).closest('.MuiFormControl-root').parentElement;
   expect(grid).toHaveClass('MuiBox-root');
   expect(emittedCss()).toMatch(/>\.MuiBox-root\{grid-template-columns:minmax\(0,1fr\);/);
   expect(emittedCss()).toMatch(/\.MuiFormControl-root:not\(\.MuiFormControl-fullWidth\),[^{}]*\.MuiAutocomplete-root\{max-width:min\(100%,350px\);/);
});

test('an outlined field in error keeps its own error outline inside an edit card', () => {
   render(
      <SummaryCard label='Edit card' sx={editCardFieldsSx}>
         <TextField variant='outlined' size='small' label='Amount' error />
      </SummaryCard>
   );
   const field = screen.getByRole('textbox', { name: 'Amount' });
   expect(field).toBeInvalid();
   const box = field.closest('.MuiInputBase-root');
   expect(box).toHaveClass('MuiOutlinedInput-root', 'MuiInputBase-sizeSmall', 'Mui-error');
   expect(box.querySelector('fieldset.MuiOutlinedInput-notchedOutline')).not.toBeNull();
});

// Transactions' edit pages still pass underlined fields through editCardFieldsSx; the card outlines them.
test('a field in error keeps an error outline', () => {
   render(
      <SummaryCard label='Edit card' sx={editCardFieldsSx}>
         <TextField variant='standard' label='Amount' error />
      </SummaryCard>
   );
   expect(screen.getByRole('textbox', { name: 'Amount' }).closest('.MuiInput-root')).toHaveStyle({ borderColor: '#d32f2f' });
});
