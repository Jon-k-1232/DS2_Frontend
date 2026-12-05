import axios from 'axios';
import config from '../../config';
// `unconfirmed` marks a write that got no answer or a server error: it may have been committed.
async function call(method, path, body, key) {
   try {
      const url = `${config.API_ENDPOINT}${path}`;
      const result = key ? await axios[method](url, body, { headers: { 'Idempotency-Key': key } }) : await axios[method](url, body);
      return result.data;
   }
   catch (error) {
      const status = error.response?.status || 500;
      // A write that may have been committed must not tell the caller to simply retry.
      const maybeCommitted = method !== 'get' && status >= 500;
      return { status, message:error.response?.data?.message || (maybeCommitted ? 'The server did not confirm the request.' : 'Unable to complete the request. Please retry.'), ...(status >= 500 ? { unconfirmed:true } : {}) };
   }
}
export const retainerEventsCall = ({accountID,userID,retainerID,body,key}) => call(body ? 'post':'get', `/retainers/${retainerID}/events/${accountID}/${userID}`,body,body ? key : undefined);
export const duplicatesCall = ({accountID,userID,operation='list',duplicateID,body,customerId,status='open'}) => {
   const suffix=`${accountID}/${userID}`;
   const path=operation==='resolve' ? `/duplicates/${duplicateID}/resolve/${suffix}` : operation==='scan' ? `/duplicates/scan/${suffix}` : `/duplicates/${suffix}`;
   const query=operation==='list' ? `?status=${encodeURIComponent(status)}${customerId ? `&customerId=${encodeURIComponent(customerId)}`:''}` : '';
   return call(operation==='list'?'get':'post',path+query,body);
};
