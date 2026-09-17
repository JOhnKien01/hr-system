const express = require('express');
const router = express.Router();
const lookupController = require('../controllers/lookupController');
const { validateLookupCreate, validateLookupUpdate } = require('../middleware/validators');

router.post('/lookups/:key', validateLookupCreate, lookupController.createLookup);
router.put('/lookups/:key/:id', validateLookupUpdate, lookupController.updateLookup);
router.delete('/lookups/:key/:id', lookupController.deleteLookup);

module.exports = router;