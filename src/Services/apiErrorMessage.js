// Accept either an Axios rejection or a legacy { status, message } response body.
export function apiErrorMessage(error, fallback = 'The request could not be completed.') {
   const message = error?.response ? error.response.data?.message : error?.message;
   return typeof message === 'string' && message.trim() ? message : fallback;
}
