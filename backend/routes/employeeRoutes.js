const express = require('express');
const router = express.Router();
const employeeController = require('../controllers/employeeController');

router.get('/employees/dropdowns', employeeController.getDropdownOptions);
router.get('/employees/dashboard-stats', employeeController.getDashboardStats);
router.get('/employees/official', employeeController.getAllOfficialEmployees);
router.get('/employees/contract', employeeController.getAllContractEmployees);
router.get('/employees', employeeController.getAllEmployees);
router.post('/employees', employeeController.createEmployee);
router.put('/employees/:id', employeeController.updateEmployee);
router.delete('/employees/:id', employeeController.deleteEmployee);
router.get('/employees/:id/service-record', employeeController.getServiceRecordHistory);
router.post('/employees/:id/service-record', employeeController.appendServiceRecord);
router.put('/employees/:id/service-record/:srId', employeeController.updateServiceRecord);
router.put('/employees/:id/service-record/:recordId', employeeController.updateServiceRecord);
router.get('/employees/:id', employeeController.getEmployeeById);

module.exports = router;