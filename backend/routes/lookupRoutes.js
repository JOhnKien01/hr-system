const express = require('express');
const router = express.Router();
const lookupController = require('../controllers/lookupController');

router.post('/lookups/:key', lookupController.createLookup);
router.put('/lookups/:key/:id', lookupController.updateLookup);
router.delete('/lookups/:key/:id', lookupController.deleteLookup);

module.exports = router;