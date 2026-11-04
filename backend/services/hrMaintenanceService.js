const { pool } = require('../config/db');
const { createLogger, formatError } = require('../utils/logger');
const { processMandatoryRetirements } = require('../utils/mandatoryRetirementJob');
const { processExpiredContracts } = require('../utils/contractSeparationJob');
const { processBirthdayReminders } = require('../utils/birthdayNotificationJob');
const { processOptionalRetirementNotifications } = require('../utils/optionalRetirementNotificationJob');
const { processSuspensionEndNotifications } = require('../utils/suspensionEndNotificationJob');
const { processContractEndNotifications } = require('../utils/contractEndNotificationJob');
const { recordMaintenanceExecution } = require('../utils/notificationService');
const crypto = require('crypto');

const log = createLogger('hr-maintenance');

class HRMaintenanceService {
  constructor() {
    this.running = false;
    this.executions = [];
  }

  async runAllChecks({ triggeredBy = 'system', db = pool } = {}) {
    if (this.running) {
      log.debug('hr_maintenance_already_running');
      return { status: 'skipped', reason: 'already_running' };
    }

    this.running = true;
    const executionId = `hrmaint_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const startTime = Date.now();
    const results = {
      executionId,
      startedAt: new Date(),
      triggeredBy,
      retirement: null,
      contracts: null,
      contractEnds: null,
      birthdays: null,
      optionalRetirement: null,
      suspensionEnds: null,
      errors: [],
    };

    try {
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'hr_maintenance_centralized',
          status: 'running',
          triggeredBy,
          db,
        });
      } catch (err) {
        log.error('record_centralized_execution_start_failed', { error: formatError(err) });
      }

      // Run all checks
      try {
        results.retirement = await processMandatoryRetirements({ db });
      } catch (err) {
        results.errors.push({ type: 'retirement', error: formatError(err) });
        log.error('centralized_retirement_failed', { error: formatError(err) });
      }

      try {
        results.contracts = await processExpiredContracts({ db });
      } catch (err) {
        results.errors.push({ type: 'contracts', error: formatError(err) });
        log.error('centralized_contracts_failed', { error: formatError(err) });
      }

      try {
        results.contractEnds = await processContractEndNotifications({ db });
      } catch (err) {
        results.errors.push({ type: 'contractEnds', error: formatError(err) });
        log.error('centralized_contract_ends_failed', { error: formatError(err) });
      }

      try {
        results.birthdays = await processBirthdayReminders({ db });
      } catch (err) {
        results.errors.push({ type: 'birthdays', error: formatError(err) });
        log.error('centralized_birthdays_failed', { error: formatError(err) });
      }

      try {
        results.optionalRetirement = await processOptionalRetirementNotifications({ db });
      } catch (err) {
        results.errors.push({ type: 'optionalRetirement', error: formatError(err) });
        log.error('centralized_optional_retirement_failed', { error: formatError(err) });
      }

      try {
        results.suspensionEnds = await processSuspensionEndNotifications({ db });
      } catch (err) {
        results.errors.push({ type: 'suspensionEnds', error: formatError(err) });
        log.error('centralized_suspension_end_failed', { error: formatError(err) });
      }

      results.completedAt = new Date();
      results.durationMs = Date.now() - startTime;

      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'hr_maintenance_centralized',
          status: results.errors.length > 0 && !results.retirement && !results.contracts && !results.birthdays ? 'failed' : 'completed',
          affectedCount: (results.retirement?.retired || 0) + (results.contracts?.separated || 0) + (results.birthdays?.notified || 0),
          successCount: (results.retirement?.retired || 0) + (results.contracts?.separated || 0) + (results.birthdays?.notified || 0),
          failedCount: results.errors.length,
          summary: results,
          triggeredBy,
          db,
        });
      } catch (err) {
        log.error('record_centralized_execution_end_failed', { error: formatError(err) });
      }

      log.info('hr_maintenance_completed', {
        executionId,
        retirementRetired: results.retirement?.retired || 0,
        contractsSeparated: results.contracts?.separated || 0,
        birthdaysNotified: results.birthdays?.notified || 0,
        errors: results.errors.length,
      });

      return results;
    } catch (err) {
      log.error('hr_maintenance_failed', { error: formatError(err) });
      results.errors.push({ type: 'general', error: formatError(err) });
      results.completedAt = new Date();
      results.durationMs = Date.now() - startTime;
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'hr_maintenance_centralized',
          status: 'failed',
          affectedCount: 0,
          successCount: 0,
          failedCount: results.errors.length,
          summary: results,
          errorDetails: formatError(err).message,
          triggeredBy,
          db,
        });
      } catch (execErr) {
        log.error('record_centralized_execution_end_failed', { error: formatError(execErr) });
      }
      return results;
    } finally {
      this.running = false;
    }
  }

  // For extensibility - allow registering additional maintenance tasks
  registerTask(name, taskFn) {
    this.customTasks = this.customTasks || {};
    this.customTasks[name] = taskFn;
  }
}

const hrMaintenanceService = new HRMaintenanceService();

module.exports = hrMaintenanceService;
