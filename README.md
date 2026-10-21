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

[Open Interactive Database Diagram](./docs/hrism_diagram.svg)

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

Copy `backend/.env.example` to `backend/.env.local` and fill in the values for
your machine and network. `.env.local` holds real credentials and stays out of
version control.

```env
PORT=5000

DB_HOST=localhost
DB_PORT=3306
DB_NAME=hris
DB_USER=root
DB_PASSWORD=yourpassword

SESSION_SECRET=<openssl rand -hex 32>

# The FRONTEND origin password-reset links point at
APP_BASE_URL=http://localhost:5173
APP_ALLOWED_ORIGINS=http://localhost:5173

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_USER=your.address@gmail.com
EMAIL_APP_PASSWORD=<16-char Gmail App Password>
```

### The application address on a local network

The HR system runs on a local network, and a password-reset link has to point
at an address the recipient's browser can actually open. **Nothing has to be
configured for a normal LAN setup**: the backend detects the address other
devices use to reach the machine it runs on (the interface its own traffic
routes through — not a loopback, virtual or link-local adapter) and builds the
link from it, so moving the app to another computer or another network needs
no change at all.

These settings override that detection when needed:

| Setting | What it is |
| --- | --- |
| `APP_LAN_ADDRESS` | The LAN host (IP or hostname) that serves the frontend — pins the address. |
| `APP_BASE_URL` | A full frontend origin, e.g. `http://hris-office.local:5173` or `https://hris.example.gov` — use for a hostname or a hosted deployment. |
| `APP_FRONTEND_PORT` | The port the frontend is served on (default `5173`). |
| `APP_RESET_PATH` | The frontend route the reset link opens (default `/reset-password`). |
| `APP_ALLOWED_ORIGINS` | Optional, comma-separated: other frontend origins the **same** application is reachable under. |

**Moving the server to another network:** nothing to do — the link follows the
new address. To pin an address anyway, set `APP_LAN_ADDRESS` (or
`APP_BASE_URL`) in `backend/.env.local` and restart the backend.

**Opening the app from another device:** the frontend may suggest the origin
it is running on when a reset is requested, so a colleague working from their
own machine receives a link that opens on *their* device. The suggestion is
only used when it is on the allow-list (the detected LAN origins, the
configured base URL, or `APP_ALLOWED_ORIGINS`); anything else falls back to
the detected address, so a reset link can never be pointed at an address the
deployment does not serve. Loopback is never trusted — a `localhost` link
would not open on another device.

**Which side of the app each URL points at**

* The reset link points at the **frontend** (`/reset-password?token=…`), never
  at the API origin — the reset page is served by the frontend, and the token
  is validated by the API that the frontend calls.
* The **frontend → backend** direction is configured separately, in
  `frontend/.env`: `VITE_API_PROXY_TARGET` tells the Vite dev server where the
  backend lives (default `http://localhost:5000`). A colleague running their
  own frontend sets it to the backend host's LAN address.

**LAN access and firewall**

* The Vite dev server already listens on all interfaces (`host: true` in
  `frontend/vite.config.js`) and the Express server on `0.0.0.0`, so both are
  reachable on the LAN.
* Allow the frontend port (5173 by default) and the API port (5000) in the
  host's firewall for the local network profile only.
* A private LAN address is **not** reachable from the public internet — that
  is a router/NAT concern, and nothing in the application changes that. A
  recipient outside the network needs a VPN, or a publicly hosted reset page.

---

## Run the Backend

```bash
cd backend
npm start
```

or

```bash
npm run dev
```

---

## Run the Frontend

```bash
cd frontend
npm run dev
```

The application will typically be available at:

```
http://localhost:5173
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
