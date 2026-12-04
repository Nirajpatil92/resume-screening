# ResumeAI — AI-Powered Resume Screening & Candidate Management System

An intelligent, full-stack recruitment platform developed for automated resume parsing, candidate skill matching, interview question generation, and resume consistency verification.

Built with **React + Vite**, **Flask (REST API)**, and **MySQL 8.0**.

---

## 🌟 Key Features

1. **MySQL 8.0-Backed Dashboard Analytics:**
   - Real-time statistics: Total Resumes, Shortlisted Candidates (≥ 70%), Under Review (40–69%), Needs Improvement (< 40%).
   - Screening Analytics: Dynamic shortlist rate circular gauge and average screening score.
   - Skill Distribution: Visual bar breakdown of the top detected skills across all uploaded resumes.
   - Recent Candidates & Top-Ranked Candidates leaderboard.

2. **Automated Resume Upload & Screening:**
   - Drag-and-drop or file browser upload for `.pdf` and `.docx` resumes (up to 5 MB).
   - Magic byte file signature validation (`%PDF` and `PK` for DOCX).
   - Multi-field information extraction: Name, Email, Phone, Skills, Education, and Experience.
   - Transparent rule-based screening score (Skills up to 60 pts, Education 20 pts, Experience up to 20 pts).
   - Instant database persistence and dashboard refresh.
   - Dual-route backward compatibility: supports both `POST /upload-resume` and `POST /upload`.

3. **Candidate Management & Real-Time Search:**
   - Instant search across candidate name, email, phone, filename, and detected skills.
   - Filter pills for All, Shortlisted, Review, and Needs Improvement.
   - Full candidate profile modal with Overview, Verification, and Interview tabs.
   - Safe candidate deletion with cascading cleanup across child tables in MySQL.

4. **Intelligent Job Matching:**
   - Natural language job description input with one-click presets (Python & ML Engineer, Full-Stack Developer, Data Analyst).
   - Automatic extraction of required skills from the job description.
   - Candidate ranking combining skill match percentage (70% weight) and overall resume quality score (30% weight).
   - Clear visual breakdown of matched skills vs missing skills for every candidate.

5. **AI Interview Question Generator (Dedicated Section & In-Modal):**
   - Recruiter selects any candidate from the database to generate customized interview questions.
   - Generates questions across 5 structured categories:
     1. **Technical Questions** (targeted to candidate's verified skills)
     2. **Project Questions** (drawn from project titles in resume)
     3. **Experience Questions** (tailored to work history)
     4. **HR & Culture Questions** (behavioral & fit)
     5. **Job-Specific Questions** (bridging skill gaps against job description)
   - Dual engine: OpenAI API (`gpt-4o-mini`) when configured, with seamless, intelligent rule-based template fallback when offline or without an API key.
   - One-click "Copy All Questions" button with clipboard confirmation.
   - Saved in MySQL (`interview_questions` table) for future review.

6. **Automated Resume Verification & Inconsistency Checker (Dedicated Section & In-Modal):**
   - Heuristic screening aid that detects potential red flags without human bias:
     - Employment date overlap detection
     - Claimed years of experience vs detected chronological history
     - Degree duration & timeline anomaly detection
     - Unsupported skill claims (skills listed without project/experience backing)
     - Duplicate content and repeated lines
     - Reconstructed chronological career timeline
   - Overall consistency score (0–100) and status badge (*Appears Consistent*, *Verification Required*, *Review Recommended*).
   - Saved in MySQL (`resume_verification` table) for auditability.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18 / Vite 5, JavaScript (ES6+), React Hooks, CSS3, Fetch API |
| **Backend** | Python 3.14 / Flask 3.1, Flask-CORS, python-dotenv, Werkzeug, Gunicorn / Waitress |
| **Database** | MySQL 8.0 with `mysql-connector-python` |
| **Text Processing** | `pypdf`, `python-docx`, Regular Expressions |
| **AI Integration** | OpenAI Python SDK (`gpt-4o-mini`), Rule-Based Template Generator Fallback |
| **Deployment** | Render Web Service (Flask), Render Static Site (React), Cloud MySQL |

---

## 📁 Project Structure

```
resumeai/
├── backend/
│   ├── consistency_checker.py     # Resume consistency and red-flag analysis
│   ├── db.py                      # MySQL connection pool and query helpers
│   ├── interview_generator.py     # AI & template interview questions generator
│   ├── new.py                     # Main Flask REST API application
│   ├── requirements.txt           # Python dependencies
│   ├── schema.sql                 # MySQL table definitions
│   ├── test_system.py             # Complete E2E integration test suite
│   ├── wsgi.py                    # Production WSGI entry point for Gunicorn
│   ├── .env                       # Local environment variables
│   └── .env.example               # Template environment configuration
├── frontend/
│   ├── src/
│   │   ├── App.jsx                # Main React Application & all 7 views
│   │   ├── App.css                # Polished theme stylesheet
│   │   └── main.jsx               # React entry point
│   ├── index.html                 # HTML shell with Google Fonts
│   ├── package.json               # Node.js dependencies & build scripts
│   ├── vite.config.js             # Vite configuration
│   └── .env                       # Frontend environment configuration
├── render.yaml                    # Render deployment blueprint
├── start_backend.bat              # Windows one-click backend launcher
├── start_frontend.bat             # Windows one-click frontend launcher
└── README.md                      # Documentation
```

---

## 🚀 Quick Start (Local Setup)

### Prerequisites:
- Python 3.10+ installed
- Node.js 18+ and npm installed
- MySQL 8.0 running locally

### 1. Database Setup:
Open MySQL Workbench or MySQL CLI and run:
```sql
CREATE DATABASE IF NOT EXISTS resume_screening;
USE resume_screening;

CREATE TABLE IF NOT EXISTS candidates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    skills TEXT,
    education TEXT,
    experience TEXT,
    score INT DEFAULT 0,
    status VARCHAR(50),
    filename VARCHAR(255),
    extracted_text LONGTEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS interview_questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    candidate_id INT NOT NULL,
    job_description TEXT,
    job_role VARCHAR(255),
    source VARCHAR(20),
    questions LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_iq_candidate (candidate_id)
);

CREATE TABLE IF NOT EXISTS resume_verification (
    id INT AUTO_INCREMENT PRIMARY KEY,
    candidate_id INT NOT NULL,
    overall_status VARCHAR(50) NOT NULL,
    risk_score INT NOT NULL,
    findings LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_rv_candidate (candidate_id)
);
```

### 2. Backend Setup:
Configure `backend/.env`:
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=resume_screening
OPENAI_API_KEY=your_openai_key_optional
OPENAI_MODEL=gpt-4o-mini
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
PORT=5000
FLASK_DEBUG=1
```

Start the Flask server:
```bash
# Windows launcher:
double-click start_backend.bat

# Or terminal:
cd backend
python new.py
```
Backend runs at: `http://127.0.0.1:5000`

### 3. Frontend Setup:
Configure `frontend/.env`:
```env
VITE_API_URL=http://127.0.0.1:5000
```

Start the Vite development server:
```bash
# Windows launcher:
double-click start_frontend.bat

# Or terminal:
cd frontend
npm run dev
```
Frontend runs at: `http://localhost:5173`

---

## 🧪 Automated Testing

Run the end-to-end integration test suite:
```bash
cd backend
python test_system.py
```
This tests all 13 critical system capabilities:
1. Health check `GET /`
2. Database statistics `GET /stats`
3. Candidate listing `GET /candidates`
4. Multi-format upload & parsing `POST /upload`
5. Candidate profile `GET /candidate/<id>`
6. Job description matching `POST /match-jobs`
7. AI interview questions generation `POST /generate-interview-questions`
8. Saved interview questions retrieval `GET /candidate/<id>/interview-questions`
9. Resume consistency analysis `POST /check-resume-consistency`
10. Saved verification report retrieval `GET /candidate/<id>/verification`
11. Candidate deletion `DELETE /candidates/<id>`
12. Cascade verification cleanup (404 verification)
13. Baseline candidate record preservation

---

## 🌐 Production Deployment Guide

### Option A: Render (Recommended)
1. **Host MySQL Database:**
   - Create a free cloud MySQL instance on **Aiven for MySQL**, **Railway**, or **TiDB Cloud**.
   - Execute the SQL statements from `backend/schema.sql` to initialize tables.
2. **Deploy Backend Web Service:**
   - Link repository to Render.
   - Root directory: `backend`
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `gunicorn wsgi:app`
   - Add Environment Variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `OPENAI_API_KEY`, `CORS_ORIGINS=*`).
3. **Deploy Frontend Static Site:**
   - Root directory: `frontend`
   - Build Command: `npm install && npm run build`
   - Publish Directory: `dist`
   - Environment Variable: `VITE_API_URL=https://your-backend-subdomain.onrender.com`

---

## 📄 License
Academic project developed for second-year B.Tech. Artificial Intelligence and Data Science coursework.
