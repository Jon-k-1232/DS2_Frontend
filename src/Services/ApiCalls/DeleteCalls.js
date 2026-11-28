import axios from 'axios';
import config from '../../config';

const headers = memoryToken => {
   return {
      'content-type': 'application/json',
   };
};

export const deleteChargeOrTimeTransaction = async (transaction, accountID, userID, token) => {
   const url = `${config.API_ENDPOINT}/transactions/deleteTransaction/${accountID}/${userID}`;
   try {
      const response = await axios({
         url: url,
         method: 'DELETE',
         data: { transaction: transaction },
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting transaction:', error);
      throw error;
   }
};

export const deletePayment = async (payment, accountID, userID, token) => {
   const url = `${config.API_ENDPOINT}/payments/deletePayment/${accountID}/${userID}`;
   try {
      const response = await axios({
         url: url,
         method: 'DELETE',
         data: { payment: payment },
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting payment:', error);
      throw error;
   }
};

export const deleteWriteOff = async (writeOff, accountID, userID, token) => {
   const url = `${config.API_ENDPOINT}/writeOffs/deleteWriteOffs/${accountID}/${userID}`;
   try {
      const response = await axios({
         url: url,
         method: 'DELETE',
         data: { writeOff: writeOff },
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting write off:', error);
      throw error;
   }
};

// A refused or failed delete returns the server's answer ({ status, message }) so the page can show it.
// These helpers used to log the error and return undefined, and callers that read `.status` crashed
// silently, so a refused delete (e.g. a client on a sent invoice) showed nothing.
export const refusal = (error, what) => ({
   status: error?.response?.status || 500,
   message: error?.response?.data?.message || `The ${what} could not be deleted.`
});

export const deleteJob = async (jobID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/jobs/deleteJob/${jobID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting job:', error);
      return refusal(error, 'job');
   }
};

export const deleteJobType = async (jobTypeID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/jobTypes/deleteJobType/${jobTypeID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting job type:', error);
      return refusal(error, 'job type');
   }
};

export const deleteRetainer = async (retainerID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/retainers/deleteRetainer/${retainerID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      throw error;
   }
};

export const deleteJobCategory = async (jobCategoryID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/jobCategories/deleteJobCategory/${jobCategoryID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting job category:', error);
      return refusal(error, 'job category');
   }
};

export const deleteUser = async (userID, accountID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/user/deleteUser/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      throw error;
   }
};

export const deleteWorkDescription = async (workDescriptionID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/workDescriptions/deleteWorkDescription/${workDescriptionID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting work description:', error);
      return refusal(error, 'work description');
   }
};

export const deleteCustomer = async (customerID, accountID, userID, token) => {
   try {
      const response = await axios.delete(`${config.API_ENDPOINT}/customer/deleteCustomer/${customerID}/${accountID}/${userID}`, {
         headers: { ...headers(token) }
      });
      return response.data;
   } catch (error) {
      console.error('Error while deleting client:', error);
      return refusal(error, 'client');
   }
};
