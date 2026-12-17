import axios from 'axios';
import config from '../../config';

const headers = () => ({ headers: {} });

// Serialize the exclude-customer ids into a query fragment ('' when none).
const excludeParam = exclude => (Array.isArray(exclude) && exclude.length ? `&exclude=${exclude.join(',')}` : '');

const downloadCsv = async (url, fallbackName) => {
   const res = await axios.get(url, { ...headers(), responseType: 'blob' });
   const disposition = res.headers?.['content-disposition'] || '';
   const match = /filename="?([^";]+)"?/i.exec(disposition);
   const fileName = match ? match[1] : fallbackName;

   const blob = new Blob([res.data], { type: 'text/csv' });
   const objectUrl = window.URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = objectUrl;
   a.download = fileName;
   document.body.appendChild(a);
   a.click();
   a.remove();
   window.URL.revokeObjectURL(objectUrl);
};

export const fetchExclusions = async (accountID, userID, { includeInactive = false } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/exclusions/${accountID}/${userID}${includeInactive ? '?includeInactive=true' : ''}`, headers());
   return res.data;
};

export const fetchClientRates = async (accountID, userID, { yearsBack = 6, exclude = [], entityId = null } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/clientRates/${accountID}/${userID}?yearsBack=${yearsBack}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`, headers());
   return res.data;
};

export const downloadClientRatesCsv = (accountID, userID, { yearsBack = 6, exclude = [], entityId = null } = {}) =>
   downloadCsv(`${config.API_ENDPOINT}/analytics/clientRates/${accountID}/${userID}/export?yearsBack=${yearsBack}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`, 'client_rates.csv');

export const fetchTimeAllocation = async (accountID, userID, { year, exclude = [], entityId = null } = {}) => {
   const params = `?${year ? `year=${year}` : ''}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`;
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/timeAllocation/${accountID}/${userID}${params}`, headers());
   return res.data;
};

export const downloadTimeAllocationCsv = (accountID, userID, { year, exclude = [], entityId = null } = {}) =>
   downloadCsv(`${config.API_ENDPOINT}/analytics/timeAllocation/${accountID}/${userID}/export?${year ? `year=${year}` : ''}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`, 'time_allocation.csv');

export const saveRateAgreement = async (accountID, userID, { customerId, year, agreedRate, notes }) => {
   const res = await axios.post(`${config.API_ENDPOINT}/analytics/rateAgreement/${accountID}/${userID}`, { customerId, year, agreedRate, notes }, headers());
   return res.data;
};

export const fetchWipAging = async (accountID, userID, { exclude = [], entityId = null, asOf, recordedThrough } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/wipAging/${accountID}/${userID}?${excludeParam(exclude).slice(1)}${entityId ? `&entityId=${entityId}` : ''}${asOf ? `&asOf=${encodeURIComponent(asOf)}` : ''}${recordedThrough ? `&recordedThrough=${encodeURIComponent(recordedThrough)}` : ''}`, headers());
   return res.data;
};

export const fetchJobBudgets = async (accountID, userID, { exclude = [], entityId = null, asOf, recordedThrough } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/jobBudgets/${accountID}/${userID}?${excludeParam(exclude).slice(1)}${entityId ? `&entityId=${entityId}` : ''}${asOf ? `&asOf=${encodeURIComponent(asOf)}` : ''}${recordedThrough ? `&recordedThrough=${encodeURIComponent(recordedThrough)}` : ''}`, headers());
   return res.data;
};

export const fetchTaxSeasonCapacity = async (accountID, userID, { year, exclude = [], entityId = null } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/taxSeasonCapacity/${accountID}/${userID}?${year ? `year=${year}` : ''}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`, headers());
   return res.data;
};

export const downloadYearEndPacket = async (accountID, userID, { year, exclude = [], entityId = null } = {}) => {
   const res = await axios.get(`${config.API_ENDPOINT}/analytics/yearEndPacket/${accountID}/${userID}?${year ? `year=${year}` : ''}${excludeParam(exclude)}${entityId ? `&entityId=${entityId}` : ''}`, {
      ...headers(),
      responseType: 'blob'
   });
   const blob = new Blob([res.data], { type: 'application/zip' });
   const objectUrl = window.URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = objectUrl;
   a.download = `year_end_packet_${year || ''}.zip`;
   document.body.appendChild(a);
   a.click();
   a.remove();
   window.URL.revokeObjectURL(objectUrl);
};

export const downloadCustomerStatement = async (accountID, userID, customerID, { start, end, entityId } = {}) => {
   const params = new URLSearchParams();
   if(entityId)params.set('entityId',entityId);
   if (start) params.set('start', start);
   if (end) params.set('end', end);
   const res = await axios.get(`${config.API_ENDPOINT}/customer/statement/${accountID}/${userID}/${customerID}?${params.toString()}`, {
      ...headers(),
      responseType: 'blob'
   });
   const blob = new Blob([res.data], { type: 'application/pdf' });
   const objectUrl = window.URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = objectUrl;
   a.download = `statement_${customerID}.pdf`;
   document.body.appendChild(a);
   a.click();
   a.remove();
   window.URL.revokeObjectURL(objectUrl);
};


const performanceParams = ({exclude = [], ...options}) => {
   const params = new URLSearchParams();
   Object.entries(options).forEach(([key,value]) => { if(value != null && value !== '') params.set(key,String(value)); });
   if(exclude.length) params.set('exclude',exclude.join(','));
   return params.toString();
};
// page/limit page the detail sections; recordedThrough pins a later page to the first page's knowledge cutoff.
export const fetchBillingPerformance = async (accountID,userID,{page,limit,recordedThrough,...options} = {}) => (await axios.get(`${config.API_ENDPOINT}/analytics/billingPerformance/${accountID}/${userID}?${performanceParams({...options,page,limit,recordedThrough})}`,headers())).data;
export const downloadBillingPerformance = (accountID,userID,options = {}) =>
   downloadReport('billingPerformance', 'billing_performance', accountID, userID, options);

export const fetchClientWork = async (accountID, userID, options) =>
   (await axios.get(`${config.API_ENDPOINT}/analytics/clientWork/${accountID}/${userID}?${performanceParams(options)}`, headers())).data;

export const downloadClientWork = (accountID, userID, options, signal) =>
   downloadReport('clientWork', 'client_work', accountID, userID, options, signal);

async function downloadReport(report, filename, accountID, userID, options, signal) {
   let res;
   try {
      res = await axios.get(`${config.API_ENDPOINT}/analytics/${report}/${accountID}/${userID}/export?${performanceParams(options)}`,
         { ...headers(), responseType: 'blob', signal });
   } catch (error) {
      const body = error.response?.data;
      if (typeof body?.text === 'function') {
         try {
            const parsed = JSON.parse(await body.text());
            if (typeof parsed?.message === 'string' && parsed.message) error.message = parsed.message;
         } catch {
            // Keep the original request error for unreadable or non-JSON responses.
         }
      }
      throw error;
   }
   if (signal?.aborted) return;
   const url = window.URL.createObjectURL(new Blob([res.data],{type: options.format === 'pdf' ? 'application/pdf' : 'text/csv'}));
   const a=document.createElement('a');a.href=url;a.download=`${filename}.${options.format || 'csv'}`;document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
}
