import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ManagerRoute from './ManagerAndAdminProtectedAccess';
import AdminRoute from './AdminProtectedAccess';
import SuperAdminRoute from './SuperAdminAccess';
import { context } from '../App';
jest.mock('../App', () => ({ context: require('react').createContext({}) }));

const mount = (accessLevel, Route, text) => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accessLevel } }}><Route><div>{text}</div></Route></context.Provider>
   </MemoryRouter>
);

it.each(['Manager', 'Admin', 'Super Admin', 'Owner', 'owner'])('F37 admits backend manager-role %s to ledger pages', accessLevel => {
   mount(accessLevel, ManagerRoute, 'Ledger page');
   expect(screen.getByText('Ledger page')).toBeInTheDocument();
});
it.each(['User', 'employee', undefined])('F37 denies ordinary role %s', accessLevel => {
   mount(accessLevel, ManagerRoute, 'Ledger page');
   expect(screen.queryByText('Ledger page')).not.toBeInTheDocument();
   expect(screen.getByRole('alert')).toHaveTextContent('Only managers, admins and super admins can open this page.');
   expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/time-tracking/upload');
});
it.each([
   [AdminRoute, 'Only admins and super admins can open this page.'],
   [SuperAdminRoute, 'Only super admins can open this page.']
])('F37 keeps Owner outside higher-privilege routes (%#)', (Route, notice) => {
   mount('Owner', Route, 'Privileged page');
   expect(screen.queryByText('Privileged page')).not.toBeInTheDocument();
   expect(screen.getByRole('alert')).toHaveTextContent(notice);
});
it('sends a denied manager back to the client list', () => {
   mount('Manager', SuperAdminRoute, 'Privileged page');
   expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/clients');
});
