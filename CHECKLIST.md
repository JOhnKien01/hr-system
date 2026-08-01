# HRIS Database Checklist

## Core Employee Tables

- [x] employees
  - employee_id
  - employee_number
  - created_at

- [x] personal_information
  - employee_id
  - last_name
  - first_name
  - middle_name
  - sex
  - date_of_birth
  - eligibility


## Appointment Module

- [x] appointment_information
  - employee_id
  - origin_appointment
  - last_promotion
  - employment_status_code


## Plantilla Module

- [x] plantilla_information
  - employee_id
  - office_code
  - position_id
  - item_number
  - plantilla_year
  - step
  - salary_grade
  - area_code
  - area_type_code
  - position_level_code


## Assignment Module

- [X] assignment_information
  - employee_id
  - place_id
  - operating_unit_id
  - p_pa_attribute


---

# Reference / Dropdown Tables

## Employment

- [x] employment_statuses
  - Permanent
  - Presidential Appointment
  - Temporary


## Positions

- [x] positions
  - Position code
  - Position title


## Location

- [x] area_codes
  - Abra
  - Benguet
  - Ifugao
  - Apayao
  - Mt. Province
  - Region I
  - CAR
  - Kalinga


- [x] area_types
  - District
  - Foreign Post
  - Municipality
  - Province
  - Region


- [x] places_of_assignment
  - Regional Office
  - Office of the Regional Director
  - HR Management Section
  - District Offices


## Organization

- [x] operating_units
  - Land Transportation Office
  - General Administrative Support Services


## Position Classification

- [x] position_levels
  - Administrative
  - Key
  - Support to Technical
  - Technical


---

# Backend Integration Checklist

## Create Employee API

- [ ] Receive React form data
- [ ] Insert employees table
- [ ] Insert personal_information
- [ ] Insert appointment_information
- [ ] Insert plantilla_information
- [ ] Insert assignment_information
- [ ] Add database transaction
- [ ] Test invalid input rollback


# Frontend Mapping

- [ ] lastName → personal_information.last_name

- [ ] firstName → personal_information.first_name

- [ ] middleName → personal_information.middle_name

- [ ] sex → personal_information.sex

- [ ] dateOfBirth → personal_information.date_of_birth

- [ ] eligibility → personal_information.eligibility

- [ ] dateOriginalAppointment → appointment_information.origin_appointment

- [ ] dateOfLastPromotion → appointment_information.last_promotion

- [ ] status → employment_status_code

- [ ] itemSequence → plantilla_information.item_number

- [ ] itemYear → plantilla_information.plantilla_year

- [ ] salaryGrade → plantilla_information.salary_grade

- [ ] positionCode → positions.position_id lookup

- [ ] areaCode → plantilla_information.area_code

- [ ] areaType → plantilla_information.area_type_code

- [ ] positionLevel → plantilla_information.position_level_code

- [ ] operatingUnit → assignment_information.operating_unit_id lookup

- [ ] placeOfAssignment → assignment_information.place_id lookup

- [ ] ppaAttribution → assignment_information.p_pa_attribute