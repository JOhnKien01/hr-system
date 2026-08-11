const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const handleValidationErrors = require('../middleware/validate');
const employeeController = require('../controllers/employeeController');

const validateEmployee = [
  // ---- personal_information ----
  body('lastName').trim().notEmpty().withMessage('Last name is required'),
  body('firstName').trim().notEmpty().withMessage('First name is required'),
  body('middleName').trim().notEmpty().withMessage('Middle name is required'),
  body('sex')
    .notEmpty().withMessage('Sex is required').bail()
    .isIn(['Male', 'Female']).withMessage('Sex must be Male or Female'),
  body('dateOfBirth')
    .notEmpty().withMessage('Date of birth is required').bail()
    .isDate().withMessage('Date of birth must be a valid date'),
  body('tin')
    .notEmpty().withMessage('TIN is required').bail()
    .isLength({ min: 12, max: 20 }).withMessage('TIN must be between 12 and 20 characters'),
  body('eligibility').trim().notEmpty().withMessage('Eligibility is required'),
  body('civilStatus')
  .notEmpty().withMessage('Civil status is required').bail()
  .isIn(['Single', 'Married', 'Widowed', 'Separated', 'Divorced'])
  .withMessage('Invalid civil status'),
  body('citizenship')
  .notEmpty().withMessage('Citizenship is required').bail()
  .isIn(['Filipino', 'Dual Citizen', 'Foreign National'])
  .withMessage('Invalid citizenship'),

  // ---- appointment_information ----
  body('dateOriginalAppointment')
    .notEmpty().withMessage('Date of original appointment is required').bail()
    .isDate().withMessage('Date of original appointment must be a valid date'),
  body('dateOfLastPromotion')
    .notEmpty().withMessage('Date of last promotion is required').bail()
    .isDate().withMessage('Date of last promotion must be a valid date'),
  body('status')
    .trim().notEmpty().withMessage('Employment status is required').bail()
    .isIn(['P', 'PA', 'T']).withMessage('Invalid employment status'),

  // ---- plantilla_information ----
  // Position/salary grade/area type/level all come along for the ride from
  // the selected plantilla item — only plantillaId and step are actually
  // required from the client.
  body('plantillaId')
    .notEmpty().withMessage('Please select a plantilla item').bail()
    .isInt({ min: 1 }).withMessage('Plantilla item must be a valid selection'),
  body('step')
    .notEmpty().withMessage('Step is required').bail()
    .isInt({ min: 1 }).withMessage('Step must be a positive number'),

  // ---- assignment_information ----
  body('ppaAttribution').trim().notEmpty().withMessage('PPA attribution is required'),
  // Optional overrides — if left blank, the backend defaults these to the
  // selected item's own home location.
  body('operatingUnit')
    .optional({ checkFalsy: true })
    .isInt().withMessage('Operating unit must be a valid selection'),
  body('placeOfAssignment')
    .optional({ checkFalsy: true })
    .isInt().withMessage('Place of assignment must be a valid selection'),

    // ---- contact_information ----
body('emailAddress')
  .trim().notEmpty().withMessage('Email address is required').bail()
  .isEmail().withMessage('Email address must be valid')
  .normalizeEmail(),
body('mobileNumber')
  .trim().notEmpty().withMessage('Mobile number is required').bail()
  .matches(/^(09|\+639)\d{9}$/).withMessage('Mobile number must be a valid PH number (e.g. 09171234567)'),
body('residentialAddress')
  .trim().notEmpty().withMessage('Residential address is required'),
];

router.post('/employees', validateEmployee, handleValidationErrors, employeeController.createEmployee);
router.delete('/employees/:id', employeeController.deleteEmployee);
router.get('/employees/', employeeController.getAllEmployees);
router.get('/employees/dropdowns', employeeController.getDropdownOptions);
router.get('/employees/:id', employeeController.getEmployeeById);
router.get('/dashboard', employeeController.getDashboardStats);
router.put('/employees/:id', employeeController.updateEmployee);

module.exports = router;