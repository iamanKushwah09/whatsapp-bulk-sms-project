import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import {
  getActivationStatus,
  activateSystem,
  forceSyncLicense
} from '../controllers/activation.controller';
import {
  login,
  getProfile,
  sendPasswordResetOtp,
  verifyOtpAndReset,
  changePassword
} from '../controllers/auth.controller';
import {
  getConfig,
  saveConfig,
  disconnectConfig,
  getEmbeddedConfig,
  embeddedExchange,
  getTemplates,
  createTemplate,
  deleteTemplate,
  getEligibility,
  getAccountHealthStatus
} from '../controllers/meta.controller';
import {
  getGroups,
  createGroup,
  deleteGroup,
  getContacts,
  createContact,
  importContacts,
  deleteContact
} from '../controllers/contact.controller';
import {
  dispatchCampaign,
  getCampaigns,
  getCampaignLogs,
  deleteCampaign
} from '../controllers/campaign.controller';
import {
  verifyWebhook,
  handleWebhook
} from '../controllers/webhook.controller';
import {
  getSystemConfig,
  updateSystemConfig,
  testDatabaseConnection,
  testSuperAdminConnection
} from '../controllers/config.controller';

const router = Router();

// Public Activation & Heartbeat Endpoints
router.get('/activation/status', getActivationStatus);
router.post('/activation/activate', activateSystem);
router.post('/activation/sync', forceSyncLicense);

// Public Auth Endpoints
router.post('/auth/login', login);
router.post('/auth/forgot-password/send-otp', sendPasswordResetOtp);
router.post('/auth/forgot-password/verify-otp', verifyOtpAndReset);

// Protected User Auth & Profile
router.post('/auth/change-password', requireAuth, changePassword);
router.get('/auth/profile', requireAuth, getProfile);

// Protected Meta Cloud API Configuration
router.get('/meta/config', requireAuth, getConfig);
router.post('/meta/config', requireAuth, saveConfig);
router.post('/meta/disconnect', requireAuth, disconnectConfig);
router.get('/meta/embedded-config', requireAuth, getEmbeddedConfig);
router.post('/meta/embedded-exchange', requireAuth, embeddedExchange);
router.get('/meta/templates', requireAuth, getTemplates);
router.post('/meta/templates', requireAuth, createTemplate);
router.delete('/meta/templates/:name', requireAuth, deleteTemplate);
router.get('/meta/eligibility', requireAuth, getEligibility);
router.get('/meta/account-health', requireAuth, getAccountHealthStatus);

// Protected Contact Book & Groups
router.get('/contacts/groups', requireAuth, getGroups);
router.post('/contacts/groups', requireAuth, createGroup);
router.delete('/contacts/groups/:id', requireAuth, deleteGroup);

router.get('/contacts', requireAuth, getContacts);
router.post('/contacts', requireAuth, createContact);
router.post('/contacts/import', requireAuth, importContacts);
router.delete('/contacts/:id', requireAuth, deleteContact);

// Protected Campaign Dispatch & Reports
router.post('/campaigns/dispatch', requireAuth, dispatchCampaign);
router.get('/campaigns', requireAuth, getCampaigns);
router.get('/campaigns/logs', requireAuth, getCampaignLogs);
router.get('/campaigns/:id/logs', requireAuth, getCampaignLogs);
router.delete('/campaigns/:id', requireAuth, deleteCampaign);

// Meta Cloud Webhook
router.get('/webhook', verifyWebhook);
router.post('/webhook', handleWebhook);

// System Runtime Configuration & Diagnostics
router.get('/system/config', getSystemConfig);
router.put('/system/config', updateSystemConfig);
router.post('/system/test-db', testDatabaseConnection);
router.post('/system/test-super-admin', testSuperAdminConnection);

export default router;

