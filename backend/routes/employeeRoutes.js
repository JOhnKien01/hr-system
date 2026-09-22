const express = require('express');
const router = express.Router();
const employeeController = require('../controllers/employeeController');
const handleValidationErrors = require('../middleware/validate');
const {
  createEmployeeRules,
  bulkCreateEmployeesRules,
  updateEmployeeRules,
  appendServiceRecordRules,
  addPreviousServiceRecordsRules,
  updateServiceRecordRules,
  employeeIdParams,
  serviceRecordParams,
} = require('../middleware/validators');

router.get('/employees/dropdowns', employeeController.getDropdownOptions);
router.get('/employees/dashboard-stats', employeeController.getDashboardStats);
router.get('/employees/official', employeeController.getAllOfficialEmployees);
router.get('/employees/contract', employeeController.getAllContractEmployees);
router.get('/employees', employeeController.getAllEmployees);
router.post('/employees', createEmployeeRules, handleValidationErrors, employeeController.createEmployee);
router.post('/employees/bulk', bulkCreateEmployeesRules, handleValidationErrors, employeeController.bulkCreateEmployees);
router.put('/employees/:id', updateEmployeeRules, handleValidationErrors, employeeController.updateEmployee);
router.delete('/employees/:id', employeeIdParams, handleValidationErrors, employeeController.deleteEmployee);
router.get('/employees/:id/service-record', employeeIdParams, handleValidationErrors, employeeController.getServiceRecordHistory);
router.post('/employees/:id/service-record', appendServiceRecordRules, handleValidationErrors, employeeController.appendServiceRecord);
router.post('/employees/:id/service-record/previous', addPreviousServiceRecordsRules, handleValidationErrors, employeeController.addPreviousServiceRecord);
router.put('/employees/:id/service-record/:srId', updateServiceRecordRules, handleValidationErrors, employeeController.updateServiceRecord);
router.delete('/employees/:id/service-record/:srId', serviceRecordParams, handleValidationErrors, employeeController.deleteServiceRecord);
router.get('/employees/:id', employeeIdParams, handleValidationErrors, employeeController.getEmployeeById);

module.exports = router;