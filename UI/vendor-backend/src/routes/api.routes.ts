import { Router } from 'express';
import { activateVendorSystem, getActivationStatus, syncLicenseStatus } from '../controllers/activation.controller';
import { adminLogin, createUser, listUsers, updateUser, getUserQuotaHistory as getAdminUserQuotaHistory } from '../controllers/admin.controller';
import { changePassword, sendPasswordResetOtp, verifyOtpAndReset } from '../controllers/auth.controller';
import {
  getContactGroups,
  createContactGroup,
  deleteContactGroup,
  getContacts,
  createContact,
  importContacts,
  deleteContacts
} from '../controllers/contact.controller';
import {
  userLogin,
  resetUserPassword,
  startSession,
  getSessionQr,
  switchMode,
  sendMessage,
  sendBulkMessages,
  dispatchCampaign,
  getCampaignHistory,
  getUserUsage,
  getUserQuotaHistory as getUserSelfQuotaHistory,
  saveMetaBusinessConfig,
  getMetaBusinessConfig,
  disconnectMetaBusinessConfig,
  getMode3Templates,
  getMode3Eligibility,
  logoutSession,
  sendPhoto,
  sendVideo,
  sendDocument
} from '../controllers/user.controller';
import { requireAdmin, requireUser, requireAnyAuth } from '../middleware/rbac.middleware';

const router = Router();

// Public Activation & Status Endpoints
router.get('/admin/status', getActivationStatus);
router.post('/admin/status/sync', syncLicenseStatus);
router.post('/admin/activate', activateVendorSystem);

// Password Management & Email OTP Endpoints
router.post('/auth/change-password', requireAnyAuth, changePassword);
router.post('/auth/forgot-password/send-otp', sendPasswordResetOtp);
router.post('/auth/forgot-password/verify-otp', verifyOtpAndReset);

// Reseller Admin Auth & Management Endpoints
router.post('/admin/login', adminLogin);
router.post('/admin/users', requireAdmin, createUser);
router.get('/admin/users', requireAdmin, listUsers);
router.patch('/admin/users/:id', requireAdmin, updateUser);
router.get('/admin/users/:id/quota-history', requireAdmin, getAdminUserQuotaHistory);
router.get('/admin/quota-history', requireAdmin, getAdminUserQuotaHistory);

// End User Auth & Operation Endpoints
router.post('/user/login', userLogin);
router.post('/user/reset-password', requireUser, resetUserPassword);

// Contact Book & Group Management Endpoints
router.get('/user/contacts/groups', requireUser, getContactGroups);
router.post('/user/contacts/groups', requireUser, createContactGroup);
router.delete('/user/contacts/groups/:id', requireUser, deleteContactGroup);
router.get('/user/contacts', requireUser, getContacts);
router.post('/user/contacts', requireUser, createContact);
router.post('/user/contacts/import', requireUser, importContacts);
router.delete('/user/contacts/:id', requireUser, deleteContacts);
router.post('/user/contacts/bulk-delete', requireUser, deleteContacts);

// Session & Mode Management
router.post('/user/session/start', requireUser, startSession);
router.get('/user/session/qr', requireUser, getSessionQr);
router.post('/user/session/switch-mode', requireUser, switchMode);
router.post('/user/session/logout', requireUser, logoutSession);

// Message Dispatching, Multi-Media Campaigns & Usage Logs
router.post('/user/send', requireUser, sendMessage);
router.post('/user/send/bulk', requireUser, sendBulkMessages);
router.post('/user/send/photo', requireUser, sendPhoto);
router.post('/user/send/video', requireUser, sendVideo);
router.post('/user/send/document', requireUser, sendDocument);
router.post('/user/campaigns/dispatch', requireUser, dispatchCampaign);
router.get('/user/campaigns', requireUser, getCampaignHistory);
router.get('/user/usage', requireUser, getUserUsage);
router.get('/user/quota-history', requireUser, getUserSelfQuotaHistory);

// Official Meta WhatsApp Business Cloud API & Evolution Config Routes
router.post('/user/meta-business/config', requireUser, saveMetaBusinessConfig);
router.get('/user/meta-business/config', requireUser, getMetaBusinessConfig);
router.post('/user/meta-business/disconnect', requireUser, disconnectMetaBusinessConfig);
router.get('/user/mode3/templates', requireUser, getMode3Templates);
router.get('/user/mode3/eligibility', requireUser, getMode3Eligibility);

export default router;
