import { handleApiError } from './Services/handleApiError';
import axios from 'axios';
import {deriveViews} from './Services/listViews';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from './App';

// Send the httpOnly session cookie on every API request (and accept Set-Cookie
// on login). This replaces the old Authorization: Bearer header.
axios.defaults.withCredentials = true;

// If the session cookie is missing/expired the API returns 401 — clear local
// session state and bounce to login so the UI doesn't sit in a broken state.
axios.interceptors.response.use(
  response => { response.data=deriveViews(response.data); return response; },
  handleApiError
);

const root = createRoot(document.getElementById('root'));

root.render(
  <HelmetProvider>
    <BrowserRouter future={{v7_startTransition:true}}>
      <App />
    </BrowserRouter>
  </HelmetProvider>
);
