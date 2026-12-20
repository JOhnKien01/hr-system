-- MySQL dump 10.13  Distrib 8.0.46, for Win64 (x86_64)
--
-- Host: localhost    Database: hris
-- ------------------------------------------------------
-- Server version	8.0.46

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `hris`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `hris` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `hris`;

--
-- Table structure for table `appointment_information`
--

DROP TABLE IF EXISTS `appointment_information`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `appointment_information` (
  `appointment_id` int NOT NULL AUTO_INCREMENT,
  `original_appointment` date DEFAULT NULL,
  PRIMARY KEY (`appointment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `area_code`
--

DROP TABLE IF EXISTS `area_code`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `area_code` (
  `area_id` int NOT NULL AUTO_INCREMENT,
  `area_code_number` int DEFAULT NULL,
  `area_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`area_id`),
  UNIQUE KEY `area_code_number` (`area_code_number`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `area_type_code`
--

DROP TABLE IF EXISTS `area_type_code`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `area_type_code` (
  `area_type_id` int NOT NULL AUTO_INCREMENT,
  `area_initial` char(1) DEFAULT NULL,
  `area_type_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`area_type_id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `audit_log`
--

DROP TABLE IF EXISTS `audit_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `audit_log` (
  `audit_log_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int DEFAULT NULL,
  `category` varchar(50) DEFAULT NULL,
  `old_value` varchar(255) DEFAULT NULL,
  `new_value` varchar(255) DEFAULT NULL,
  `action` varchar(100) DEFAULT NULL,
  `performed_by` varchar(150) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`audit_log_id`)
) ENGINE=InnoDB AUTO_INCREMENT=5980 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `certificate_history`
--

DROP TABLE IF EXISTS `certificate_history`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `certificate_history` (
  `certificate_id` int unsigned NOT NULL AUTO_INCREMENT,
  `personnel_id` int DEFAULT NULL,
  `employee_name` varchar(200) NOT NULL,
  `certificate_type` varchar(60) NOT NULL,
  `reference_number` varchar(60) NOT NULL,
  `generated_by` varchar(150) NOT NULL,
  `generated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `file_format` varchar(10) NOT NULL DEFAULT 'PDF',
  `file_name` varchar(255) NOT NULL,
  `stored_name` varchar(160) NOT NULL,
  `file_size` int unsigned NOT NULL DEFAULT '0',
  `file_sha256` char(64) NOT NULL,
  `request_key` varchar(80) DEFAULT NULL,
  `metadata` json DEFAULT NULL,
  PRIMARY KEY (`certificate_id`),
  UNIQUE KEY `uq_certificate_reference` (`reference_number`),
  UNIQUE KEY `uq_certificate_request` (`request_key`),
  KEY `idx_certificate_personnel` (`personnel_id`,`generated_at`),
  CONSTRAINT `fk_certificate_personnel` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `contact_information`
--

DROP TABLE IF EXISTS `contact_information`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contact_information` (
  `contact_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int NOT NULL,
  `email_address` varchar(254) DEFAULT NULL,
  `mobile_number` varchar(20) DEFAULT NULL,
  `address` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`contact_id`),
  UNIQUE KEY `personnel_id` (`personnel_id`),
  CONSTRAINT `contact_information_ibfk_1` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`)
) ENGINE=InnoDB AUTO_INCREMENT=3435 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `contract_employment`
--

DROP TABLE IF EXISTS `contract_employment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contract_employment` (
  `contract_employment_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int NOT NULL,
  `contract_information_id` int NOT NULL,
  `contract_employment_type_id` int DEFAULT NULL,
  PRIMARY KEY (`contract_employment_id`),
  UNIQUE KEY `personnel_id` (`personnel_id`),
  UNIQUE KEY `uq_contract_employment_personnel` (`personnel_id`),
  KEY `contract_information_id` (`contract_information_id`),
  KEY `contract_employment_type_id` (`contract_employment_type_id`),
  CONSTRAINT `contract_employment_ibfk_1` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`),
  CONSTRAINT `contract_employment_ibfk_2` FOREIGN KEY (`contract_information_id`) REFERENCES `contract_information` (`contract_information_id`),
  CONSTRAINT `contract_employment_ibfk_3` FOREIGN KEY (`contract_employment_type_id`) REFERENCES `contract_employment_types` (`contract_employment_type_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2577 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `trg_contract_employment_after_insert` AFTER INSERT ON `contract_employment` FOR EACH ROW BEGIN
         -- Block if this person already has an official row.
         IF EXISTS (
           SELECT 1 FROM official_employment oe
           WHERE oe.personnel_id = NEW.personnel_id
         ) THEN
           SIGNAL SQLSTATE '45000'
           SET MESSAGE_TEXT = 'Personnel already classified as Official employee';
         END IF;

         UPDATE personnel SET employment_type = 'Contract'
         WHERE personnel_id = NEW.personnel_id;
       END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `contract_employment_types`
--

DROP TABLE IF EXISTS `contract_employment_types`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contract_employment_types` (
  `contract_employment_type_id` int NOT NULL AUTO_INCREMENT,
  `type_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`contract_employment_type_id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `contract_information`
--

DROP TABLE IF EXISTS `contract_information`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contract_information` (
  `contract_information_id` int NOT NULL AUTO_INCREMENT,
  `date_hired` date DEFAULT NULL,
  `date_of_separation` date DEFAULT NULL,
  `separation_cause` varchar(255) DEFAULT NULL,
  `position` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`contract_information_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2575 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `contract_service_record`
--

DROP TABLE IF EXISTS `contract_service_record`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `contract_service_record` (
  `contract_service_record_id` int NOT NULL AUTO_INCREMENT,
  `contract_employment_id` int NOT NULL,
  `date_from` date DEFAULT NULL,
  `date_to` date DEFAULT NULL,
  `separation_cause` varchar(255) DEFAULT NULL,
  `contract_employment_type_id` int DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`contract_service_record_id`),
  KEY `idx_contract_service_record_employment` (`contract_employment_id`),
  KEY `contract_employment_type_id` (`contract_employment_type_id`),
  CONSTRAINT `fk_csr_contract_employment` FOREIGN KEY (`contract_employment_id`) REFERENCES `contract_employment` (`contract_employment_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_csr_type` FOREIGN KEY (`contract_employment_type_id`) REFERENCES `contract_employment_types` (`contract_employment_type_id`)
) ENGINE=InnoDB AUTO_INCREMENT=68 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `eligibility`
--

DROP TABLE IF EXISTS `eligibility`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `eligibility` (
  `eligibility_id` int NOT NULL AUTO_INCREMENT,
  `eligibility_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`eligibility_id`)
) ENGINE=InnoDB AUTO_INCREMENT=139 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `employee_leave_accounts`
--

DROP TABLE IF EXISTS `employee_leave_accounts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employee_leave_accounts` (
  `leave_account_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int NOT NULL,
  `leave_type` enum('VL','SL') NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`leave_account_id`),
  UNIQUE KEY `uq_leave_account_personnel_type` (`personnel_id`,`leave_type`),
  KEY `idx_leave_account_personnel` (`personnel_id`),
  CONSTRAINT `fk_leave_account_personnel` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`)
) ENGINE=InnoDB AUTO_INCREMENT=597 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `employee_leave_ledger`
--

DROP TABLE IF EXISTS `employee_leave_ledger`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employee_leave_ledger` (
  `leave_ledger_id` bigint NOT NULL AUTO_INCREMENT,
  `leave_account_id` int NOT NULL,
  `leave_type` enum('VL','SL') NOT NULL,
  `transaction_type` enum('ACCRUAL','LEAVE_DEDUCTION','ADJUSTMENT') NOT NULL,
  `entry_group_id` char(36) NOT NULL,
  `period` char(7) NOT NULL,
  `particulars` varchar(255) NOT NULL,
  `earned` decimal(10,3) NOT NULL DEFAULT '0.000',
  `absence_with_pay` decimal(10,3) NOT NULL DEFAULT '0.000',
  `absence_without_pay` varchar(120) DEFAULT NULL COMMENT 'ABS UND W/O PAY (free text, never part of the balance)',
  `date_taken` date DEFAULT NULL,
  `reference_number` varchar(100) DEFAULT NULL,
  `corrects_ledger_id` bigint DEFAULT NULL,
  `created_by` varchar(150) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `voided_at` datetime DEFAULT NULL,
  `voided_by` varchar(150) DEFAULT NULL,
  `void_reason` varchar(255) DEFAULT NULL,
  `accrual_period` char(7) GENERATED ALWAYS AS ((case when (`transaction_type` = _utf8mb4'ACCRUAL') then `period` else NULL end)) STORED,
  `vl_fl_days` decimal(10,3) DEFAULT NULL COMMENT 'VL/FL days (Particulars, informational)',
  `sl_days` decimal(10,3) DEFAULT NULL COMMENT 'SL days (Particulars, informational)',
  `spl_days` decimal(10,3) DEFAULT NULL COMMENT 'SPL days (Particulars, informational)',
  `wl_days` decimal(10,3) DEFAULT NULL COMMENT 'WL days (Particulars, informational)',
  `others_days` varchar(120) DEFAULT NULL COMMENT 'Others (free text, descriptive only)',
  `attendance_reference` varchar(150) DEFAULT NULL,
  `particular_dates` json DEFAULT NULL,
  `table_iii_credit` decimal(10,3) DEFAULT NULL,
  `days_present` decimal(5,2) DEFAULT NULL,
  `period_end` date DEFAULT NULL,
  `period_start` date DEFAULT NULL,
  `vl_days` decimal(10,3) DEFAULT NULL COMMENT 'VL days (Particulars, informational)',
  `ut_days` decimal(10,3) DEFAULT NULL COMMENT 'UT days (Particulars, informational)',
  PRIMARY KEY (`leave_ledger_id`),
  UNIQUE KEY `uq_leave_ledger_accrual` (`leave_account_id`,`accrual_period`),
  KEY `idx_leave_ledger_account_period` (`leave_account_id`,`period`),
  KEY `idx_leave_ledger_group` (`entry_group_id`),
  KEY `idx_leave_ledger_corrects` (`corrects_ledger_id`),
  KEY `idx_leave_ledger_covered_period` (`leave_account_id`,`period_start`,`period_end`),
  CONSTRAINT `fk_leave_ledger_account` FOREIGN KEY (`leave_account_id`) REFERENCES `employee_leave_accounts` (`leave_account_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_leave_ledger_corrects` FOREIGN KEY (`corrects_ledger_id`) REFERENCES `employee_leave_ledger` (`leave_ledger_id`) ON DELETE SET NULL,
  CONSTRAINT `chk_leave_ledger_nonnegative` CHECK ((`absence_with_pay` >= 0)),
  CONSTRAINT `chk_leave_ledger_period` CHECK (regexp_like(`period`,_utf8mb4'^[0-9]{4}-(0[1-9]|1[0-2])$'))
) ENGINE=InnoDB AUTO_INCREMENT=85564 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `employee_leave_ledger_audit`
--

DROP TABLE IF EXISTS `employee_leave_ledger_audit`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employee_leave_ledger_audit` (
  `audit_id` int NOT NULL AUTO_INCREMENT,
  `leave_ledger_id` int NOT NULL,
  `personnel_id` int NOT NULL,
  `action` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `old_values` json DEFAULT NULL,
  `new_values` json DEFAULT NULL,
  `reason` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `performed_by` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'System',
  `performed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`audit_id`),
  KEY `idx_leave_audit_ledger` (`leave_ledger_id`),
  KEY `idx_leave_audit_personnel` (`personnel_id`),
  KEY `idx_leave_audit_performed_at` (`performed_at`)
) ENGINE=InnoDB AUTO_INCREMENT=103 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `employment_statuses`
--

DROP TABLE IF EXISTS `employment_statuses`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employment_statuses` (
  `employment_status_id` int NOT NULL AUTO_INCREMENT,
  `status_initial` char(2) DEFAULT NULL,
  `status_name` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`employment_status_id`)
) ENGINE=InnoDB AUTO_INCREMENT=31 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `hr_maintenance_execution_details`
--

DROP TABLE IF EXISTS `hr_maintenance_execution_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_maintenance_execution_details` (
  `detail_id` int NOT NULL AUTO_INCREMENT,
  `execution_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action_performed` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `personnel_id` int DEFAULT NULL,
  `related_record_id` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `related_record_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `success` tinyint(1) NOT NULL DEFAULT '1',
  `error_message` text COLLATE utf8mb4_unicode_ci,
  `executed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`detail_id`),
  KEY `idx_maint_detail_exec` (`execution_id`),
  KEY `idx_maint_detail_personnel` (`personnel_id`),
  CONSTRAINT `fk_maint_detail_exec` FOREIGN KEY (`execution_id`) REFERENCES `hr_maintenance_executions` (`execution_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_maint_detail_personnel` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=4462 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `hr_maintenance_executions`
--

DROP TABLE IF EXISTS `hr_maintenance_executions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_maintenance_executions` (
  `execution_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `job_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `started_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `completed_at` timestamp NULL DEFAULT NULL,
  `affected_count` int NOT NULL DEFAULT '0',
  `success_count` int NOT NULL DEFAULT '0',
  `failed_count` int NOT NULL DEFAULT '0',
  `summary` json DEFAULT NULL,
  `error_details` text COLLATE utf8mb4_unicode_ci,
  `triggered_by` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT 'system',
  PRIMARY KEY (`execution_id`),
  KEY `idx_maintenance_job_type` (`job_type`),
  KEY `idx_maintenance_started` (`started_at`),
  KEY `idx_maintenance_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `hris_sessions`
--

DROP TABLE IF EXISTS `hris_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `hris_sessions` (
  `session_id` varchar(64) NOT NULL,
  `data` mediumtext NOT NULL,
  `expires` datetime NOT NULL,
  PRIMARY KEY (`session_id`),
  KEY `idx_hris_sessions_expires` (`expires`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `leave_type_entitlements`
--

DROP TABLE IF EXISTS `leave_type_entitlements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leave_type_entitlements` (
  `entitlement_id` int NOT NULL AUTO_INCREMENT,
  `leave_code` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `days_column` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `annual_days` decimal(10,3) NOT NULL DEFAULT '0.000',
  `sort_order` int NOT NULL DEFAULT '0',
  `updated_by` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`entitlement_id`),
  UNIQUE KEY `uq_leave_entitlement_code` (`leave_code`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `notification_id` int NOT NULL AUTO_INCREMENT,
  `type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci,
  `icon` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `related_personnel_id` int DEFAULT NULL,
  `related_record_id` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `related_record_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `action_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `read_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `dedup_key` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`notification_id`),
  UNIQUE KEY `uq_notifications_dedup_key` (`dedup_key`),
  KEY `idx_notifications_created` (`created_at`),
  KEY `idx_notifications_read` (`is_read`),
  KEY `idx_notifications_type` (`type`),
  KEY `idx_notifications_personnel` (`related_personnel_id`),
  CONSTRAINT `fk_notifications_personnel` FOREIGN KEY (`related_personnel_id`) REFERENCES `personnel` (`personnel_id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=2334 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `official_employment`
--

DROP TABLE IF EXISTS `official_employment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `official_employment` (
  `official_employment_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int NOT NULL,
  `plantilla_id` int NOT NULL,
  `appointment_id` int DEFAULT NULL,
  `step` tinyint DEFAULT NULL,
  PRIMARY KEY (`official_employment_id`),
  UNIQUE KEY `personnel_id` (`personnel_id`),
  UNIQUE KEY `uq_official_employment_personnel` (`personnel_id`),
  KEY `plantilla_id` (`plantilla_id`),
  KEY `appointment_id` (`appointment_id`),
  CONSTRAINT `official_employment_ibfk_1` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`),
  CONSTRAINT `official_employment_ibfk_2` FOREIGN KEY (`plantilla_id`) REFERENCES `plantilla_information` (`plantilla_id`),
  CONSTRAINT `official_employment_ibfk_3` FOREIGN KEY (`appointment_id`) REFERENCES `appointment_information` (`appointment_id`),
  CONSTRAINT `official_employment_chk_1` CHECK ((`step` between 1 and 33))
) ENGINE=InnoDB AUTO_INCREMENT=2031 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `trg_official_employment_after_insert` AFTER INSERT ON `official_employment` FOR EACH ROW BEGIN
         -- Block if this person already has a contract row.
         IF EXISTS (
           SELECT 1 FROM contract_employment ce
           WHERE ce.personnel_id = NEW.personnel_id
         ) THEN
           SIGNAL SQLSTATE '45000'
           SET MESSAGE_TEXT = 'Personnel already classified as Contract employee';
         END IF;

         UPDATE personnel SET employment_type = 'Official'
         WHERE personnel_id = NEW.personnel_id;
       END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `operating_unit`
--

DROP TABLE IF EXISTS `operating_unit`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `operating_unit` (
  `operating_unit_id` int NOT NULL AUTO_INCREMENT,
  `operating_unit_initial` char(4) DEFAULT NULL,
  `operating_unit_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`operating_unit_id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `organizational_units`
--

DROP TABLE IF EXISTS `organizational_units`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `organizational_units` (
  `id` int NOT NULL AUTO_INCREMENT,
  `unit_code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `unit_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_org_unit_code` (`unit_code`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pending_email_changes`
--

DROP TABLE IF EXISTS `pending_email_changes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pending_email_changes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `new_email` varchar(255) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_pending_user` (`user_id`),
  UNIQUE KEY `uniq_pending_token` (`token_hash`),
  CONSTRAINT `fk_pending_email_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `personnel`
--

DROP TABLE IF EXISTS `personnel`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `personnel` (
  `personnel_id` int NOT NULL AUTO_INCREMENT,
  `first_name` varchar(255) DEFAULT NULL,
  `middle_name` varchar(255) DEFAULT NULL,
  `maiden_name` varchar(255) DEFAULT NULL,
  `last_name` varchar(255) DEFAULT NULL,
  `suffix_name` varchar(50) DEFAULT NULL,
  `maiden_last_name` varchar(255) DEFAULT NULL,
  `maiden_first_name` varchar(255) DEFAULT NULL,
  `maiden_middle_name` varchar(255) DEFAULT NULL,
  `sex` enum('Male','Female') DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `birthplace` varchar(255) DEFAULT NULL,
  `civil_status` varchar(20) DEFAULT NULL,
  `citizenship` enum('Filipino','Dual Citizenship','Foreign National') DEFAULT NULL,
  `tin_number` varchar(20) DEFAULT NULL,
  `employment_type` enum('Official','Contract') NOT NULL,
  `mandatory_retirement_effective_date` date DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `archived_at` timestamp NULL DEFAULT NULL,
  `trashed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`personnel_id`),
  KEY `idx_personnel_archived_at` (`archived_at`),
  KEY `idx_personnel_trashed_at` (`trashed_at`),
  KEY `idx_personnel_mandatory_retirement_effective_date` (`mandatory_retirement_effective_date`),
  CONSTRAINT `chk_personnel_tin_digits` CHECK (((`tin_number` is null) or (`tin_number` = _utf8mb4'') or regexp_like(replace(replace(replace(`tin_number`,_utf8mb4'-',_utf8mb4''),_utf8mb4' ',_utf8mb4''),_utf8mb4',',_utf8mb4''),_utf8mb4'^[0-9]{12}$')))
) ENGINE=InnoDB AUTO_INCREMENT=4853 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `personnel_eligibility`
--

DROP TABLE IF EXISTS `personnel_eligibility`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `personnel_eligibility` (
  `personnel_eligibility_id` int NOT NULL AUTO_INCREMENT,
  `personnel_id` int DEFAULT NULL,
  `eligibility_id` int DEFAULT NULL,
  PRIMARY KEY (`personnel_eligibility_id`),
  UNIQUE KEY `personnel_id` (`personnel_id`,`eligibility_id`),
  KEY `eligibility_id` (`eligibility_id`),
  CONSTRAINT `personnel_eligibility_ibfk_1` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`),
  CONSTRAINT `personnel_eligibility_ibfk_2` FOREIGN KEY (`eligibility_id`) REFERENCES `eligibility` (`eligibility_id`)
) ENGINE=InnoDB AUTO_INCREMENT=3335 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `personnel_suspension`
--

DROP TABLE IF EXISTS `personnel_suspension`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `personnel_suspension` (
  `suspension_id` int unsigned NOT NULL AUTO_INCREMENT,
  `personnel_id` int NOT NULL,
  `suspension_start` date NOT NULL,
  `suspension_end` date DEFAULT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `removed_at` timestamp NULL DEFAULT NULL,
  `status` enum('ACTIVE','SERVED','LIFTED') DEFAULT NULL,
  `removed_on` date DEFAULT NULL,
  `removal_action` enum('COMPLETED','LIFTED') DEFAULT NULL,
  `service_record_id` int DEFAULT NULL,
  `mirror_created` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`suspension_id`),
  KEY `idx_suspension_personnel` (`personnel_id`,`suspension_start`),
  KEY `idx_suspension_service_record` (`service_record_id`),
  CONSTRAINT `fk_suspension_personnel` FOREIGN KEY (`personnel_id`) REFERENCES `personnel` (`personnel_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_suspension_service_record` FOREIGN KEY (`service_record_id`) REFERENCES `service_record` (`service_record_id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=441 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `place_assignment`
--

DROP TABLE IF EXISTS `place_assignment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `place_assignment` (
  `place_assignment_id` int NOT NULL AUTO_INCREMENT,
  `place_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`place_assignment_id`)
) ENGINE=InnoDB AUTO_INCREMENT=39 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `plantilla_information`
--

DROP TABLE IF EXISTS `plantilla_information`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `plantilla_information` (
  `plantilla_id` int NOT NULL AUTO_INCREMENT,
  `position_id` int NOT NULL,
  `item_number` varchar(30) DEFAULT NULL,
  `plantilla_year` year DEFAULT NULL,
  `salary_grade` tinyint DEFAULT NULL,
  `ppa_attribution_id` int DEFAULT NULL,
  `operating_unit_id` int DEFAULT NULL,
  `area_id` int DEFAULT NULL,
  `area_type_id` int DEFAULT NULL,
  `place_assignment_id` int DEFAULT NULL,
  `position_level_id` int DEFAULT NULL,
  `organizational_unit_id` int DEFAULT NULL,
  PRIMARY KEY (`plantilla_id`),
  UNIQUE KEY `unique_plantilla_item` (`position_id`,`item_number`,`plantilla_year`),
  KEY `ppa_attribution_id` (`ppa_attribution_id`),
  KEY `operating_unit_id` (`operating_unit_id`),
  KEY `area_id` (`area_id`),
  KEY `area_type_id` (`area_type_id`),
  KEY `position_level_id` (`position_level_id`),
  KEY `plantilla_information_ibfk_7` (`place_assignment_id`),
  KEY `fk_plantilla_org_unit` (`organizational_unit_id`),
  CONSTRAINT `fk_plantilla_org_unit` FOREIGN KEY (`organizational_unit_id`) REFERENCES `organizational_units` (`id`) ON DELETE SET NULL,
  CONSTRAINT `plantilla_information_ibfk_1` FOREIGN KEY (`position_id`) REFERENCES `positions` (`position_id`),
  CONSTRAINT `plantilla_information_ibfk_2` FOREIGN KEY (`ppa_attribution_id`) REFERENCES `ppa_attribution` (`ppa_attribution_id`),
  CONSTRAINT `plantilla_information_ibfk_3` FOREIGN KEY (`operating_unit_id`) REFERENCES `operating_unit` (`operating_unit_id`),
  CONSTRAINT `plantilla_information_ibfk_4` FOREIGN KEY (`area_id`) REFERENCES `area_code` (`area_id`),
  CONSTRAINT `plantilla_information_ibfk_5` FOREIGN KEY (`area_type_id`) REFERENCES `area_type_code` (`area_type_id`),
  CONSTRAINT `plantilla_information_ibfk_6` FOREIGN KEY (`position_level_id`) REFERENCES `position_level` (`position_level_id`),
  CONSTRAINT `plantilla_information_ibfk_7` FOREIGN KEY (`place_assignment_id`) REFERENCES `place_assignment` (`place_assignment_id`)
) ENGINE=InnoDB AUTO_INCREMENT=387 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `position_history_manual`
--

DROP TABLE IF EXISTS `position_history_manual`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `position_history_manual` (
  `manual_holder_id` int NOT NULL AUTO_INCREMENT,
  `plantilla_id` int NOT NULL,
  `holder_name` varchar(200) NOT NULL,
  `first_name` varchar(100) DEFAULT NULL,
  `middle_name` varchar(100) DEFAULT NULL,
  `last_name` varchar(100) DEFAULT NULL,
  `suffix_name` varchar(50) DEFAULT NULL,
  `position_title` varchar(200) DEFAULT NULL,
  `plantilla_item_number` varchar(60) DEFAULT NULL,
  `position_id` varchar(60) DEFAULT NULL,
  `office_assignment` varchar(255) DEFAULT NULL,
  `appointment_period` varchar(100) DEFAULT NULL,
  `start_date` date DEFAULT NULL,
  `end_date` date DEFAULT NULL,
  `remarks` text,
  `created_by` varchar(150) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`manual_holder_id`),
  KEY `idx_position_history_manual_plantilla` (`plantilla_id`,`deleted_at`),
  CONSTRAINT `fk_position_history_manual_plantilla` FOREIGN KEY (`plantilla_id`) REFERENCES `plantilla_information` (`plantilla_id`) ON DELETE CASCADE,
  CONSTRAINT `chk_position_history_manual_dates` CHECK (((`end_date` is null) or (`start_date` is null) or (`end_date` >= `start_date`)))
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `position_level`
--

DROP TABLE IF EXISTS `position_level`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `position_level` (
  `position_level_id` int NOT NULL AUTO_INCREMENT,
  `position_level_initial` char(1) DEFAULT NULL,
  `position_level_name` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`position_level_id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `positions`
--

DROP TABLE IF EXISTS `positions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `positions` (
  `position_id` int NOT NULL AUTO_INCREMENT,
  `position_code` varchar(20) DEFAULT NULL,
  `position_title` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`position_id`)
) ENGINE=InnoDB AUTO_INCREMENT=289 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `ppa_attribution`
--

DROP TABLE IF EXISTS `ppa_attribution`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ppa_attribution` (
  `ppa_attribution_id` int NOT NULL AUTO_INCREMENT,
  `attribute_value` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`ppa_attribution_id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `retirement_settings`
--

DROP TABLE IF EXISTS `retirement_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `retirement_settings` (
  `id` tinyint NOT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `grace_period_days` int NOT NULL DEFAULT '3',
  `execution_time` varchar(5) NOT NULL DEFAULT '00:00',
  `timezone` varchar(64) NOT NULL DEFAULT 'Asia/Manila',
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `schema_migrations`
--

DROP TABLE IF EXISTS `schema_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `schema_migrations` (
  `filename` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `applied_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `service_record`
--

DROP TABLE IF EXISTS `service_record`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `service_record` (
  `service_record_id` int NOT NULL AUTO_INCREMENT,
  `official_employment_id` int NOT NULL,
  `date_from` date DEFAULT NULL,
  `date_to` date DEFAULT NULL,
  `designation` varchar(150) DEFAULT NULL,
  `employment_status_id` int DEFAULT NULL,
  `salary` decimal(12,2) DEFAULT NULL,
  `place_of_assignment_id` int DEFAULT NULL,
  `station_name` varchar(255) DEFAULT NULL,
  `leave_without_pay` varchar(255) DEFAULT 'None',
  `separation_date` date DEFAULT NULL,
  `separation_cause` varchar(255) DEFAULT NULL,
  `personnel_action_type` enum('APPOINTMENT','PROMOTION','STEP_INCREMENT','REASSIGNMENT','TRANSFER','SEPARATION','OTHER') DEFAULT NULL,
  `is_original_appointment` tinyint(1) NOT NULL DEFAULT '0',
  `voided_at` datetime DEFAULT NULL,
  `voided_by` varchar(150) DEFAULT NULL,
  `void_reason` varchar(255) DEFAULT NULL,
  `plantilla_id` int DEFAULT NULL,
  PRIMARY KEY (`service_record_id`),
  KEY `official_employment_id` (`official_employment_id`),
  KEY `employment_status_id` (`employment_status_id`),
  KEY `place_of_assignment_id` (`place_of_assignment_id`),
  KEY `idx_service_record_plantilla` (`plantilla_id`),
  CONSTRAINT `fk_service_record_plantilla` FOREIGN KEY (`plantilla_id`) REFERENCES `plantilla_information` (`plantilla_id`) ON DELETE SET NULL,
  CONSTRAINT `service_record_ibfk_1` FOREIGN KEY (`official_employment_id`) REFERENCES `official_employment` (`official_employment_id`),
  CONSTRAINT `service_record_ibfk_2` FOREIGN KEY (`employment_status_id`) REFERENCES `employment_statuses` (`employment_status_id`),
  CONSTRAINT `service_record_ibfk_3` FOREIGN KEY (`place_of_assignment_id`) REFERENCES `place_assignment` (`place_assignment_id`)
) ENGINE=InnoDB AUTO_INCREMENT=5492 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `service_record_audit`
--

DROP TABLE IF EXISTS `service_record_audit`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `service_record_audit` (
  `audit_id` int NOT NULL AUTO_INCREMENT,
  `service_record_id` int NOT NULL,
  `personnel_id` int NOT NULL,
  `action` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `old_values` json DEFAULT NULL,
  `new_values` json DEFAULT NULL,
  `reason` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `performed_by` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'System',
  `performed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`audit_id`),
  KEY `idx_sr_audit_record` (`service_record_id`),
  KEY `idx_sr_audit_personnel` (`personnel_id`),
  KEY `idx_sr_audit_performed_at` (`performed_at`)
) ENGINE=InnoDB AUTO_INCREMENT=459 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `service_record_separation`
--

DROP TABLE IF EXISTS `service_record_separation`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `service_record_separation` (
  `separation_id` int NOT NULL AUTO_INCREMENT,
  `official_employment_id` int NOT NULL,
  `separation_date` date DEFAULT NULL,
  `separation_reason` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`separation_id`),
  UNIQUE KEY `uq_service_record_separation_employment` (`official_employment_id`),
  CONSTRAINT `fk_service_record_separation_employment` FOREIGN KEY (`official_employment_id`) REFERENCES `official_employment` (`official_employment_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `system_log`
--

DROP TABLE IF EXISTS `system_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `system_log` (
  `system_log_id` int NOT NULL AUTO_INCREMENT,
  `performed_by` varchar(150) DEFAULT NULL,
  `action` varchar(100) DEFAULT NULL,
  `description` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`system_log_id`)
) ENGINE=InnoDB AUTO_INCREMENT=1371 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `user_auth_providers`
--

DROP TABLE IF EXISTS `user_auth_providers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_auth_providers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `provider` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `provider_user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `provider_email` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `provider_email_verified` tinyint(1) NOT NULL DEFAULT '0',
  `provider_profile_picture_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `provider_profile` json DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_auth_provider_identity` (`provider`,`provider_user_id`),
  UNIQUE KEY `uq_user_auth_provider_user` (`user_id`,`provider`),
  KEY `idx_user_auth_provider_user` (`user_id`),
  CONSTRAINT `fk_user_auth_providers_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=99 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `user_notifications`
--

DROP TABLE IF EXISTS `user_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_notifications` (
  `user_notification_id` int NOT NULL AUTO_INCREMENT,
  `notification_id` int NOT NULL,
  `user_id` int NOT NULL,
  `read_at` timestamp NULL DEFAULT NULL,
  `archived_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_notification_id`),
  UNIQUE KEY `uq_user_notifications` (`notification_id`,`user_id`),
  KEY `idx_user_notifications_user` (`user_id`,`archived_at`,`read_at`),
  KEY `idx_user_notifications_notification` (`notification_id`),
  CONSTRAINT `fk_user_notifications_notification` FOREIGN KEY (`notification_id`) REFERENCES `notifications` (`notification_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_user_notifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=179 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `user_permissions`
--

DROP TABLE IF EXISTS `user_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_permissions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `module` varchar(64) NOT NULL,
  `action` varchar(32) NOT NULL,
  `allowed` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_permissions_user_module_action` (`user_id`,`module`,`action`),
  CONSTRAINT `fk_user_permissions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=801 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `google_id` varchar(255) DEFAULT NULL,
  `email` varchar(255) NOT NULL,
  `name` varchar(255) DEFAULT NULL,
  `picture` varchar(500) DEFAULT NULL,
  `custom_picture_url` varchar(500) DEFAULT NULL,
  `google_picture_url` varchar(500) DEFAULT NULL,
  `password_hash` varchar(255) DEFAULT NULL,
  `role` enum('user','admin','hr_officer','staff') NOT NULL DEFAULT 'user',
  `email_verified` tinyint(1) NOT NULL DEFAULT '0',
  `verification_token_hash` char(64) DEFAULT NULL,
  `verification_code_hash` char(64) DEFAULT NULL,
  `verification_code_expires_at` datetime DEFAULT NULL,
  `verification_attempts` int NOT NULL DEFAULT '0',
  `verification_resend_count` int NOT NULL DEFAULT '0',
  `verification_last_sent_at` datetime DEFAULT NULL,
  `verification_expires_at` datetime DEFAULT NULL,
  `reset_token_hash` char(64) DEFAULT NULL,
  `reset_expires_at` datetime DEFAULT NULL,
  `status` enum('active','inactive','pending_verification','pending_approval') NOT NULL DEFAULT 'active',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `first_name` varchar(100) DEFAULT NULL,
  `middle_name` varchar(100) DEFAULT NULL,
  `last_name` varchar(100) DEFAULT NULL,
  `user_name` varchar(100) DEFAULT NULL,
  `phone` varchar(30) DEFAULT NULL,
  `position` varchar(150) DEFAULT NULL,
  `office` varchar(150) DEFAULT NULL,
  `preferences` json DEFAULT NULL,
  `security_passcode_hash` varchar(255) DEFAULT NULL,
  `security_passcode_updated_at` timestamp NULL DEFAULT NULL,
  `automatic_lock_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `automatic_lock_minutes` int NOT NULL DEFAULT '5',
  `security_passcode_failed_attempts` int NOT NULL DEFAULT '0',
  `security_passcode_locked_until` datetime DEFAULT NULL,
  `security_passcode_type` varchar(20) NOT NULL DEFAULT 'alphanumeric',
  `password_change_otp_hash` char(64) DEFAULT NULL,
  `password_change_otp_expires_at` datetime DEFAULT NULL,
  `password_change_otp_attempts` int NOT NULL DEFAULT '0',
  `password_change_otp_last_sent_at` datetime DEFAULT NULL,
  `password_change_auth_hash` char(64) DEFAULT NULL,
  `password_change_auth_expires_at` datetime DEFAULT NULL,
  `password_change_otp_locked_until` datetime DEFAULT NULL,
  `password_change_otp_request_count` int NOT NULL DEFAULT '0',
  `password_change_otp_request_window_start` datetime DEFAULT NULL,
  `security_passcode_lock_level` tinyint NOT NULL DEFAULT '0',
  `security_passcode_last_lock_duration_seconds` smallint unsigned DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `current_session_id` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `google_id` (`google_id`),
  KEY `idx_users_verification_code_hash` (`verification_code_hash`)
) ENGINE=InnoDB AUTO_INCREMENT=438 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping events for database 'hris'
--

--
-- Dumping routines for database 'hris'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-10 13:19:56
