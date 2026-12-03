import TokenService from './TokenService';

export function handleApiError(error, location = window.location) {
   const status = error?.response?.status;
   const message = error?.response?.data?.message;
   if ([400, 409, 422].includes(status) && typeof message === 'string' && message.trim()) error.message = message;
   if (status === 401 && !location.pathname.startsWith('/login')) {
      TokenService.handleLogout();
      location.assign('/login');
   }
   return Promise.reject(error);
}
