import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Page404 from './Page404';
import { context } from '../../App';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('framer-motion', () => {
   const React = require('react');
   const div = React.forwardRef(({ variants, initial, animate, ...props }, ref) => <div ref={ref} {...props} />);
   return { motion: { div } };
});

const mount = loggedInUser =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser }}>
            <Page404 />
         </context.Provider>
      </MemoryRouter>
   );

test('the heading is the page h1, in the normal text colour', () => {
   mount({ accessLevel: 'Admin' });
   const heading = screen.getByRole('heading', { level: 1, name: 'Sorry, page not found!' });
   expect(heading.className).toContain('MuiTypography-h3');
   // text.primary of the default theme, not a light grey.
   expect(getComputedStyle(heading).color).toBe('rgba(0, 0, 0, 0.87)');
});

test('the decorative illustration has an empty alt', () => {
   mount({ accessLevel: 'Admin' });
   expect(screen.getByAltText('')).toHaveAttribute('src', '/static/illustrations/illustration_404.svg');
});

test.each([
   ['Admin', '/clients'],
   ['Manager', '/clients'],
   ['Super Admin', '/clients'],
   ['User', '/time-tracking/upload']
])('Go to home page takes a signed-in %s to their landing page', (accessLevel, landing) => {
   mount({ accessLevel });
   expect(screen.getByRole('link', { name: 'Go to home page' })).toHaveAttribute('href', landing);
});

test('with nobody signed in, Go to home page still goes to the root', () => {
   mount(undefined);
   expect(screen.getByRole('link', { name: 'Go to home page' })).toHaveAttribute('href', '/');
});
