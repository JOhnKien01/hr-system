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
  body('itemSequence')
    .notEmpty().withMessage('Item sequence is required').bail()
    .isInt({ min: 1 }).withMessage('Item sequence must be a positive number'),
  body('itemYear')
    .notEmpty().withMessage('Item year is required').bail()
    .isInt({ min: 1900, max: 2100 }).withMessage('Item year must be a valid year'),
  body('step')
    .notEmpty().withMessage('Step is required').bail()
    .isInt({ min: 1 }).withMessage('Step must be a positive number'),
  body('positionId')
    .notEmpty().withMessage('Position is required').bail()
    .isInt({ min: 1 }).withMessage('Position must be a valid selection'),
  body('salaryGrade')
    .notEmpty().withMessage('Salary grade is required').bail()
    .isInt({ min: 1, max: 33 }).withMessage('Salary grade must be a number between 1 and 33'),
  body('areaCode')
    .notEmpty().withMessage('Area code is required').bail()
    .isInt().withMessage('Area code must be a valid selection'),
  body('areaType')
    .trim().notEmpty().withMessage('Area type is required').bail()
    .isIn(['D', 'F', 'M', 'P', 'R']).withMessage('Invalid area type'),
  body('positionLevel')
    .trim().notEmpty().withMessage('Position level is required').bail()
    .isIn(['A', 'K', 'S', 'T']).withMessage('Invalid position level'),

  // ---- assignment_information ----
  body('ppaAttribution').trim().notEmpty().withMessage('PPA attribution is required'),
  body('operatingUnit')
    .notEmpty().withMessage('Operating unit is required').bail()
    .isInt().withMessage('Operating unit must be a valid selection'),
  body('placeOfAssignment')
    .notEmpty().withMessage('Place of assignment is required').bail()
    .isInt().withMessage('Place of assignment must be a valid selection'),
];

router.post('/employees', validateEmployee, handleValidationErrors, employeeController.createEmployee);
router.delete('/employees/:id', employeeController.deleteEmployee);
router.get('/employees/', employeeController.getAllEmployees);
router.get('/employees/dropdowns', employeeController.getDropdownOptions);
router.get('/employees/:id', employeeController.getEmployeeById);
router.get('/dashboard', employeeController.getDashboardStats);

module.exports = router;