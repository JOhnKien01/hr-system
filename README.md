# Human Resource Information System (HRIS)

### Department of Transportation (DOTr)

![Node.js](https://img.shields.io/badge/Node.js-20.x-green)
![React](https://img.shields.io/badge/React-19.x-61DAFB)
![MySQL](https://img.shields.io/badge/MySQL-8.x-blue)
![License](https://img.shields.io/badge/License-Educational-lightgrey)

---

# Overview

The **Human Resource Information System (HRIS)** is a web-based application developed for the **Department of Transportation (DOTr)** to simplify and modernize employee information management.

The system provides a centralized platform for managing employee records through complete **Create, Read, Update, and Delete (CRUD)** operations. It aims to replace manual record-keeping with a secure, organized, and efficient digital solution that improves data accessibility, accuracy, and administrative productivity.

This project is developed using a modern full-stack architecture consisting of **React** for the frontend, **Node.js** for the backend, and **MySQL** as the relational database management system.

---

# Project Objectives

The primary objectives of this project are:

* Develop a centralized employee information management system.
* Digitize employee records for easier access and maintenance.
* Improve the efficiency of HR administrative processes.
* Minimize data redundancy and human errors.
* Provide secure storage for employee information.
* Create a scalable foundation for future HR modules.

---

# Features

### Employee Management

* Add new employee records
* View employee information
* Update employee details
* Delete employee records
* Search employees
* Employee profile management

### Data Management

* Centralized MySQL database
* Organized employee information
* Fast data retrieval
* Data validation
* Secure database transactions

### User Interface

* Responsive web application
* Modern React interface
* User-friendly navigation
* Easy-to-use forms
* Dynamic data tables

---

# Technology Stack

## Frontend

* React.js
* JavaScript (ES6+)
* HTML5
* CSS3

## Backend

* Node.js
* Express.js

## Database

* MySQL 8.x

---

# System Architecture

```
                 Client
                   │
             React Frontend
                   │
          REST API (Express.js)
                   │
             Node.js Backend
                   │
              MySQL Database
```

---

# Project Structure

```
hr_system/
│
├── backend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── hooks/
│   │   └── App.js
│   │
│   └── package.json
│
├── frontend/
│   ├── components/
│   ├── pages/
│   ├── routes/
│   ├── middleware/
│   ├── config/
│   ├── database/
│   ├── app.js
│   └── package.json
│
├── README.md
└── .gitignore
```

---

# Database

The system uses **MySQL** as its primary database for storing employee information.

Example employee fields include:

* Employee ID
* First Name
* Last Name
* Middle Name
* Job Position
* Department
* Employment Status
* Email Address
* Contact Number
* Date of Appointment
* Qualification
* TIN Number

[Open Interactive Database Diagram](./docs/hr_database_diagram.html)

---

# CRUD Operations

The application supports full employee management:

| Operation | Description                  |
| --------- | ---------------------------- |
| Create    | Add new employee information |
| Read      | View employee records        |
| Update    | Modify employee details      |
| Delete    | Remove employee records      |

---

# Installation

## Prerequisites

Make sure the following software is installed:

* Node.js
* MySQL 8.x
* npm

---

## Clone the Repository

```bash
git clone https://github.com/yourusername/hris.git
cd hris
```

---

## Install Backend Dependencies

```bash
cd server
npm install
```

---

## Install Frontend Dependencies

```bash
cd ../client
npm install
```

---

## Configure Environment Variables

Create a `.env` file inside the **server** folder.

```env
PORT=5000

DB_HOST=localhost
DB_PORT=3306
DB_NAME=hris
DB_USER=root
DB_PASSWORD=yourpassword
```

---

## Run the Backend

```bash
cd server
npm start
```

or

```bash
npm run dev
```

---

## Run the Frontend

```bash
cd client
npm start
```

The application will typically be available at:

```
http://localhost:5053
```

---

# Future Enhancements

The HRIS is designed to support future improvements, including:

* User authentication and authorization
* Role-based access control
* Employee attendance management
* Leave management
* Performance evaluation
* File and document management
* Dashboard analytics
* Audit logs
* Email notifications
* Report generation
* Employee self-service portal

---

# Security

The application follows standard security practices, including:

* Input validation
* Server-side validation
* SQL injection prevention
* Password encryption (for future authentication)
* Environment variable protection
* Secure API communication

---

# Development Team

This project was developed as part of **Department of Transportation (DOTr)** requirement for OJT.

**Developers**

* John Kien Pilar (Frontend Developer)
* Jeric Cris Omilig (Backend Developer)

---

# License

This project is intended for educational and institutional purposes. Unauthorized commercial use is prohibited unless permitted by the project owners.

---

# Acknowledgements

Special thanks to:

* Department of Transportation (DOTr)
* Faculty advisers
* Open-source community
* Node.js Community
* React Community
* MySQL Community

---

## Project Summary

The **Human Resource Information System (HRIS)** is a full-stack web application developed to streamline employee information management within the Department of Transportation (DOTr). By leveraging **React**, **Node.js**, **Express.js**, and **MySQL**, the system delivers a reliable, scalable, and user-friendly platform for maintaining employee records through efficient CRUD operations. The project establishes a strong foundation for future expansion into a comprehensive HR management solution, supporting the organization's ongoing digital transformation initiatives.
