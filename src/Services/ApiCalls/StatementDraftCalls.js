import axios from 'axios';
import config from '../../config';

// Statement drafts (lock for approval): docs/backend-ref/statementDrafts-router.js.
// Errors carry the server's plain message plus customerIds / changed so the
// page can show exactly what was refused.
const base = `${config.API_ENDPOINT}/invoices/drafts`;

const fail = error => {
   const data = error?.response?.data || {};
   return Object.assign(new Error(data.message || error?.message || 'Statement draft operation failed.'), {
      status: error?.response?.status,
      customerIds: data.customerIds || [],
      changed: data.changed || []
   });
};

// GET /invoices/drafts/:accountID/:userID?entityId= -> { drafts }: every open
// (prepared or approved) draft of one business, oldest first, independent of
// invoice eligibility. This list is the source of truth for open drafts, so any
// failure (including a 404) is an error.
export const listStatementDrafts = async (accountID, userID, entityId) => {
   try {
      const { data } = await axios.get(`${base}/${accountID}/${userID}`, { params: { entityId } });
      if (!Array.isArray(data?.drafts)) throw new Error('The server returned an incomplete drafts list.');
      return data.drafts;
   } catch (error) {
      throw fail(error);
   }
};

// No status: the caller treats it as unconfirmed, whatever the HTTP code was.
const unconfirmed = message => Object.assign(new Error(message), { status: undefined, customerIds: [], changed: [] });

// Prepared only when every requested client has exactly one new draft summary.
const coversEveryClient = (drafts, customerIds) => {
   if (!Array.isArray(drafts) || drafts.length !== customerIds.length) return false;
   const waiting = new Set(customerIds.map(String));
   const seen = new Set();
   // delete() is false for a duplicate or a client that was not requested; every
   // client also needs its own draft id.
   return drafts.every(d => d?.draftId != null && d.status === 'prepared' && !seen.has(String(d.draftId))
      && seen.add(String(d.draftId)) && waiting.delete(String(d.customerId)));
};

export const createStatementDrafts = async (accountID, userID, { entityId, workThroughDate, customerIds }) => {
   let data;
   try {
      ({ data } = await axios.post(`${base}/${accountID}/${userID}`, { entityId, workThroughDate, customerIds }));
   } catch (error) {
      throw fail(error);
   }
   if (!coversEveryClient(data?.drafts, customerIds)) throw unconfirmed('The server did not return a draft for every selected client.');
   return data.drafts;
};

// Approve and discard answer HTTP 200 with the draft summary; its `status` is
// the draft state ('approved', 'discarded'), not an HTTP code.
export const approveStatementDraft = async (accountID, userID, draftId) => {
   try {
      const { data } = await axios.post(`${base}/${draftId}/approve/${accountID}/${userID}`);
      return data;
   } catch (error) {
      throw fail(error);
   }
};

export const discardStatementDraft = async (accountID, userID, draftId, reason) => {
   try {
      const { data } = await axios.post(`${base}/${draftId}/discard/${accountID}/${userID}`, { reason });
      return data;
   } catch (error) {
      throw fail(error);
   }
};

// Definitive only when every requested draft has exactly one final result
// ('sent' or 'refused') and nothing else is listed.
const isDefinitive = (results, draftIds) => {
   if (!Array.isArray(results) || results.length !== draftIds.length) return false;
   const waiting = new Set(draftIds.map(String));
   // delete() is false for a duplicate or a draft that was not requested.
   return results.every(r => ['sent', 'refused'].includes(r?.status) && waiting.delete(String(r.draftId)));
};
const unfinishedSend = data => unconfirmed(Array.isArray(data?.drafts) && data.drafts.length
   ? 'The server did not return a final result for every draft.'
   : 'The server answered without per-draft results.');

// The server answers 409 when no draft in the selection was sent, but still
// returns the per-draft results — those are results, not a failure. An answer
// that does not cover every draft (even a 200) does not say what happened.
export const sendStatementDrafts = async (accountID, userID, draftIds, idempotencyKey) => {
   let data;
   try {
      ({ data } = await axios.post(`${base}/send/${accountID}/${userID}`, { draftIds }, { headers: { 'Idempotency-Key': idempotencyKey } }));
   } catch (error) {
      const body = error?.response?.data;
      if (isDefinitive(body?.drafts, draftIds)) return body.drafts;
      if (Array.isArray(body?.drafts)) throw unfinishedSend(body);
      throw fail(error);
   }
   if (!isDefinitive(data?.drafts, draftIds)) throw unfinishedSend(data);
   return data.drafts;
};

// The PDF route needs the session cookie, so fetch it as a blob and open it.
export const openStatementDraftPdf = async (accountID, userID, draftId) => {
   try {
      const res = await axios.get(`${base}/${draftId}/pdf/${accountID}/${userID}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const opened = window.open(url, '_blank');
      if (!opened) window.location.href = url;
      setTimeout(() => window.URL.revokeObjectURL(url), 60000);
   } catch (error) {
      const body = error?.response?.data;
      if (body && typeof body.text === 'function') {
         try {
            const parsed = JSON.parse(await body.text());
            throw Object.assign(new Error(parsed.message || 'Unable to open the draft PDF.'), { status: error.response.status });
         } catch (parseError) {
            if (parseError.status) throw parseError;
         }
      }
      throw fail(error);
   }
};
