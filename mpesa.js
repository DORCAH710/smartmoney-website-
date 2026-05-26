// M-Pesa Daraja API Integration
// Premier League Betting Platform

import axios from 'axios';
import crypto from 'crypto';
import { db } from './supabase.js';

// M-Pesa Configuration
const mpesaConfig = {
  consumerKey: process.env.MPESA_CONSUMER_KEY,
  consumerSecret: process.env.MPESA_CONSUMER_SECRET,
  passkey: process.env.MPESA_PASSKEY,
  shortcode: process.env.MPESA_SHORTCODE,
  initiatorName: process.env.MPESA_INITIATOR_NAME,
  initiatorPassword: process.env.MPESA_INITIATOR_PASSWORD,
  securityCredential: process.env.MPESA_SECURITY_CREDENTIAL,
  callbackUrl: process.env.MPESA_CALLBACK_URL,
  timeoutUrl: process.env.MPESA_TIMEOUT_URL,
  resultUrl: process.env.MPESA_RESULT_URL,
  environment: process.env.NODE_ENV === 'production' ? 'production' : 'sandbox'
};

// Base URLs
const BASE_URLS = {
  sandbox: 'https://sandbox.safaricom.co.ke',
  production: 'https://api.safaricom.co.ke'
};

const baseUrl = BASE_URLS[mpesaConfig.environment];

// Access Token Cache
let accessToken = null;
let tokenExpiry = null;

// Helper Functions
function generateTimestamp() {
  return new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, -4);
}

function generatePassword() {
  const timestamp = generateTimestamp();
  const passwordString = `${mpesaConfig.shortcode}${mpesaConfig.passkey}${timestamp}`;
  return Buffer.from(passwordString).toString('base64');
}

function generateSecurityCredential() {
  const initiatorPassword = mpesaConfig.initiatorPassword;
  return Buffer.from(initiatorPassword).toString('base64');
}

async function getAccessToken() {
  // Check if cached token is still valid
  if (accessToken && tokenExpiry && new Date() < tokenExpiry) {
    return accessToken;
  }

  try {
    const auth = Buffer.from(`${mpesaConfig.consumerKey}:${mpesaConfig.consumerSecret}`).toString('base64');
    
    const response = await axios.get(
      `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      {
        headers: {
          'Authorization': `Basic ${auth}`,
          'Content-Type': 'application/json'
        }
      }
    );

    accessToken = response.data.access_token;
    // Set token expiry to 55 minutes from now (tokens expire after 1 hour)
    tokenExpiry = new Date(Date.now() + 55 * 60 * 1000);

    return accessToken;
  } catch (error) {
    console.error('Error getting M-Pesa access token:', error);
    throw new Error('Failed to authenticate with M-Pesa');
  }
}

// M-Pesa API Functions
export const mpesa = {
  // STK Push (Customer to Business)
  async initiateSTKPush(phoneNumber, amount, accountReference, transactionDesc = 'Bet Deposit') {
    try {
      const token = await getAccessToken();
      const timestamp = generateTimestamp();
      const password = generatePassword();

      const payload = {
        BusinessShortCode: mpesaConfig.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amount,
        PartyA: phoneNumber,
        PartyB: mpesaConfig.shortcode,
        PhoneNumber: phoneNumber,
        CallBackURL: mpesaConfig.callbackUrl,
        AccountReference: accountReference,
        TransactionDesc: transactionDesc
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/stkpush/v1/processrequest`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      // Store transaction in database
      const mpesaTransaction = await db.createMpesaTransaction({
        user_id: accountReference.split('_')[1], // Extract user ID from account reference
        transaction_id: response.data.CheckoutRequestID,
        transaction_type: 'CustomerPayBillOnline',
        amount: amount,
        phone_number: phoneNumber,
        business_shortcode: mpesaConfig.shortcode,
        account_reference: accountReference,
        transaction_desc: transactionDesc,
        status: 'pending',
        response_data: response.data
      });

      return {
        success: true,
        data: response.data,
        transactionId: mpesaTransaction.id
      };

    } catch (error) {
      console.error('STK Push Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to initiate STK Push');
    }
  },

  // Transaction Status Query
  async queryTransactionStatus(checkoutRequestID) {
    try {
      const token = await getAccessToken();
      const timestamp = generateTimestamp();
      const password = generatePassword();

      const payload = {
        BusinessShortCode: mpesaConfig.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestID
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/stkpushquery/v1/query`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return response.data;

    } catch (error) {
      console.error('Transaction Status Query Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to query transaction status');
    }
  },

  // B2C (Business to Customer - Withdrawals)
  async initiateB2C(paymentData) {
    try {
      const token = await getAccessToken();
      const securityCredential = generateSecurityCredential();
      const timestamp = generateTimestamp();

      const payload = {
        InitiatorName: mpesaConfig.initiatorName,
        SecurityCredential: securityCredential,
        CommandID: 'BusinessPayment',
        Amount: paymentData.amount,
        PartyA: mpesaConfig.shortcode,
        PartyB: paymentData.phoneNumber,
        Remarks: paymentData.remarks || 'Withdrawal',
        QueueTimeOutURL: mpesaConfig.timeoutUrl,
        ResultURL: mpesaConfig.resultUrl,
        Occasion: paymentData.occasion || 'Withdrawal'
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/b2c/v1/paymentrequest`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      // Store transaction in database
      const mpesaTransaction = await db.createMpesaTransaction({
        user_id: paymentData.userId,
        transaction_id: response.data.OriginatorConversationID,
        transaction_type: 'CustomerTransferFundsToBusiness',
        amount: paymentData.amount,
        phone_number: paymentData.phoneNumber,
        business_shortcode: mpesaConfig.shortcode,
        account_reference: paymentData.accountReference,
        transaction_desc: paymentData.remarks || 'Withdrawal',
        status: 'pending',
        response_data: response.data
      });

      return {
        success: true,
        data: response.data,
        transactionId: mpesaTransaction.id
      };

    } catch (error) {
      console.error('B2C Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to initiate withdrawal');
    }
  },

  // C2B Register URL
  async registerC2BUrls() {
    try {
      const token = await getAccessToken();

      const payload = {
        ShortCode: mpesaConfig.shortcode,
        ResponseType: 'Completed',
        ConfirmationURL: `${mpesaConfig.callbackUrl}/c2b/confirmation`,
        ValidationURL: `${mpesaConfig.callbackUrl}/c2b/validation`
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/c2b/v1/registerurl`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return response.data;

    } catch (error) {
      console.error('C2B URL Registration Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to register C2B URLs');
    }
  },

  // C2B Simulate Transaction
  async simulateC2BTransaction(amount, phoneNumber, billRefNumber) {
    try {
      const token = await getAccessToken();

      const payload = {
        ShortCode: mpesaConfig.shortcode,
        CommandID: 'CustomerPayBillOnline',
        Amount: amount,
        Msisdn: phoneNumber,
        BillRefNumber: billRefNumber
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/c2b/v1/simulate`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return response.data;

    } catch (error) {
      console.error('C2B Simulation Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to simulate C2B transaction');
    }
  },

  // Account Balance Query
  async queryAccountBalance() {
    try {
      const token = await getAccessToken();
      const securityCredential = generateSecurityCredential();
      const timestamp = generateTimestamp();

      const payload = {
        Initiator: mpesaConfig.initiatorName,
        SecurityCredential: securityCredential,
        CommandID: 'AccountBalance',
        PartyA: mpesaConfig.shortcode,
        IdentifierType: '4',
        Remarks: 'Account Balance Query',
        QueueTimeOutURL: mpesaConfig.timeoutUrl,
        ResultURL: mpesaConfig.resultUrl
      };

      const response = await axios.post(
        `${baseUrl}/mpesa/accountbalance/v1/query`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return response.data;

    } catch (error) {
      console.error('Account Balance Query Error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.errorMessage || 'Failed to query account balance');
    }
  }
};

// Callback Handlers
export const mpesaCallbacks = {
  // STK Push Callback Handler
  async handleSTKCallback(callbackData) {
    try {
      const { Body } = callbackData;
      const { stkCallback } = Body;
      const { MerchantRequestID, CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = stkCallback;

      // Update transaction in database
      const transaction = await db.getMpesaTransactionByTransactionId(CheckoutRequestID);
      
      if (transaction) {
        const status = ResultCode === 0 ? 'completed' : 'failed';
        
        await db.updateMpesaTransaction(CheckoutRequestID, {
          status: status,
          callback_data: callbackData
        });

        // If transaction was successful, process the deposit
        if (ResultCode === 0 && CallbackMetadata) {
          const amount = CallbackMetadata.Item.find(item => item.Name === 'Amount')?.Value;
          const phoneNumber = CallbackMetadata.Item.find(item => item.Name === 'PhoneNumber')?.Value;
          
          await this.processSuccessfulDeposit(transaction.user_id, amount, phoneNumber, CheckoutRequestID);
        }
      }

      return { success: true };

    } catch (error) {
      console.error('STK Callback Error:', error);
      return { success: false, error: error.message };
    }
  },

  // Process successful deposit
  async processSuccessfulDeposit(userId, amount, phoneNumber, transactionId) {
    try {
      // Get user current balance
      const user = await db.getUserById(userId);
      const balanceBefore = user.balance;
      const balanceAfter = balanceBefore + amount;

      // Update user balance
      await db.updateUserBalance(userId, balanceAfter);

      // Create transaction record
      await db.createTransaction({
        user_id: userId,
        transaction_type: 'deposit',
        amount: amount,
        balance_before: balanceBefore,
        balance_after: balanceAfter,
        reference_id: transactionId,
        payment_method: 'mpesa',
        payment_reference: transactionId,
        status: 'completed',
        description: `M-Pesa deposit of ${amount} KSH`
      });

      // Check for deposit bonuses
      await this.checkAndAwardDepositBonus(userId, amount);

      return { success: true };

    } catch (error) {
      console.error('Deposit Processing Error:', error);
      return { success: false, error: error.message };
    }
  },

  // Check and award deposit bonuses
  async checkAndAwardDepositBonus(userId, depositAmount) {
    try {
      const user = await db.getUserById(userId);
      const userTransactions = await db.getUserTransactions(userId, { type: 'deposit' });
      const depositCount = userTransactions.length;

      // Get active bonuses
      const activeBonuses = await db.getActiveBonuses();

      for (const bonus of activeBonuses) {
        if (bonus.bonus_type === 'deposit') {
          let shouldAward = false;
          let bonusAmount = 0;

          if (bonus.bonus_type === 'welcome' && depositCount === 0) {
            // Welcome bonus on first deposit
            shouldAward = depositAmount >= (bonus.min_deposit || 100);
            bonusAmount = bonus.bonus_amount || (depositAmount * (bonus.bonus_percentage || 100) / 100);
            bonusAmount = Math.min(bonusAmount, bonus.max_bonus || 1000);
          } else if (bonus.bonus_type === 'deposit' && depositCount === 1) {
            // Second deposit bonus
            shouldAward = depositAmount >= (bonus.min_deposit || 100);
            bonusAmount = bonus.bonus_amount || (depositAmount * (bonus.bonus_percentage || 50) / 100);
            bonusAmount = Math.min(bonusAmount, bonus.max_bonus || 500);
          }

          if (shouldAward && bonusAmount > 0) {
            await db.awardUserBonus(userId, bonus.id, bonusAmount);
            await db.updateUserBalance(userId, user.balance + bonusAmount);
          }
        }
      }

    } catch (error) {
      console.error('Bonus Award Error:', error);
    }
  },

  // B2C Callback Handler
  async handleB2CCallback(callbackData) {
    try {
      const { Result } = callbackData;
      const { TransactionType, TransID, TransactionStatus, ResultCode, ResultDesc, TransactionAmount, ReceiverParty } = Result;

      // Update transaction in database
      const transaction = await db.getMpesaTransactionByTransactionId(TransID);
      
      if (transaction) {
        const status = ResultCode === 0 ? 'completed' : 'failed';
        
        await db.updateMpesaTransaction(TransID, {
          status: status,
          callback_data: callbackData
        });

        // If transaction was successful, process the withdrawal
        if (ResultCode === 0) {
          await this.processSuccessfulWithdrawal(transaction.user_id, TransactionAmount, ReceiverParty, TransID);
        }
      }

      return { success: true };

    } catch (error) {
      console.error('B2C Callback Error:', error);
      return { success: false, error: error.message };
    }
  },

  // Process successful withdrawal
  async processSuccessfulWithdrawal(userId, amount, phoneNumber, transactionId) {
    try {
      // Get user current balance
      const user = await db.getUserById(userId);
      const balanceBefore = user.balance;
      const balanceAfter = balanceBefore - amount;

      // Update user balance
      await db.updateUserBalance(userId, balanceAfter);

      // Create transaction record
      await db.createTransaction({
        user_id: userId,
        transaction_type: 'withdrawal',
        amount: amount,
        balance_before: balanceBefore,
        balance_after: balanceAfter,
        reference_id: transactionId,
        payment_method: 'mpesa',
        payment_reference: transactionId,
        status: 'completed',
        description: `M-Pesa withdrawal of ${amount} KSH`
      });

      return { success: true };

    } catch (error) {
      console.error('Withdrawal Processing Error:', error);
      return { success: false, error: error.message };
    }
  },

  // C2B Confirmation Handler
  async handleC2BConfirmation(callbackData) {
    try {
      const { TransType, TransID, TransTime, Amount, BusinessShortCode, BillRefNumber, InvoiceNumber, OrgAccountBalance, ThirdPartyTransID, PhoneNumber } = callbackData;

      // Process C2B payment (for direct customer payments)
      // This would be used for direct bill payments to the business

      return { success: true };

    } catch (error) {
      console.error('C2B Confirmation Error:', error);
      return { success: false, error: error.message };
    }
  },

  // C2B Validation Handler
  async handleC2BValidation(callbackData) {
    try {
      const { TransType, TransID, TransTime, Amount, BusinessShortCode, BillRefNumber, InvoiceNumber, OrgAccountBalance, ThirdPartyTransID, PhoneNumber } = callbackData;

      // Validate C2B payment before processing
      // Return validation result (0 for success, 1 for failure)

      return { 
        ResultCode: 0, // Success
        ResultDesc: 'Success'
      };

    } catch (error) {
      console.error('C2B Validation Error:', error);
      return { 
        ResultCode: 1, // Failure
        ResultDesc: 'Validation failed'
      };
    }
  }
};

// Utility Functions
export const mpesaUtils = {
  // Validate phone number format
  validatePhoneNumber(phoneNumber) {
    // Remove spaces and special characters
    const cleanPhone = phoneNumber.replace(/\s+/g, '').replace(/[^\d]/g, '');
    
    // Check if it's a valid Kenyan number
    if (cleanPhone.startsWith('254') && cleanPhone.length === 12) {
      return cleanPhone;
    }
    
    if (cleanPhone.startsWith('07') && cleanPhone.length === 10) {
      return '254' + cleanPhone.substring(1);
    }
    
    if (cleanPhone.startsWith('01') && cleanPhone.length === 10) {
      return '254' + cleanPhone.substring(1);
    }
    
    throw new Error('Invalid Kenyan phone number format');
  },

  // Format amount (ensure it's a valid number)
  formatAmount(amount) {
    const numAmount = parseFloat(amount);
    
    if (isNaN(numAmount) || numAmount <= 0) {
      throw new Error('Invalid amount');
    }
    
    // Round to 2 decimal places
    return Math.round(numAmount * 100) / 100;
  },

  // Generate account reference
  generateAccountReference(userId, type = 'deposit') {
    const timestamp = Date.now();
    return `${type}_${userId}_${timestamp}`;
  },

  // Check if M-Pesa is configured
  isConfigured() {
    return !!(mpesaConfig.consumerKey && 
             mpesaConfig.consumerSecret && 
             mpesaConfig.passkey && 
             mpesaConfig.shortcode);
  },

  // Get M-Pesa configuration status
  getConfigStatus() {
    return {
      hasConsumerKey: !!mpesaConfig.consumerKey,
      hasConsumerSecret: !!mpesaConfig.consumerSecret,
      hasPasskey: !!mpesaConfig.passkey,
      hasShortcode: !!mpesaConfig.shortcode,
      environment: mpesaConfig.environment,
      isConfigured: this.isConfigured()
    };
  }
};

export default { mpesa, mpesaCallbacks, mpesaUtils };
