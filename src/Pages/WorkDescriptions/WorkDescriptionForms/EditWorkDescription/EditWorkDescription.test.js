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
   const record = screen.getByRole('region', { name: 'Work description record' });
   expect(screen.getByRole('definition', { name: 'Created on:' })).toBeVisible();
   expect(screen.getByRole('definition', { name: 'Created on:' })).toHaveTextContent(/^Jun 4, 2026$/);
   expect(screen.getByRole('definition', { name: 'Created by:' })).toHaveTextContent('Admin Person (ID 90013)');
   expect(screen.getByRole('definition', { name: 'General Work Description ID:' })).toHaveTextContent(/^18$/);
   expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
   // eslint-disable-next-line no-bitwise
   expect(record.compareDocumentPosition(screen.getByText('Editable fields')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
