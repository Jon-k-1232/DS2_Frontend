import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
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
   const record = screen.getByRole('table', { name: 'Work description record' });
   expect(screen.getByRole('row', { name: 'Created on: June 04, 2026' })).toBeVisible();
   expect(screen.getByRole('row', { name: /Created by:/ })).toHaveTextContent('Admin Person (ID 90013)');
   expect(screen.getByRole('row', { name: 'General Work Description ID: 18' })).toBeVisible();
   expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
   // eslint-disable-next-line no-bitwise
   expect(record.compareDocumentPosition(screen.getByText('Editable fields')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
