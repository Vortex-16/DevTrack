const express = require('express');
const router = express.Router();
const publicController = require('../controllers/publicController');
const { optionalAuth } = require('../middleware/auth');

// Public Profile Route
router.get('/profile/:username', publicController.getProfileByUsername);

// Public Platform Live Statistics
router.get('/stats', publicController.getPlatformStats);

// Public Repo Health & CVE Grader (2 free scans per IP & GitHub owner before sign-in)
router.get('/repo-check/status', optionalAuth, publicController.getPublicRepoQuotaStatus);
router.post('/repo-check', optionalAuth, publicController.checkPublicRepo);
router.get('/repo-badge/:owner/:repo.svg', publicController.getPublicRepoBadge);

module.exports = router;
