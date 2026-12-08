/**
 * Preferences Routes
 * Routes for user preferences and onboarding management
 */

const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const preferencesController = require('../controllers/preferencesController');

// Get user preferences
router.get('/', requireAuth, preferencesController.getPreferences);

// Save preferences after onboarding
router.post('/', requireAuth, preferencesController.savePreferences);

// Update preferences (partial update)
router.put('/', requireAuth, preferencesController.updatePreferences);

// Skip onboarding with defaults
router.post('/skip', requireAuth, preferencesController.skipOnboarding);

// Connected external tech & coding profiles
router.get('/tech-profiles', requireAuth, preferencesController.getTechProfiles);
router.put('/tech-profiles', requireAuth, preferencesController.updateTechProfiles);

// Domain discovery evaluation & lock-in
router.post('/domain-discovery', requireAuth, preferencesController.handleDomainDiscovery);

module.exports = router;
