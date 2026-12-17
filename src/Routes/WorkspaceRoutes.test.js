import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, useLocation, useNavigationType } from 'react-router-dom';
import workspaceRoutes from './WorkspaceRoutes';
import { context } from '../App';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../Pages/BillingEntities/CreditTransferPage', () => () => <h1>Credit transfer page</h1>);
jest.mock('../Pages/TimeTracking/Upload/UploadTimeTracker', () => () => <h1>Upload tracker</h1>);
jest.mock('../Pages/TimeTracking/History/TimeTrackerHistory', () => () => <h1>Tracker history</h1>);
jest.mock('../Pages/Analytics/ClientWorkPage', () => () => <h1>Client Work Report</h1>);

function Location() {
   const { pathname, search, hash } = useLocation();
   return <output>{useNavigationType()} {pathname}{search}{hash}</output>;
}

const denied = 'Only managers, admins and super admins can open this page.';

function renderRoute(path, accessLevel) {
   render(
      <context.Provider value={{ loggedInUser: { accessLevel } }}>
         <MemoryRouter initialEntries={[path]}>
            <Routes>{workspaceRoutes({})}</Routes>
         </MemoryRouter>
      </context.Provider>
   );
}

test.each([
   ['/payments/transfers', 'User', denied, '/time-tracking/upload', 'Credit transfer page'],
   ['/payments/transfers', 'employee', denied, '/time-tracking/upload', 'Credit transfer page'],
   ['/reports/client-work', 'admin', 'Only super admins can open this page.', '/clients', 'Client Work Report']
])('%s denies %s access', async (path, role, message, home, heading) => {
   renderRoute(path, role);
   expect(await screen.findByText(message)).toBeVisible();
   expect(screen.getByRole('alert')).toHaveTextContent(message);
   expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', home);
   expect(screen.queryByText(heading)).not.toBeInTheDocument();
});

test.each([
   ['/payments/transfers', 'manager', 'Credit transfer page'],
   ['/payments/transfers', 'admin', 'Credit transfer page'],
   ['/reports/client-work', 'super admin', 'Client Work Report']
])('%s allows %s access', async (path, role, heading) => {
   renderRoute(path, role);
   expect(await screen.findByText(heading)).toBeVisible();
});

test.each([
   ['/time-tracking','Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/unknown/nested', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/settings/unknown', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/trackingAdministration/unknown', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/upload', 'Upload tracker', 'POP /time-tracking/upload'],
   ['/time-tracking/history', 'Tracker history', 'POP /time-tracking/history']
])('%s opens the expected tracker page', async (path, heading, destination) => {
   render(
      <MemoryRouter initialEntries={[`${path}?week=1#tracker`]}>
         <Routes>{workspaceRoutes({})}</Routes>
         <Location />
      </MemoryRouter>
   );
   expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
   expect(screen.getByRole('status')).toHaveTextContent(`${destination}?week=1#tracker`);
});
