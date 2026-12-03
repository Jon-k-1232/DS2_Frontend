import { fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../../../App';
import EditUser from './EditUser';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTeamMember: jest.fn() }));

const user = (id, name) => ({ user_id: id, account_id: 9001, display_name: name, email: `${name}@example.com`, cost_rate: 10, billing_rate: 20, job_title: 'Staff', access_level: 'User', is_user_active: true });
const page = userData => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <EditUser customerData={{}} setCustomerData={() => {}} userData={userData} />
      </context.Provider>
   </MemoryRouter>
);

test('a different user\'s data replaces the form', () => {
   const { rerender } = render(page(user(1, 'Ada')));
   expect(screen.getByLabelText('Display name')).toHaveValue('Ada');
   rerender(page(user(2, 'Grace')));
   expect(screen.getByLabelText('Display name')).toHaveValue('Grace');
   expect(screen.getByLabelText('Email')).toHaveValue('Grace@example.com');
});

test('data that arrives after the first render fills the form', () => {
   const { rerender } = render(page(undefined));
   expect(screen.getByLabelText('Display name')).toHaveValue('');
   rerender(page(user(1, 'Ada')));
   expect(screen.getByLabelText('Display name')).toHaveValue('Ada');
});

test('a refresh of the same user keeps what is being typed', () => {
   const { rerender } = render(page(user(1, 'Ada')));
   fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Ada L.' } });
   rerender(page({ ...user(1, 'Ada'), billing_rate: 25 }));
   expect(screen.getByLabelText('Display name')).toHaveValue('Ada L.');
});

test('Cancel returns to the page that opened the user editor', async () => {
   render(
      <BrowserRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Routes>
               <Route path='/' element={<Link to='/edit'>Edit Ada</Link>} />
               <Route path='/edit' element={<EditUser customerData={{}} userData={user(1, 'Ada')} />} />
            </Routes>
         </context.Provider>
      </BrowserRouter>
   );
   fireEvent.click(screen.getByRole('link', { name: 'Edit Ada' }));
   fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
   expect(await screen.findByRole('link', { name: 'Edit Ada' })).toBeVisible();
});
