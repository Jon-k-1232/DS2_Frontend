import axios from 'axios';
import config from '../../config';

// Billing rules (Phase 1). Every call throws an Error carrying the HTTP status
// (undefined for a network failure) so callers can tell a definite refusal
// (4xx) from an ambiguous outcome (network error or 5xx).
const failure = error => {
   const data = error?.response?.data || {};
   return Object.assign(new Error(data.message || error?.message || 'Unable to complete the request. Please retry.'), {
      status: error?.response?.status,
      code: data.code
   });
};
const checked = data => {
   if (data && typeof data.status === 'number' && data.status >= 400) throw Object.assign(new Error(data.message || 'Request refused.'), { status: data.status, fromBody: true });
   return data;
};
const rethrow = error => {
   throw error?.fromBody ? error : failure(error);
};

/** GET /billing-rules/:accountID/:userID?entityId= — without entityId the server answers for the default business. */
export const fetchBillingRules = async (accountID, userID, entityId) => {
   try {
      const params = entityId != null ? { entityId } : {};
      const response = await axios.get(`${config.API_ENDPOINT}/billing-rules/${accountID}/${userID}`, { params });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

/** PUT /billing-rules — isBillable null clears the rule. */
export const putBillingRule = async (accountID, userID, { entityId, subjectKind, subjectId, isBillable, reason }) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-rules/${accountID}/${userID}`, { entityId, subjectKind, subjectId, isBillable, reason });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

export const putEntityBillUnlisted = async (accountID, userID, { entityId, billUnlistedWork, reason }) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-rules/entity/${accountID}/${userID}`, { entityId, billUnlistedWork, reason });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

/** Default job type for a business (null clears). Used for tracker work when the business has no job for the client. */
export const putEntityDefaultJobType = async (accountID, userID, { entityId, defaultJobTypeId, reason }) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-rules/entity/${accountID}/${userID}`, { entityId, defaultJobTypeId, reason });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

/** Billing increment for a business, in minutes (1, 5, 6, 10 or 15). */
export const putEntityBillingIncrement = async (accountID, userID, { entityId, billingIncrementMinutes, reason }) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-rules/entity/${accountID}/${userID}`, { entityId, billingIncrementMinutes, reason });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

export const putCategoryBusiness = async (accountID, userID, { categoryId, billingEntityId, reason }) => {
   try {
      const response = await axios.put(`${config.API_ENDPOINT}/billing-rules/category/${accountID}/${userID}`, { categoryId, billingEntityId, reason });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

/**
 * POST /billing-review/create-job-and-post — the caller owns the Idempotency-Key
 * so an ambiguous failure can be retried with the same key.
 */
export const createJobAndPost = async (accountID, userID, timesheetEntryID, jobTypeId, idempotencyKey) => {
   try {
      const response = await axios.post(
         `${config.API_ENDPOINT}/billing-review/create-job-and-post/${timesheetEntryID}/${accountID}/${userID}`,
         { jobTypeId },
         { headers: { 'Idempotency-Key': idempotencyKey } }
      );
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

export const fetchHeldGroups = async (accountID, userID, entityId) => {
   try {
      const params = entityId == null ? {} : { entityId };
      const response = await axios.get(`${config.API_ENDPOINT}/billing-review/held-groups/${accountID}/${userID}`, { params });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

export const bulkReview = async (accountID, userID, entityId, body, key) => {
   try {
      const response = await axios.post(`${config.API_ENDPOINT}/billing-review/bulk/${accountID}/${userID}`, body, {
         params: entityId == null ? {} : { entityId },
         headers: { 'Idempotency-Key': key }
      });
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};

export const recheckUnbilled = async (accountID, userID, body) => {
   try {
      const response = await axios.post(`${config.API_ENDPOINT}/billing-rules/recheck/${accountID}/${userID}`, body);
      return checked(response.data);
   } catch (error) {
      return rethrow(error);
   }
};
