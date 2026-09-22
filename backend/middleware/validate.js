const { validationResult } = require('express-validator');
const { createLogger } = require('../utils/logger');

const log = createLogger('validate');

function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    // Collapse express-validator's flat array into one message per field
    // (first error only, since .bail() in employeeRoutes.js stops each
    // chain at its first failure).
    const fieldErrors = {};
    for (const err of errors.array()) {
      const field = err.path || err.param;
      if (!fieldErrors[field]) {
        fieldErrors[field] = err.msg;
      }
    }

    // Record what was rejected and why — field names + messages help trace a
    // bug straight back to the form, without any submitted values.
    log.warn('validation_failed', {
      id: req.requestId || null,
      method: req.method,
      path: req.originalUrl || req.url,
      fields: fieldErrors,
    });

    return res.status(400).json({
      error: `Please fix the following: ${Object.values(fieldErrors).join(', ')}`,
      fields: fieldErrors, // { lastName: "Last name is required", ... }
    });
  }

  next();
}

module.exports = handleValidationErrors;