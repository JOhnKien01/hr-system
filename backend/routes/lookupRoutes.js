const express = require('express');
const router = express.Router();
const lookupController = require('../controllers/lookupController');
const { validateLookupCreate, validateLookupUpdate } = require('../middleware/validators');
const { requireSession } = require('../middleware/auth');

// Lookups drive the employee forms (plantilla, positions, employment status),
// so they need a signed-in session like the rest of the data routes.
router.use(requireSession);

router.post('/lookups/:key', validateLookupCreate, lookupController.createLookup);
router.put('/lookups/:key/:id', validateLookupUpdate, lookupController.updateLookup);
router.delete('/lookups/:key/:id', lookupController.deleteLookup);
router.post('/lookups/:key/bulk', lookupController.bulkCreateLookup);

module.exports = router;