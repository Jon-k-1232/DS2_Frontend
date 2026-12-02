import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import EditUser from './EditUser';
import EditJob from '../../../Jobs/JobForms/EditJob/EditJob';
import EditWorkDescription from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTeamMember: jest.fn(), postEditCustomerJob: jest.fn(), postEditWorkDescriptions: jest.fn() }));

const customerData = { customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };
const mount = page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
   </MemoryRouter>
);

// The shared fields are MUI small outlined inputs themselves; the card does not have to draw an outline for them.
/* The responsive cell and the outline are DOM ancestors of the labeled input. */
/* eslint-disable testing-library/no-node-access */
const expectOutlined = (role, name) => {
   const field = screen.getByRole(role, { name });
   const box = field.closest('.MuiInputBase-root');
   expect(field.closest('.MuiFormControl-root')).toHaveClass('MuiFormControl-fullWidth');
   expect(field.closest('.MuiGrid-item')).toHaveClass('MuiGrid-grid-xs-12');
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
/* eslint-enable testing-library/no-node-access */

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
