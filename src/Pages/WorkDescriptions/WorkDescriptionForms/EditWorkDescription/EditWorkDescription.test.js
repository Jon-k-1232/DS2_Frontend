import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditWorkDescriptions } from '../../../../Services/ApiCalls/PutCalls';
import EditWorkDescription from './EditWorkDescription';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditWorkDescriptions: jest.fn() }));
jest.mock('../WorkDescriptionSubComponents/WorkDescriptionOptions', () => () => <div>Editable fields</div>);

test('the Edit page shows Created on, Created by and the description ID read-only above the fields', () => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditWorkDescription
               customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Admin Person' }] } } }}
               setCustomerData={jest.fn()}
               workDescriptionData={{ general_work_description_id: 18, general_work_description: 'Prepare return', created_at: '2026-06-04T12:00:00', created_by_user_id: 90013 }}
            />
         </context.Provider>
      </MemoryRouter>
   );
   const record = screen.getByRole('region', { name: 'Work description record' });
   expect(screen.getByRole('definition', { name: 'Created on:' })).toBeVisible();
   expect(screen.getByRole('definition', { name: 'Created on:' })).toHaveTextContent(/^Jun 4, 2026$/);
   expect(screen.getByRole('definition', { name: 'Created by:' })).toHaveTextContent('Admin Person (ID 90013)');
   expect(screen.getByRole('definition', { name: 'General Work Description ID:' })).toHaveTextContent(/^18$/);
   expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
   // eslint-disable-next-line no-bitwise
   expect(record.compareDocumentPosition(screen.getByText('Editable fields')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

describe('saving', () => {
   const setCustomerData = jest.fn();
   const mount = () =>
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
               <EditWorkDescription customerData={{}} setCustomerData={setCustomerData} workDescriptionData={{ general_work_description_id: 18, general_work_description: 'Prepare return' }} />
            </context.Provider>
         </MemoryRouter>
      );
   const saveButton = () => screen.getByRole('button', { name: 'Save work description' });

   test('Save is busy while the change is saved, and a double click sends one request', async () => {
      let finish;
      postEditWorkDescriptions.mockReturnValue(new Promise(resolve => (finish = resolve)));
      mount();

      fireEvent.click(saveButton());
      fireEvent.click(saveButton());

      expect(postEditWorkDescriptions).toHaveBeenCalledTimes(1);
      expect(postEditWorkDescriptions.mock.calls[0][0]).toEqual(expect.objectContaining({ generalWorkDescriptionID: 18 }));
      expect(saveButton()).toBeDisabled();
      expect(saveButton()).toHaveAttribute('aria-busy', 'true');

      await act(async () => finish({ status: 200, message: 'Work description updated.', workDescriptionsList: {} }));

      expect(screen.getByRole('alert')).toHaveTextContent('Work description updated.');
      expect(saveButton()).toBeEnabled();
      expect(setCustomerData).toHaveBeenCalledTimes(1);
   });

   test.each([
      ['a network failure', new Error('Network Error'), 'Unable to save work description. Check the list before retrying.'],
      ['a 500 response', Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'Work descriptions unavailable' } } }), 'Work descriptions unavailable']
   ])('%s shows the error alert and allows a retry', async (_, failure, message) => {
      postEditWorkDescriptions.mockRejectedValue(failure);
      mount();

      fireEvent.click(saveButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(saveButton()).toBeEnabled();
      expect(setCustomerData).not.toHaveBeenCalled();
   });
});

test('Cancel from a direct link opens the work description register', () => {
   render(
      <MemoryRouter initialEntries={['/edit']}>
         <context.Provider value={{ loggedInUser: {} }}>
            <Routes>
               <Route path='/edit' element={<EditWorkDescription customerData={{}} workDescriptionData={{ general_work_description_id: 18 }} />} />
               <Route path='/settings/work-descriptions' element={<h1>Work descriptions</h1>} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
   expect(screen.getByRole('heading', { name: 'Work descriptions' })).toBeVisible();
   expect(postEditWorkDescriptions).not.toHaveBeenCalled();
});
