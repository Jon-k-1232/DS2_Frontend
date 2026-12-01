import { render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LogoOnlyLayout from '../../Layouts/LogoOnlyLayout';
import Login from './Login';

jest.mock('./LoginForm', () => () => null);

test('the login route renders one DS | 2 logo in the layout header', () => {
   render(
      <HelmetProvider>
         <ThemeProvider theme={createTheme()}>
            <MemoryRouter initialEntries={['/login']}>
               <Routes>
                  <Route element={<LogoOnlyLayout />}><Route path='/login' element={<Login />} /></Route>
               </Routes>
            </MemoryRouter>
         </ThemeProvider>
      </HelmetProvider>
   );
   expect(screen.getAllByText('DS | 2')).toHaveLength(1);
   expect(within(screen.getByRole('banner')).getByText('DS | 2')).toBeVisible();
});
