const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator')
const employeeController = require('../controllers/employeeController');
const appointmentController = require('../controllers/appointmentController');
const plantillaController = require('../controllers/plantillaController');

// Validation rules for creating an employee
const validateEmployee = [
  body('lastName').notEmpty().withMessage('Last name is required'),
  body('firstName').notEmpty().withMessage('First name is required'),
  body('sex').isIn(['Male', 'Female']).withMessage('Sex must be Male or Female'),
  body('dateOfBirth').isDate().withMessage('Date of birth must be a valid date'),
  body('positionCode').notEmpty().withMessage('Position code is required'),
  body('itemSequence').isInt().withMessage('Item sequence must be a number'),
  body('itemYear').isInt().withMessage('Item year must be a number'),
  body('dateOriginalAppointment').isDate().withMessage('Date of original appointment must be a valid date'),
  body('status').isIn(['Permanent','Temporary','Casual','Contractual','Coterminous']).withMessage('Invalid status'),
];
// Middleware that checks the validation results
function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
}


router.post('/employees', validateEmployee, handleValidation, employeeController.createEmployee);
router.get('/employees/:id', employeeController.getEmployee);

router.get('/employees/:id/appointments', appointmentController.getAppointmentHistory);
router.post('/employees/:id/appointments', appointmentController.addAppointment);

router.get('/plantilla-items', plantillaController.getAllPlantillaItems);
router.post('/plantilla-items', plantillaController.createPlantillaItem);

module.exports = router;