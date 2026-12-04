from flask import Flask, request, jsonify
from flask_cors import CORS
from pypdf import PdfReader
from docx import Document
from dotenv import load_dotenv
import json
import os
import re
import uuid

import db
from consistency_checker import analyze_resume
from interview_generator import generate_questions, guess_job_role

load_dotenv()

# =========================================================
# FLASK APP
# =========================================================

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024   # 5 MB upload limit

origins = os.getenv("CORS_ORIGINS", "*")
CORS(app, origins=[o.strip() for o in origins.split(",")] if origins != "*" else "*")

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

ALLOWED_EXTENSIONS = {".pdf", ".docx"}


@app.errorhandler(413)
def too_large(_):
    return jsonify({"success": False, "message": "File is too large. Maximum size is 5 MB."}), 413


# =========================================================
# PDF / DOCX TEXT EXTRACTION  (unchanged)
# =========================================================

def extract_pdf_text(file_path):
    text = ""
    reader = PdfReader(file_path)
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return text.strip()


def extract_docx_text(file_path):
    document = Document(file_path)
    text = []
    for paragraph in document.paragraphs:
        if paragraph.text.strip():
            text.append(paragraph.text.strip())
    return "\n".join(text)


# =========================================================
# SKILL EXTRACTION  (unchanged)
# =========================================================

def extract_skills(text):
    skills_list = [
        "Python", "Java", "JavaScript", "C++", "C#", "C", "HTML", "CSS", "React",
        "Node.js", "Express.js", "SQL", "MySQL", "PostgreSQL", "MongoDB",
        "Machine Learning", "Deep Learning", "Artificial Intelligence", "Data Science",
        "Data Analytics", "Pandas", "NumPy", "TensorFlow", "PyTorch", "Scikit-learn",
        "OpenCV", "Git", "GitHub", "Docker", "AWS", "Azure", "Excel", "Power BI",
        "Tableau", "Spring Boot", "Django", "Flask", "FastAPI", "REST API", "Figma", "Linux"
    ]
    found_skills = []
    text_lower = text.lower()
    for skill in skills_list:
        skill_lower = skill.lower()
        if skill_lower == "c":
            pattern = r"(?<![a-z])c(?![a-z])"
        elif skill_lower == "java":
            pattern = r"(?<![a-z])java(?!script)"
        elif skill_lower == "c++":
            pattern = r"(?<![a-z])c\+\+(?![a-z])"
        elif skill_lower == "c#":
            pattern = r"(?<![a-z])c#(?![a-z])"
        else:
            pattern = r"(?<![a-z0-9])" + re.escape(skill_lower) + r"(?![a-z0-9])"
        if re.search(pattern, text_lower):
            found_skills.append(skill)
    return found_skills


# =========================================================
# EMAIL / PHONE / NAME  (unchanged)
# =========================================================

def extract_email(text):
    pattern = r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"
    result = re.search(pattern, text)
    return result.group(0) if result else "Not found"


def extract_phone(text):
    patterns = [
        r"\+91[\s-]?[6-9]\d{9}",
        r"\b[6-9]\d{9}\b",
        r"\+91[\s-]?\d{5}[\s-]?\d{5}",
        r"\b\d{3}[\s-]\d{3}[\s-]\d{4}\b"
    ]
    for pattern in patterns:
        result = re.search(pattern, text)
        if result:
            return result.group(0)
    return "Not found"


def extract_name(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    ignored_words = ["resume", "curriculum vitae", "cv", "profile", "contact",
                     "objective", "summary", "email", "phone", "address"]
    for line in lines[:15]:
        clean_line = re.sub(r"[^A-Za-z\s.'-]", "", line).strip()
        lower_line = clean_line.lower()
        if not clean_line:
            continue
        if any(word in lower_line for word in ignored_words):
            continue
        words = clean_line.split()
        if 2 <= len(words) <= 4:
            if all(re.match(r"^[A-Za-z.'-]+$", word) for word in words):
                return clean_line
    return "Name not found"


# =========================================================
# EDUCATION  (FIXED: whole-word matching; bare "be"/"me" no longer match normal words)
# =========================================================

def extract_education(text):
    education_keywords = [
        "b.tech", "btech", "b.e", "bachelor of engineering", "bachelor of technology",
        "m.tech", "mtech", "m.e", "master of engineering", "master of technology",
        "b.sc", "bsc", "m.sc", "msc", "bca", "mca", "mba", "phd", "diploma", "12th", "10th"
    ]
    found = []
    text_lower = text.lower()
    for keyword in education_keywords:
        if re.search(r"(?<![a-z0-9])" + re.escape(keyword) + r"(?![a-z0-9])", text_lower):
            found.append(keyword.upper())
    # "BE" / "ME" only when written in capitals, so the English words are ignored
    if re.search(r"(?<![A-Za-z])BE(?![A-Za-z])", text):
        found.append("BE")
    if re.search(r"(?<![A-Za-z])ME(?![A-Za-z])", text):
        found.append("ME")
    return list(dict.fromkeys(found))


# =========================================================
# EXPERIENCE  (FIXED: the loose "N years" pattern matched unrelated text)
# =========================================================

def extract_experience(text):
    patterns = [
        r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:\w+\s){0,2}experience",
        r"experience\s*(?:of|:)?\s*(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)"
    ]
    for pattern in patterns:
        result = re.search(pattern, text, re.IGNORECASE)
        if result:
            return result.group(1) + " years"
    return "Not specified"


# =========================================================
# SCORE / STATUS  (unchanged)
# =========================================================

def calculate_score(skills, education, experience):
    skill_score = min(len(skills) * 8, 60)
    education_score = 20 if education else 0
    experience_score = 0
    if experience != "Not specified":
        match = re.search(r"(\d+(?:\.\d+)?)", experience)
        if match:
            years = float(match.group(1))
            if years >= 5:
                experience_score = 20
            elif years >= 3:
                experience_score = 15
            elif years >= 1:
                experience_score = 10
            else:
                experience_score = 5
    return min(skill_score + education_score + experience_score, 100)


def get_status(score):
    if score >= 70:
        return "Shortlisted"
    elif score >= 40:
        return "Review"
    return "Needs Improvement"


# =========================================================
# HELPERS
# =========================================================

def to_list(value):
    """MySQL stores skills/education as text. Accepts 'A, B' or a JSON list."""
    if not value:
        return []
    value = value.strip()
    if value.startswith("["):
        try:
            return [str(v) for v in json.loads(value)]
        except ValueError:
            pass
    return [v.strip() for v in value.split(",") if v.strip() and v.strip().lower() != "not found"]


def candidate_dict(row):
    return {
        "id": row["id"], "name": row["name"], "email": row["email"], "phone": row["phone"],
        "skills": to_list(row["skills"]), "education": to_list(row["education"]),
        "experience": row["experience"], "score": row["score"], "status": row["status"],
        "filename": row["filename"],
        "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
    }


def get_candidate(candidate_id):
    return db.run("SELECT * FROM candidates WHERE id = %s", (candidate_id,), fetch="one")


def db_error(err):
    print("Database error:", err)
    return jsonify({"success": False, "message": "Database error. Check MySQL is running and .env is correct."}), 500


def valid_file_signature(path, extension):
    with open(path, "rb") as f:
        head = f.read(4)
    return head == b"%PDF" if extension == ".pdf" else head[:2] == b"PK"


# =========================================================
# ROUTES
# =========================================================

@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "success": True,
        "message": "ResumeAI — AI-Powered Resume Screening & Candidate Management System",
        "status": "OK",
        "version": "1.0.0"
    })


@app.route("/upload-resume", methods=["POST"])
@app.route("/upload", methods=["POST"])
def upload_resume():
    file = request.files.get("resume") or request.files.get("file")
    if not file or file.filename == "":
        return jsonify({
            "success": False,
            "message": "No resume file received. Please provide a file with field name 'resume' or 'file'."
        }), 400

    original_filename = file.filename
    extension = os.path.splitext(original_filename)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        return jsonify({"success": False, "message": "Only PDF and DOCX files are supported"}), 400

    # Random temp name (no overwrites, no path tricks). Deleted after extraction.
    file_path = os.path.join(UPLOAD_FOLDER, uuid.uuid4().hex + extension)
    file.save(file_path)

    try:
        if not valid_file_signature(file_path, extension):
            return jsonify({"success": False, "message": "File content does not match its extension."}), 400

        text = extract_pdf_text(file_path) if extension == ".pdf" else extract_docx_text(file_path)
        if not text.strip():
            return jsonify({"success": False,
                            "message": "Could not extract text from this resume. The PDF may be scanned/image-based."}), 400

        name = extract_name(text)
        email = extract_email(text)
        phone = extract_phone(text)
        skills = extract_skills(text)
        education = extract_education(text)
        experience = extract_experience(text)
        score = calculate_score(skills, education, experience)
        status = get_status(score)

        shown_name = os.path.basename(original_filename)[:255]
        candidate_id = db.run(
            "INSERT INTO candidates (name, email, phone, skills, education, experience, score, status, filename, extracted_text) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (name, email, phone, ", ".join(skills), ", ".join(education), experience,
             score, status, shown_name, text), commit=True)

        return jsonify({
            "success": True,
            "message": "Resume uploaded and processed successfully",
            "candidate": {"id": candidate_id, "name": name, "email": email, "phone": phone,
                          "skills": skills, "education": education, "experience": experience,
                          "score": score, "status": status},
            "filename": shown_name,
        })
    except Exception as error:
        print("Upload error:", error)
        return jsonify({"success": False, "message": "Error processing resume", "error": str(error)}), 500
    finally:
        if os.path.exists(file_path):
            os.remove(file_path)


@app.route("/candidates", methods=["GET"])
def list_candidates():
    try:
        search = request.args.get("search", "").strip()
        if search:
            like = f"%{search}%"
            rows = db.run("SELECT * FROM candidates WHERE name LIKE %s OR email LIKE %s OR skills LIKE %s "
                          "OR education LIKE %s ORDER BY score DESC, id DESC", (like,) * 4, fetch="all")
        else:
            rows = db.run("SELECT * FROM candidates ORDER BY score DESC, id DESC", fetch="all")
        return jsonify({"success": True, "candidates": [candidate_dict(r) for r in rows]})
    except Exception as e:
        return db_error(e)


@app.route("/candidate/<int:candidate_id>", methods=["GET"])
def candidate_detail(candidate_id):
    try:
        row = get_candidate(candidate_id)
        if not row:
            return jsonify({"success": False, "message": "Candidate not found"}), 404
        data = candidate_dict(row)
        data["extracted_text"] = (row["extracted_text"] or "")[:5000]
        return jsonify({"success": True, "candidate": data})
    except Exception as e:
        return db_error(e)


@app.route("/candidates/<int:candidate_id>", methods=["DELETE"])
def delete_candidate(candidate_id):
    try:
        db.run("DELETE FROM interview_questions WHERE candidate_id = %s", (candidate_id,), commit=True)
        db.run("DELETE FROM resume_verification WHERE candidate_id = %s", (candidate_id,), commit=True)
        db.run("DELETE FROM candidates WHERE id = %s", (candidate_id,), commit=True)
        return jsonify({"success": True, "message": "Candidate deleted"})
    except Exception as e:
        return db_error(e)


@app.route("/stats", methods=["GET"])
def stats():
    try:
        rows = [candidate_dict(r) for r in db.run("SELECT * FROM candidates ORDER BY id DESC", fetch="all")]
        counts = {"Shortlisted": 0, "Review": 0, "Needs Improvement": 0}
        skill_count = {}
        for c in rows:
            counts[c["status"]] = counts.get(c["status"], 0) + 1
            for s in c["skills"]:
                skill_count[s] = skill_count.get(s, 0) + 1
        top = sorted(skill_count.items(), key=lambda x: -x[1])[:10]
        avg = round(sum(c["score"] for c in rows) / len(rows)) if rows else 0
        top_ranked = sorted(rows, key=lambda c: c["score"], reverse=True)[:5]
        shortlist_rate = round((counts["Shortlisted"] / len(rows) * 100)) if rows else 0

        return jsonify({
            "success": True,
            "total": len(rows),
            "screened": len(rows),
            "shortlisted": counts.get("Shortlisted", 0),
            "review": counts.get("Review", 0),
            "needs_improvement": counts.get("Needs Improvement", 0),
            "shortlist_rate": shortlist_rate,
            "average_score": avg,
            "status_counts": counts,
            "top_skills": [{"skill": k, "count": v} for k, v in top],
            "recent": rows[:5],
            "top_ranked": top_ranked
        })
    except Exception as e:
        return db_error(e)


@app.route("/match-jobs", methods=["POST"])
def match_jobs():
    data = request.get_json(silent=True) or {}
    jd = (data.get("job_description") or "").strip()
    if len(jd) < 20:
        return jsonify({"success": False, "message": "Please paste a job description (at least a few lines)."}), 400
    jd_skills = extract_skills(jd)
    if not jd_skills:
        return jsonify({"success": False, "message": "No known skills were found in this job description."}), 400
    try:
        rows = [candidate_dict(r) for r in db.run("SELECT * FROM candidates", fetch="all")]
    except Exception as e:
        return db_error(e)

    results = []
    for c in rows:
        have = {s.lower() for s in c["skills"]}
        matched = [s for s in jd_skills if s.lower() in have]
        missing = [s for s in jd_skills if s.lower() not in have]
        pct = round(len(matched) / len(jd_skills) * 100)
        final = round(pct * 0.7 + c["score"] * 0.3)
        results.append({"id": c["id"], "name": c["name"], "email": c["email"], "score": c["score"],
                        "status": c["status"], "matched_skills": matched, "missing_skills": missing,
                        "match_percent": pct, "final_score": final})
    results.sort(key=lambda r: r["final_score"], reverse=True)
    return jsonify({"success": True, "job_role": guess_job_role(jd), "required_skills": jd_skills, "results": results})


# ---------- NEW: Interview questions ----------

@app.route("/generate-interview-questions", methods=["POST"])
def generate_interview_questions():
    data = request.get_json(silent=True) or {}
    cid = data.get("candidate_id")
    jd = (data.get("job_description") or "").strip()[:5000]
    if not cid:
        return jsonify({"success": False, "message": "candidate_id is required"}), 400
    try:
        row = get_candidate(int(cid))
        if not row:
            return jsonify({"success": False, "message": "Candidate not found"}), 404
        cand = candidate_dict(row)
        questions, source = generate_questions(cand, row["extracted_text"] or "", jd, extract_skills(jd))
        role = guess_job_role(jd)
        db.run("DELETE FROM interview_questions WHERE candidate_id = %s", (cand["id"],), commit=True)
        db.run("INSERT INTO interview_questions (candidate_id, job_description, job_role, source, questions) "
               "VALUES (%s,%s,%s,%s,%s)", (cand["id"], jd, role, source, json.dumps(questions)), commit=True)
        return jsonify({"success": True, "candidate": cand["name"], "job_role": role,
                        "source": source, "questions": questions})
    except Exception as e:
        print("Interview error:", e)
        return jsonify({"success": False, "message": "Could not generate questions."}), 500


@app.route("/candidate/<int:candidate_id>/interview-questions", methods=["GET"])
def saved_questions(candidate_id):
    try:
        row = db.run("SELECT * FROM interview_questions WHERE candidate_id = %s ORDER BY id DESC LIMIT 1",
                     (candidate_id,), fetch="one")
        if not row:
            return jsonify({"success": False, "message": "No saved questions"}), 404
        return jsonify({"success": True, "job_role": row["job_role"], "source": row["source"],
                        "job_description": row["job_description"], "questions": json.loads(row["questions"])})
    except Exception as e:
        return db_error(e)


# ---------- NEW: Resume consistency check ----------

@app.route("/check-resume-consistency", methods=["POST"])
def check_consistency():
    data = request.get_json(silent=True) or {}
    cid = data.get("candidate_id")
    if not cid:
        return jsonify({"success": False, "message": "candidate_id is required"}), 400
    try:
        row = get_candidate(int(cid))
        if not row:
            return jsonify({"success": False, "message": "Candidate not found"}), 404
        result = analyze_resume(row["extracted_text"] or "", to_list(row["skills"]))
        db.run("DELETE FROM resume_verification WHERE candidate_id = %s", (row["id"],), commit=True)
        db.run("INSERT INTO resume_verification (candidate_id, overall_status, risk_score, findings) "
               "VALUES (%s,%s,%s,%s)", (row["id"], result["status"], result["risk_score"],
                                        json.dumps({"findings": result["findings"], "timeline": result["timeline"]})),
               commit=True)
        return jsonify({"success": True, **result})
    except Exception as e:
        print("Consistency error:", e)
        return jsonify({"success": False, "message": "Could not check the resume."}), 500


@app.route("/candidate/<int:candidate_id>/verification", methods=["GET"])
def saved_verification(candidate_id):
    try:
        row = db.run("SELECT * FROM resume_verification WHERE candidate_id = %s ORDER BY id DESC LIMIT 1",
                     (candidate_id,), fetch="one")
        if not row:
            return jsonify({"success": False, "message": "No saved verification"}), 404
        stored = json.loads(row["findings"])
        return jsonify({"success": True, "status": row["overall_status"], "risk_score": row["risk_score"],
                        "findings": stored["findings"], "timeline": stored["timeline"]})
    except Exception as e:
        return db_error(e)


# =========================================================
# RUN BACKEND
# =========================================================

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    print("\n==========================================")
    print("       AI RESUME SCREENING BACKEND")
    print("==========================================")
    print(f"Server URL: http://127.0.0.1:{port}\n")
    app.run(host="0.0.0.0" if os.getenv("PORT") else "127.0.0.1", port=port,
            debug=os.getenv("FLASK_DEBUG", "1") == "1")
