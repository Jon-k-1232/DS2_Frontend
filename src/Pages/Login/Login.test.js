import { render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LogoOnlyLayout from '../../Layouts/LogoOnlyLayout';
import Login from './Login';

jest.mock('./LoginForm', () => () => <button>Google sign-in</button>);

const mount = (path, appVersion = '1.2.3') =>
   render(
      <HelmetProvider>
         <ThemeProvider theme={createTheme()}>
            <MemoryRouter initialEntries={[path]}>
               <Routes>
                  <Route element={<LogoOnlyLayout />}>
                     <Route path='/login' element={<Login appVersion={appVersion} />} />
                     <Route path='/404' element={<div>Missing page</div>} />
                  </Route>
               </Routes>
            </MemoryRouter>
         </ThemeProvider>
      </HelmetProvider>
   );

test.each(['/login', '/login/'])('%s shows one sign-in card holding the only DS | 2 logo', path => {
   const { container } = mount(path);
   expect(screen.getAllByText('DS | 2')).toHaveLength(1);
   const cards = container.querySelectorAll('.MuiPaper-outlined');
   expect(cards).toHaveLength(1);
   const card = within(cards[0]);
   expect(card.getByText('DS | 2')).toBeVisible();
   expect(card.getByRole('heading', { name: 'Sign in to DS2' })).toBeVisible();
   expect(card.getByRole('button', { name: 'Google sign-in' })).toBeVisible();
   expect(card.getByText('v 1.2.3')).toBeVisible();
   expect(screen.queryByRole('banner')).not.toBeInTheDocument();
   expect(screen.queryByText('Hi, Welcome Back')).not.toBeInTheDocument();
});

test.each(['Loading...', 'Unknown', ''])('no version line is shown while the version is %p', appVersion => {
   mount('/login', appVersion);
   expect(screen.getByRole('heading', { name: 'Sign in to DS2' })).toBeVisible();
   expect(screen.queryByText(/^v /)).not.toBeInTheDocument();
   expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
});

test('another page in the same layout keeps the logo in its header', () => {
   mount('/404');
   expect(within(screen.getByRole('banner')).getByText('DS | 2')).toBeVisible();
});
