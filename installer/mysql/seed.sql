SET FOREIGN_KEY_CHECKS=0;
SET UNIQUE_CHECKS=0;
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
-- Dumping data for table `area_code`
--

LOCK TABLES `area_code` WRITE;
/*!40000 ALTER TABLE `area_code` DISABLE KEYS */;
INSERT INTO `area_code` (`area_id`, `area_code_number`, `area_name`) VALUES (1,5,'Abra'),(2,6,'Benguet'),(3,7,'Ifugao'),(4,8,'Apayao'),(5,9,'Mt. Province'),(6,10,'Region I'),(7,11,'CAR'),(8,79,'Kalinga'),(9,96,'(Benguet)'),(10,194,'(Kalinga)');
/*!40000 ALTER TABLE `area_code` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `area_type_code`
--

LOCK TABLES `area_type_code` WRITE;
/*!40000 ALTER TABLE `area_type_code` DISABLE KEYS */;
INSERT INTO `area_type_code` (`area_type_id`, `area_initial`, `area_type_name`) VALUES (1,'R','Region'),(2,'P','Province'),(3,'D','District'),(4,'M','Municipality'),(5,'F','Foreign Post');
/*!40000 ALTER TABLE `area_type_code` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `contract_employment_types`
--

LOCK TABLES `contract_employment_types` WRITE;
/*!40000 ALTER TABLE `contract_employment_types` DISABLE KEYS */;
INSERT INTO `contract_employment_types` (`contract_employment_type_id`, `type_name`) VALUES (1,'Job Order'),(2,'Contract of Service');
/*!40000 ALTER TABLE `contract_employment_types` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `eligibility`
--

LOCK TABLES `eligibility` WRITE;
/*!40000 ALTER TABLE `eligibility` DISABLE KEYS */;
INSERT INTO `eligibility` (`eligibility_id`, `eligibility_name`) VALUES (1,'    	 BAR/BOARD ELIGIBILITY (RA 1080)'),(2,'RADIO TELEPHONE OPERATOR'),(3,'LICENSURE EXAMINATION FOR TEACHERS'),(4,'Professional '),(5,'LICENSE EXAM FOR RADIO OPERATOR, CS RES. NO. 435, S. 1980'),(6,'GRCO CERTIFICATE, DATA ENCODER (MC.11, S'),(7,'N/A'),(8,'2ND CLASS RADIO TELEGRAPH OPERATOR, QUALIFYING SPEED TEST, DATA ENCODER (MC 11)'),(9,'Tambay'),(10,'adada'),(11,'NA'),(12,'BAR/BOARD ELIGIBILITY (RA 1080)'),(13,'MC 11,S.96- CAT II'),(14,'00'),(15,'000000000000000000000000'),(16,'PROFESSIONAL'),(17,'college grad'),(18,'Suma Cum Laude'),(19,'College Graduate'),(20,'SUB-PROFESSIONAL'),(21,'None'),(22,'Career Service Eligible'),(23,'Temporary Employee'),(24,'Career Service Professional'),(29,'Tam'),(30,'3RD CLASS RADIO TELEPHONE OPERATOR, DATA ENCODER (MC 11)'),(106,'3RD CLASS RADIO TELEPHONE OPERATOR, DATA ENCODER (CSC Rres. 435.,S. 1990'),(107,'2ND CLASS TELEGRAPH OPERATOR LICENSE, MC 11 (ENCODER)'),(108,'MECHANICAL OPERATOR, AUTOMOTIVE MECHANIC, DATA ENCODER'),(109,'1ST & 2ND CLASS TELEGRAPH OPERATOR, DATA ENCODER, NAT\'L COMPETENCY TEST (NC II)'),(110,'3RD CLASS RADIO TELEPHONE OPERATOR, ELECTRICIAN, DATA ENCODER'),(111,'MECHANIC PLANT OPERATOR'),(112,'DATA ENCODER, NC 2- DRIVING'),(113,'SUB-PROFESSIONAL, PROFESSIONAL'),(114,'BAR/BOARD ELIGIBILITY (RA 1080); CAREER EXECUTIVE SERVICE ELIGIBILITY'),(115,'PROFESSIONAL BOARD EXAMINATION FOR TEACHER, RA 1080, SUB-PROFESSIONAL'),(116,'MC 11,S.96- CAT IV'),(117,'MC 11,S.96- CAT III'),(118,'CAT III'),(119,'PROFESSIONAL, RA 1080'),(120,'DATA ENCODER,  RA 1080 (EDUCATION)'),(121,'SUB-PROFESSIONAL, RA 1080'),(122,'RADIO TELEPHONE OPERATOR CERTIFICATE,'),(123,'RA 1080/ LET'),(124,'MC 11,S.2013- CAT III'),(125,'BAR/BOARD ELIGIBILITY (RA 1080), PROFESSIONAL'),(126,'HONOR GRADUATE ELIGIBILITY (PD 907)'),(127,'PROFESSIONAL, LET'),(128,'BARANGAY ELIGIBILITY'),(129,'3RD CLASS RADIO TELEPHONE OPERATOR, NTC BOARD EXAM'),(130,'NTC CERTIFICATE, DATA ENCODER (MC. 11)'),(131,'ta'),(132,'T'),(133,'qwe'),(134,'HJGJH'),(135,'RA1080'),(136,'CSSP'),(137,'TEST 1231231254'),(138,'ASDFASDF');
/*!40000 ALTER TABLE `eligibility` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `employment_statuses`
--

LOCK TABLES `employment_statuses` WRITE;
/*!40000 ALTER TABLE `employment_statuses` DISABLE KEYS */;
INSERT INTO `employment_statuses` (`employment_status_id`, `status_initial`, `status_name`) VALUES (1,'P','Permanent'),(2,'PA','Presidential Appointment'),(3,'T','Temporary'),(6,'C','Contractual'),(7,'C','Casual'),(8,'CO','Coterminous');
/*!40000 ALTER TABLE `employment_statuses` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `leave_type_entitlements`
--

LOCK TABLES `leave_type_entitlements` WRITE;
/*!40000 ALTER TABLE `leave_type_entitlements` DISABLE KEYS */;
INSERT INTO `leave_type_entitlements` (`entitlement_id`, `leave_code`, `label`, `days_column`, `annual_days`, `sort_order`, `updated_by`, `updated_at`) VALUES (1,'FL_ML','FL/ML','vl_fl_days',5.000,1,'Leave Test','2026-12-08 14:29:28'),(2,'SPL','SPL','spl_days',3.000,2,'Leave Test','2026-12-08 14:29:28'),(3,'WL','Wellness Leave','wl_days',5.000,3,'Leave Test','2026-12-08 14:29:28');
/*!40000 ALTER TABLE `leave_type_entitlements` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `operating_unit`
--

LOCK TABLES `operating_unit` WRITE;
/*!40000 ALTER TABLE `operating_unit` DISABLE KEYS */;
INSERT INTO `operating_unit` (`operating_unit_id`, `operating_unit_initial`, `operating_unit_name`) VALUES (1,'LTO','Land Transportation Office'),(2,'GASS','General Administrative Support Services');
/*!40000 ALTER TABLE `operating_unit` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `organizational_units`
--

LOCK TABLES `organizational_units` WRITE;
/*!40000 ALTER TABLE `organizational_units` DISABLE KEYS */;
INSERT INTO `organizational_units` (`id`, `unit_code`, `unit_name`, `created_at`, `updated_at`) VALUES (1,'44.0000','Cordillera Administrative Region (DOTr - CAR)','2026-11-05 05:04:36','2026-11-05 05:04:36'),(2,'45.0000','Office of the Regional Director','2026-11-05 05:04:36','2026-11-05 05:04:36'),(3,'46.0000','Finance and Administrative Division','2026-11-05 05:04:36','2026-11-05 05:04:36'),(4,'47.0000','Technical Services Group','2026-11-05 05:04:36','2026-11-05 05:04:36'),(5,'48.0000','Land Transportation Office - Region I','2026-11-05 05:04:36','2026-11-05 05:04:36'),(6,'49.0000','Class C District Office, Lamut, Ifugao/Land Transportation Office - Region II','2026-11-05 05:04:36','2026-11-05 05:04:36'),(7,'49.1000','Class D District Office, Apayao','2026-11-05 05:04:36','2026-11-05 05:04:36'),(8,'50.0000','Telecommunications Office - Region I','2026-11-05 05:04:36','2026-11-05 05:04:36'),(9,'51.0000','Telecommunications Office - Region II','2026-11-05 05:04:36','2026-11-05 05:04:36');
/*!40000 ALTER TABLE `organizational_units` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `place_assignment`
--

LOCK TABLES `place_assignment` WRITE;
/*!40000 ALTER TABLE `place_assignment` DISABLE KEYS */;
INSERT INTO `place_assignment` (`place_assignment_id`, `place_name`) VALUES (1,'ACCOUNTING SECTION'),(2,'BUDGET SECTION'),(3,'CASHIER SECTION'),(4,'FINANCE AND ADMINISTRATIVE DIVISION'),(5,'GENERAL SERVICES SECTION'),(6,'HUMAN RESOURCE MANAGEMENT SECTION'),(7,'LEGAL SECTION'),(8,'LTO ABRA DISTRICT OFFICE'),(9,'LTO APAYAO DISTRICT OFFICE'),(10,'LTO BAGUIO DISTRICT OFFICE'),(11,'LTO BENGUET DISTRICT OFFICE'),(12,'LTO IFUGAO DISTRICT OFFICE'),(13,'LTO KALINGA DISTRICT OFFICE'),(14,'LTO MT. PROVINCE DISTRICT OFFICE'),(15,'OFFICE OF THE REGIONAL DIRECTOR'),(16,'REGIONAL LAW ENFORCEMENT SECTION'),(17,'REGIONAL OFFICE'),(18,'SUPPLY SECTION'),(19,'TECHNICAL SERVICES GROUP');
/*!40000 ALTER TABLE `place_assignment` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `plantilla_information`
--

LOCK TABLES `plantilla_information` WRITE;
/*!40000 ALTER TABLE `plantilla_information` DISABLE KEYS */;
INSERT INTO `plantilla_information` (`plantilla_id`, `position_id`, `item_number`, `plantilla_year`, `salary_grade`, `ppa_attribution_id`, `operating_unit_id`, `area_id`, `area_type_id`, `place_assignment_id`, `position_level_id`, `organizational_unit_id`) VALUES (1,1,'98',2017,11,1,2,7,1,17,3,1),(2,2,'99',2017,11,1,2,7,1,17,2,1),(3,3,'116',2017,9,2,1,7,1,17,4,1),(4,4,'1',2018,9,2,1,1,2,17,2,1),(5,5,'92',2017,9,2,1,6,1,17,2,1),(6,5,'93',2017,9,2,1,6,1,17,2,1),(7,4,'110',2017,9,2,1,1,2,17,2,1),(8,4,'111',2017,9,2,1,8,2,17,2,1),(9,4,'112',2017,9,2,1,5,2,17,2,1),(10,4,'113',2017,9,2,1,4,2,17,2,1),(11,4,'114',2017,9,2,1,1,2,17,2,1),(12,4,'115',2017,9,2,1,1,2,17,2,1),(13,4,'116',2017,9,2,1,1,2,17,2,1),(14,4,'117',2017,9,2,1,3,2,17,2,1),(15,4,'118',2017,9,2,1,2,2,17,2,1),(16,4,'119',2017,9,2,1,3,2,17,2,1),(17,4,'120',2017,9,2,1,8,2,17,2,1),(18,6,'92',2017,6,1,2,7,1,17,4,1),(19,7,'121',2017,6,2,1,5,2,17,2,1),(20,7,'122',2017,6,2,1,4,2,17,2,1),(21,8,'94',2017,6,2,1,6,1,17,2,1),(22,9,'119',2017,6,2,1,5,2,17,3,1),(23,10,'95',2017,5,2,1,6,1,17,2,1),(24,11,'122',2017,4,2,1,4,2,17,2,1),(25,12,'96',2017,4,1,2,6,1,17,2,1),(26,13,'105',2017,3,1,2,7,1,17,2,1),(27,14,'88',2017,1,2,1,7,1,17,4,1),(28,15,'18',2017,28,1,2,7,1,15,1,2),(29,16,'95',2017,27,1,2,7,1,15,1,2),(30,16,'96',2017,27,1,2,7,1,15,1,2),(31,17,'7',2019,11,1,2,1,2,17,2,2),(32,3,'117',2017,9,1,2,7,1,15,4,2),(33,4,'6',2019,9,1,2,1,2,17,2,2),(34,19,'93',2017,6,1,2,7,1,15,4,2),(35,19,'94',2017,6,1,2,7,1,15,4,2),(36,20,'31',2017,24,1,2,7,1,4,1,3),(37,21,'128',2017,18,1,2,7,1,1,4,3),(38,22,'143',2017,18,1,2,7,1,18,4,3),(39,23,'145',2017,18,1,2,7,1,6,4,3),(40,24,'146',2017,18,1,2,7,1,3,4,3),(41,25,'147',2017,18,1,2,7,1,2,4,3),(42,26,'132',2017,15,1,2,7,1,4,4,3),(43,27,'102',2017,10,1,2,7,1,4,4,3),(44,28,'148',2017,8,1,2,7,1,6,4,3),(45,29,'149',2017,8,1,2,7,1,1,4,3),(46,30,'95',2017,6,1,2,7,1,18,4,3),(47,31,'68',2017,4,1,2,7,1,3,4,3),(48,32,'69',2017,4,1,2,7,1,4,4,3),(49,32,'70',2017,4,1,2,7,1,4,4,3),(50,33,'71',2017,4,1,2,7,1,1,4,3),(51,34,'78',2017,3,1,2,7,1,5,4,3),(52,34,'79',2017,3,1,2,7,1,5,4,3),(53,34,'80',2017,3,1,2,7,1,5,4,3),(54,35,'89',2017,1,1,2,7,1,5,4,3),(55,35,'90',2017,1,1,2,7,1,5,4,3),(56,36,'83',2017,25,1,2,7,1,19,1,4),(57,37,'46',2017,22,1,2,7,1,19,2,4),(58,38,'47',2017,22,1,2,7,1,19,1,4),(59,39,'104',2017,19,1,2,7,1,19,2,4),(60,40,'111',2017,18,1,2,7,1,7,3,4),(61,40,'112',2017,18,1,2,7,1,7,3,4),(62,40,'113',2017,18,1,2,7,1,7,3,4),(63,41,'114',2017,18,1,2,7,1,19,2,4),(64,42,'115',2017,18,1,2,7,1,19,2,4),(65,43,'66',2017,16,1,2,7,1,19,2,4),(66,44,'56',2017,15,1,2,7,1,19,2,4),(67,45,'57',2017,12,1,2,7,1,19,2,4),(68,46,'58',2017,11,1,2,7,1,19,3,4),(69,46,'59',2017,11,1,2,7,1,19,3,4),(70,47,'60',2017,11,1,2,7,1,16,2,4),(71,47,'61',2017,11,1,2,7,1,16,2,4),(72,47,'62',2017,11,1,2,7,1,16,2,4),(73,47,'63',2017,11,1,2,7,1,16,2,4),(74,47,'64',2017,11,1,2,7,1,16,2,4),(75,47,'65',2017,11,1,2,7,1,16,2,4),(76,47,'66',2017,11,1,2,7,1,16,2,4),(77,48,'72',2017,4,1,2,7,1,19,4,4),(78,48,'73',2017,4,1,2,7,1,19,4,4),(79,48,'74',2017,4,1,2,7,1,19,4,4),(80,49,'107',2017,22,2,1,9,3,8,1,5),(81,49,'108',2017,22,2,1,7,1,10,1,5),(82,49,'109',2017,22,2,1,7,1,11,1,5),(83,49,'110',2017,22,2,1,7,1,14,1,5),(84,50,'111',2017,15,2,1,7,1,10,2,5),(85,50,'112',2017,15,2,1,7,1,11,2,5),(86,50,'113',2017,15,2,1,7,1,8,2,5),(87,50,'114',2017,15,2,1,7,1,14,2,5),(88,51,'135',2017,14,2,1,7,1,8,4,5),(89,51,'136',2017,14,2,1,7,1,11,4,5),(90,51,'137',2017,14,2,1,7,1,10,4,5),(91,51,'138',2017,14,2,1,7,1,14,4,5),(92,52,'139',2017,11,2,1,7,1,10,2,5),(93,53,'103',2017,10,2,1,7,1,8,4,5),(94,53,'104',2017,10,2,1,7,1,14,4,5),(95,53,'105',2017,10,2,1,7,1,10,4,5),(96,53,'106',2017,10,2,1,7,1,11,4,5),(97,54,'107',2017,9,2,1,7,1,10,4,5),(98,54,'108',2017,9,2,1,7,1,11,4,5),(99,54,'109',2017,9,2,1,7,1,8,4,5),(100,54,'110',2017,9,2,1,7,1,14,4,5),(101,55,'111',2017,8,2,1,7,1,10,2,5),(102,55,'112',2017,8,2,1,7,1,10,2,5),(103,19,'96',2017,6,2,1,7,1,14,4,5),(104,19,'97',2017,6,2,1,7,1,10,4,5),(105,19,'98',2017,6,2,1,7,1,10,4,5),(106,19,'99',2017,6,2,1,7,1,10,4,5),(107,48,'75',2017,4,2,1,7,1,8,4,5),(108,48,'76',2017,4,2,1,7,1,14,4,5),(109,48,'77',2017,4,2,1,7,1,10,4,5),(110,48,'78',2017,4,2,1,7,1,10,4,5),(111,48,'79',2017,4,2,1,7,1,14,4,5),(112,48,'80',2017,4,2,1,7,1,8,4,5),(113,48,'81',2017,4,2,1,7,1,11,4,5),(114,56,'91',2017,1,2,1,7,1,10,4,5),(115,49,'111',2017,22,2,1,7,1,12,1,6),(116,49,'112',2017,22,2,1,7,1,13,1,6),(117,50,'115',2017,15,2,1,7,1,12,2,6),(118,50,'116',2017,15,2,1,7,1,13,2,6),(119,51,'139',2017,14,2,1,7,1,12,4,6),(120,51,'140',2017,14,2,1,7,1,13,4,6),(121,53,'107',2017,10,2,1,7,1,13,4,6),(122,53,'108',2017,10,2,1,7,1,12,4,6),(123,54,'111',2017,9,2,1,7,1,12,4,6),(124,54,'112',2017,9,2,1,7,1,13,4,6),(125,19,'100',2017,6,2,1,7,1,12,4,6),(126,19,'101',2017,6,2,1,7,1,13,4,6),(127,48,'82',2017,4,2,1,10,3,12,4,6),(128,48,'83',2017,4,2,1,7,1,13,4,6),(129,48,'84',2017,4,2,1,7,1,13,4,6),(130,38,'48',2017,22,1,2,7,1,9,1,7),(131,50,'117',2017,15,3,1,7,1,9,2,7),(132,51,'141',2017,14,2,1,7,1,9,4,7),(133,53,'109',2017,10,1,2,7,1,9,4,7),(134,54,'113',2017,9,1,2,7,1,9,4,7),(135,19,'102',2017,6,1,2,7,1,9,4,7),(136,48,'85',2017,4,2,1,7,1,9,4,7),(137,48,'86',2017,4,2,1,7,1,9,4,7),(138,53,'110',2017,10,2,1,7,1,17,4,8),(139,3,'118',2017,9,2,1,7,1,17,4,8),(140,19,'103',2017,6,2,1,7,1,17,4,8),(141,19,'104',2017,6,2,1,7,1,17,4,8),(142,19,'105',2017,6,2,1,7,1,17,4,8),(143,19,'106',2017,6,2,1,7,1,17,4,8),(144,19,'107',2017,6,2,1,7,1,17,4,8),(145,48,'87',2017,4,2,1,7,1,17,4,8),(146,48,'88',2017,4,2,1,7,1,17,4,8),(147,48,'89',2017,4,2,1,7,1,17,4,8),(148,3,'119',2017,9,2,1,7,1,17,4,9),(149,19,'108',2017,6,2,1,7,1,17,4,9),(150,48,'90',2017,4,2,1,7,1,17,4,9);
/*!40000 ALTER TABLE `plantilla_information` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `position_level`
--

LOCK TABLES `position_level` WRITE;
/*!40000 ALTER TABLE `position_level` DISABLE KEYS */;
INSERT INTO `position_level` (`position_level_id`, `position_level_initial`, `position_level_name`) VALUES (1,'K','Key'),(2,'T','Technical'),(3,'S','Support to Technical'),(4,'A','Administrative');
/*!40000 ALTER TABLE `position_level` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `positions`
--

LOCK TABLES `positions` WRITE;
/*!40000 ALTER TABLE `positions` DISABLE KEYS */;
INSERT INTO `positions` (`position_id`, `position_code`, `position_title`) VALUES (1,'AG1','AGRICULTURIST I, EO 366'),(2,'ARPOI','AGRARIAN REFORM PROGRAM OFFICE I, EO 366'),(3,'ADAS3','ADMINISTRATIVE ASSISTANT III'),(4,'CEO3','COMMUNICATIONS EQUIPMENT OPERATOR III'),(5,'CEO3','COMMUNICATIONS EQUIPMENT OPERATOR III, EO 366'),(6,'ADA6','ADMINISTRATIVE AIDE VI, EO 366'),(7,'CEO2','COMMUNICATIONS EQUIPMENT OPERATOR II'),(8,'ECET1','ELECTRONICS AND COMMUNICATIONS EQUIPMENT TECHNICIAN I, EO 366'),(9,'MPO2','MECHANICAL PLANT OPERATOR II'),(10,'LMAN2','LINEMAN II, EO 366'),(11,'CEO1','COMMUNICATIONS EQUIPMENT OPERATOR I'),(12,'TELC','TELEGRAM CARRIER, EO 366'),(13,'LMAN1','LINEMAN I'),(14,'ADA1','ADMINISTRATIVE AIDE I, EO 366'),(15,'DIR4','DIRECTOR IV'),(16,'DIR3','DIRECTOR III'),(17,'TELTSO1','TELEGRAPHIC TRANSFER SERVICE OFFICER I'),(19,'ADA6','ADMINISTRATIVE AIDE VI'),(20,'CADOF','CHIEF ADMINISTRATIVE OFFICER'),(21,'A3','ACCOUNTANT III'),(22,'ADOF5','ADMINISTRATIVE OFFICER (Supply Officer III)'),(23,'ADOF5','ADMINISTRATIVE OFFICER V (Human Resource Management Officer III)'),(24,'ADOF5','ADMINISTRATIVE OFFICER V (Cashier III)'),(25,'ADOF5','ADMINISTRATIVE OFFICER V (Budget Officer III)'),(26,'ADOF4','ADMINISTRATIVE OFFICER IV (Administrative Officer II)'),(27,'ADOF1','ADMINISTRATIVE OFFICER I (Records Officer I)'),(28,'ADAS2','ADMINISTRATIVE ASSISTANT II (HRMA)'),(29,'ADAS2','ADMINISTRATIVE ASSISTANT II (Bookkeeper)'),(30,'ADA6','ADMINISTRATIVE AIDE VI (Storekeeper II)'),(31,'ADA4','ADMINISTRATIVE AIDE IV (Cash Clerk I)'),(32,'ADA4','ADMINISTRATIVE AIDE IV (Clerk II)'),(33,'ADA4','ADMINISTRATIVE AIDE IV (Accounting Clerk I)'),(34,'ADA3','ADMINISTRATIVE AIDE III (Driver I)'),(35,'ADA1','ADMINISTRATIVE AIDE I (Utility Worker I)'),(36,'ATY5','ATTORNEY V'),(37,'ENG4','ENGINEER IV'),(38,'SVTRO','SUPERVISING TRANSPORTATION REGULATION OFFICER'),(39,'ENG3','ENGINEER III'),(40,'ATY2','ATTORNEY II'),(41,'SRTRO','SENIOR TRANSPORTATION REGULATION OFFICER'),(42,'TELTS','TELECOMMUNICATIONS TRAFFIC SUPERVISOR'),(43,'ENG2','ENGINEER II'),(44,'TRNSDO2','TRANSPORTATION DEVELOPMENT OFFICER II'),(45,'ENG1','ENGINEER I'),(46,'STAT1','STATISTICIAN I'),(47,'TRNSRO1','TRANSPORTATION REGULATION OFFICER I'),(48,'ADA4','ADMINISTRATIVE AIDE IV'),(49,'SVTDO','SUPERVISING TRANSPORTATION DEVELOPMENT OFFICER'),(50,'TRNSRO2','TRANSPORTATION REGULATION OFFICER II'),(51,'ADOF3','ADMINISTRATIVE OFFICER III'),(52,'PURO1','PUBLIC UTILITIES REGULATION OFFICER I'),(53,'ADOF1','ADMINISTRATIVE OFFICER I'),(54,'ASTAT','ASSISTANT STATISTICIAN'),(55,'DSKR','DRIVING SKILLS RATER'),(56,'ADA1','ADMINISTRATIVE AIDE I');
/*!40000 ALTER TABLE `positions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `ppa_attribution`
--

LOCK TABLES `ppa_attribution` WRITE;
/*!40000 ALTER TABLE `ppa_attribution` DISABLE KEYS */;
INSERT INTO `ppa_attribution` (`ppa_attribution_id`, `attribute_value`) VALUES (1,'100000100001000'),(2,'330100100001000'),(3,'330100100002000');
/*!40000 ALTER TABLE `ppa_attribution` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `retirement_settings`
--

LOCK TABLES `retirement_settings` WRITE;
/*!40000 ALTER TABLE `retirement_settings` DISABLE KEYS */;
INSERT INTO `retirement_settings` (`id`, `enabled`, `grace_period_days`, `execution_time`, `timezone`, `updated_at`, `updated_by`) VALUES (1,1,1,'00:00','Asia/Manila','2026-12-02 00:08:49','Jerick Chris Omilig');
/*!40000 ALTER TABLE `retirement_settings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `schema_migrations`
--

LOCK TABLES `schema_migrations` WRITE;
/*!40000 ALTER TABLE `schema_migrations` DISABLE KEYS */;
INSERT INTO `schema_migrations` (`filename`, `applied_at`) VALUES ('migrate_audit_history.js','2026-12-10 02:52:26'),('migrate_contract_service_record.js','2026-12-10 02:52:26'),('migrate_employment_status_casual.js','2026-12-10 02:52:26'),('migrate_employment_status_contractual.js','2026-12-10 02:52:26'),('migrate_employment_status_coterminous.js','2026-12-10 02:52:26'),('migrate_google_auth_linked_accounts.js','2026-12-10 02:52:26'),('migrate_leave_entitlements_defaults.js','2026-12-10 02:52:26'),('migrate_leave_entitlements.js','2026-12-10 02:52:26'),('migrate_leave_ledger_absence_text.js','2026-12-10 02:52:26'),('migrate_leave_ledger_audit.js','2026-12-10 02:52:26'),('migrate_leave_ledger_others_text.js','2026-12-10 02:52:26'),('migrate_leave_ledger_particular_dates.js','2026-12-10 02:52:26'),('migrate_leave_ledger_particulars.js','2026-12-10 02:52:26'),('migrate_leave_ledger_period.js','2026-12-10 02:52:26'),('migrate_leave_ledger_vl_ut_days.js','2026-12-10 02:52:26'),('migrate_leave_ledger_void.js','2026-12-10 02:52:26'),('migrate_leave_ledger.js','2026-12-10 02:52:26'),('migrate_mandatory_retirement.js','2026-12-10 02:52:26'),('migrate_notifications.js','2026-12-10 02:52:26'),('migrate_organizational_units.js','2026-12-10 02:52:26'),('migrate_passcode_lockout.js','2026-12-10 02:52:26'),('migrate_passcode_progressive_lockout.js','2026-12-10 02:52:26'),('migrate_passcode_type.js','2026-12-10 02:52:26'),('migrate_password_change_otp_auth.js','2026-12-10 02:52:26'),('migrate_password_change_otp.js','2026-12-10 02:52:26'),('migrate_pending_email_changes.js','2026-12-10 02:52:26'),('migrate_personnel_birthplace.js','2026-12-10 02:52:26'),('migrate_personnel_drop_maiden_name.js','2026-12-10 02:52:26'),('migrate_personnel_maiden_name_parts.js','2026-12-10 02:52:26'),('migrate_personnel_maiden_name.js','2026-12-10 02:52:26'),('migrate_personnel_suffix_name.js','2026-12-10 02:52:26'),('migrate_position_history_manual.js','2026-12-10 02:52:26'),('migrate_remove_export_logs.js','2026-12-10 02:52:26'),('migrate_remove_lookup_audit.js','2026-12-10 02:52:26'),('migrate_retirement_settings.js','2026-12-10 02:52:26'),('migrate_security_passcode.js','2026-12-10 02:52:26'),('migrate_service_record_corrections.js','2026-12-10 02:52:26'),('migrate_service_record_personnel_action_type.js','2026-12-10 02:52:26'),('migrate_service_record_plantilla.js','2026-12-10 02:52:26'),('migrate_service_record_separation_drop_remarks.js','2026-12-10 02:52:26'),('migrate_service_record_separation.js','2026-12-10 02:52:26'),('migrate_suspension_removal_action.js','2026-12-10 02:52:26'),('migrate_suspension_status.js','2026-12-10 02:52:26'),('migrate_user_current_session.js','2026-12-10 02:52:26'),('migrate_user_last_login.js','2026-12-10 02:52:26'),('migrate_user_notifications.js','2026-12-10 02:52:26'),('migrate_user_permissions_sparse.js','2026-12-10 02:52:26'),('migrate_user_permissions.js','2026-12-10 02:52:26'),('migrate_user_preferences.js','2026-12-10 02:52:26'),('migrate_user_roles.js','2026-12-10 02:52:26');
/*!40000 ALTER TABLE `schema_migrations` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-10 13:20:09
SET UNIQUE_CHECKS=1;
SET FOREIGN_KEY_CHECKS=1;
