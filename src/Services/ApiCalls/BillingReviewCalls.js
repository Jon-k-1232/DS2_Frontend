import axios from 'axios';
import config from '../../config';

const _headers = memoryToken => {
   return { headers: {} };
};

export const fetchPendingHeldEntries = async (
   accountID,
   userID,
   token,
   {
      holdReason,
      timesheetName,
      dateStart,
      dateEnd,
      entityContains,
      employeeContains,
      trackerContains,
      notesContains,
      aiConfMin,
      customerId,
      employeeUserId,
      workDescId,
      entityEquals,
      sortField,
      sortDirection,
      page = 1,
      limit = 50
   } = {}
) => {
   const params = { page, limit };
   if (holdReason) params.hold_reason = holdReason;
   if (timesheetName) params.timesheet_name = timesheetName;
   if (dateStart) params.date_start = dateStart;
   if (dateEnd) params.date_end = dateEnd;
   if (entityContains) params.entity_contains = entityContains;
   if (entityEquals) params.entity_equals = entityEquals;
   if (employeeContains) params.employee_contains = employeeContains;
   if (trackerContains) params.tracker_contains = trackerContains;
   if (notesContains) params.notes_contains = notesContains;
   if (aiConfMin != null && aiConfMin !== '') params.ai_conf_min = aiConfMin;
   if (customerId) params.customerId = customerId;
   if (employeeUserId) params.employeeUserId = employeeUserId;
   if (workDescId) params.workDescId = workDescId;
   if (sortField) params.sortField = sortField;
   if (sortDirection) params.sortDirection = sortDirection;
   try {
      const response = await axios.get(`${config.API_ENDPOINT}/billing-review/pending/${accountID}/${userID}`, { ..._headers(token), params });
      return _checked(response.data);
   } catch (error) {
      console.error('Error fetching held entries:', error);
      return { entries: [], total: 0, error: error.message };
   }
};

export const applyHeldEntry = async (accountID, userID, entryID, edits, token) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-review/${entryID}/${accountID}/${userID}`, edits, _headers(token));
      return response.data;
   } catch (error) {
      console.error('Error applying held entry:', error);
      const data = error?.response?.data || {};
      throw Object.assign(new Error(data.message || error.message), { code: data.code, field: data.field, status: error?.response?.status, billableBlockedBy: data.billableBlockedBy });
   }
};

export const fetchConsolidatedTransactions = async (
   accountID,
   userID,
   token,
   {
      start,
      end,
      customerId,
      employeeUserId,
      workDescId,
      jobContains,
      trackerContains,
      noteContains,
      entityContains,
      entityEquals,
      aiConfMin,
      billableOnly, // 'true' | 'false' | undefined
      unbilledOnly = false,
      aiOnly = false,
      sortField,
      sortDirection,
      page = 1,
      limit = 200
   } = {}
) => {
   const params = { start, end, page, limit };
   if (customerId) params.customerId = customerId;
   if (employeeUserId) params.employeeUserId = employeeUserId;
   if (workDescId) params.workDescId = workDescId;
   if (jobContains) params.jobContains = jobContains;
   if (trackerContains) params.trackerContains = trackerContains;
   if (noteContains) params.noteContains = noteContains;
   if (entityContains) params.entityContains = entityContains;
   if (entityEquals) params.entityEquals = entityEquals;
   if (aiConfMin != null && aiConfMin !== '') params.aiConfMin = aiConfMin;
   if (sortField) params.sortField = sortField;
   if (sortDirection) params.sortDirection = sortDirection;
   if (billableOnly === 'true' || billableOnly === 'false') params.billableOnly = billableOnly;
   if (unbilledOnly) params.unbilledOnly = 'true';
   if (aiOnly) params.aiOnly = 'true';
   try {
      const response = await axios.get(`${config.API_ENDPOINT}/billing-review/weekly/${accountID}/${userID}`, { ..._headers(token), params });
      return _checked(response.data);
   } catch (error) {
      console.error('Error fetching consolidated transactions:', error);
      return { transactions: [], totalSum: 0, totalCount: 0, error: error.message };
   }
};

// A refusal can arrive as an HTTP error or as an error status in the body.
const _checked = data => {
   if (data?.status >= 400) throw new Error(data.message || 'Request refused.');
   return data;
};

// These two lookups throw on failure, so a failed read is never taken for an empty answer.
export const fetchDistinctEntities = async (accountID, userID, token) => {
   try {
      const response = await axios.get(
         `${config.API_ENDPOINT}/billing-review/distinct-entities/${accountID}/${userID}`,
         _headers(token)
      );
      return _checked(response.data)?.entities || [];
   } catch (error) {
      console.error('Error fetching distinct entities:', error);
      throw new Error(error?.response?.data?.message || error.message);
   }
};

// Resolves to null when the lookup succeeds and there is no unbilled month.
export const fetchEarliestUnbilledMonth = async (accountID, userID, token) => {
   try {
      const response = await axios.get(
         `${config.API_ENDPOINT}/billing-review/earliest-unbilled-month/${accountID}/${userID}`,
         _headers(token)
      );
      return _checked(response.data)?.start || null;
   } catch (error) {
      console.error('Error fetching earliest unbilled month:', error);
      throw new Error(error?.response?.data?.message || error.message);
   }
};

export const fetchPreInvoiceReview = async (accountID, userID, token, { customerId, start, end } = {}) => {
   try {
      const response = await axios.get(`${config.API_ENDPOINT}/billing-review/pre-invoice/${accountID}/${userID}`, {
         ..._headers(token),
         params: { customerId, start, end }
      });
      return response.data;
   } catch (error) {
      console.error('Error fetching pre-invoice review:', error);
      return { transactions: [], anomaly: null, error: error.message };
   }
};

export const fetchReprocessCount = async (accountID, userID, token, { mode = 'unprocessed' } = {}) => {
   try {
      const response = await axios.get(`${config.API_ENDPOINT}/billing-review/reprocess-count/${accountID}/${userID}`, {
         ..._headers(token),
         params: { mode }
      });
      if (response.data?.status >= 400) return { count: 0, eligible: false, error: response.data.message || 'Request refused.' };
      return response.data;
   } catch (error) {
      return { count: 0, eligible: false, error: error.message };
   }
};

export const triggerReprocess = async (accountID, userID, token, { mode = 'unprocessed', batch_size = 500, ids = null } = {}) => {
   try {
      const body = ids && ids.length ? { ids, batch_size } : { mode, batch_size };
      const response = await axios.post(
         `${config.API_ENDPOINT}/billing-review/reprocess/${accountID}/${userID}`,
         body,
         _headers(token)
      );
      return response.data;
   } catch (error) {
      const data = error?.response?.data || {};
      throw Object.assign(new Error(data.message || error.message), { code: data.code, status: error?.response?.status });
   }
};

export const reprocessHeldEntryWithOverrides = async (accountID, userID, entryID, overrides, token) => {
   try {
      const response = await axios.post(
         `${config.API_ENDPOINT}/billing-review/reprocess-with-overrides/${entryID}/${accountID}/${userID}`,
         { overrides },
         _headers(token)
      );
      return response.data;
   } catch (error) {
      const data = error?.response?.data || {};
      throw Object.assign(new Error(data.message || error.message), { code: data.code, status: error?.response?.status });
   }
};

export const updateFinalizedTransaction = async (accountID, userID, transactionID, { updates, confirmCustomerChange = false }, token) => {
   try {
      const response = await axios.put(
         `${config.API_ENDPOINT}/billing-review/transaction/${transactionID}/${accountID}/${userID}`,
         { updates, confirmCustomerChange },
         _headers(token)
      );
      return response.data;
   } catch (error) {
      const data = error?.response?.data || {};
      const err = new Error(data.message || error.message);
      err.code = data.code;
      err.invoiceId = data.invoiceId;
      err.status = error?.response?.status;
      throw err;
   }
};
