import React, { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:5000";

/* =========================================================
   API HELPERS
   ========================================================= */

async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, options);
  } catch {
    throw new Error(
      `Cannot connect to backend at ${API_URL}. Please ensure the Flask server is running.`
    );
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON response
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Server error (status ${response.status})`);
  }

  return data;
}

const postJson = (path, body) =>
  apiRequest(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/* =========================================================
   SAMPLE JOB DESCRIPTIONS FOR ONE-CLICK TESTING
   ========================================================= */

const SAMPLE_JDS = [
  {
    title: "Python & ML Engineer",
    text: "Machine Learning Engineer. Requirements: Python, Machine Learning, Deep Learning, TensorFlow, PyTorch, Scikit-learn, SQL, Docker, Git. Responsible for building and deploying AI predictive models.",
  },
  {
    title: "Full-Stack Developer",
    text: "Full-Stack Web Developer. Requirements: JavaScript, React, Node.js, HTML, CSS, REST API, MySQL, Git, GitHub. Responsible for building responsive web apps and robust RESTful backends.",
  },
  {
    title: "Data Analyst",
    text: "Data Analyst. Requirements: Python, SQL, Excel, Power BI, Tableau, Pandas, NumPy, Data Analytics. Responsible for data modeling, dashboard creation, and business intelligence reporting.",
  },
];

/* =========================================================
   MAIN APP COMPONENT
   ========================================================= */

export default function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [candidates, setCandidates] = useState([]);
  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [backendError, setBackendError] = useState("");

  // Upload state
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [latestUploaded, setLatestUploaded] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  // Search & filter state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // Job Matching state
  const [jobDescription, setJobDescription] = useState("");
  const [matching, setMatching] = useState(false);
  const [matchResult, setMatchResult] = useState(null);
  const [matchError, setMatchError] = useState("");

  // AI Interview Questions page state
  const [iqCandidateId, setIqCandidateId] = useState("");
  const [iqJobText, setIqJobText] = useState("");
  const [iqData, setIqData] = useState(null);
  const [iqLoading, setIqLoading] = useState(false);
  const [iqError, setIqError] = useState("");
  const [iqCopied, setIqCopied] = useState(false);

  // Resume Verification page state
  const [rvCandidateId, setRvCandidateId] = useState("");
  const [rvData, setRvData] = useState(null);
  const [rvLoading, setRvLoading] = useState(false);
  const [rvError, setRvError] = useState("");

  // Modal state
  const [viewCandidate, setViewCandidate] = useState(null);

  const fileInputRef = useRef(null);

  /* ---------------------------------------------------------
     FETCH DATA FROM BACKEND / MYSQL
     --------------------------------------------------------- */

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await apiRequest("/stats");
      setStats(data);
      setBackendError("");
    } catch (err) {
      setBackendError(err.message);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadCandidates = useCallback(async () => {
    setLoadingCandidates(true);
    try {
      const data = await apiRequest("/candidates");
      setCandidates(data.candidates || []);
      setBackendError("");
    } catch (err) {
      setBackendError(err.message);
    } finally {
      setLoadingCandidates(false);
    }
  }, []);

  const refreshAll = useCallback(() => {
    loadStats();
    loadCandidates();
  }, [loadStats, loadCandidates]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Set default selected candidate for IQ & RV when candidates load
  useEffect(() => {
    if (candidates.length > 0) {
      if (!iqCandidateId) setIqCandidateId(String(candidates[0].id));
      if (!rvCandidateId) setRvCandidateId(String(candidates[0].id));
    }
  }, [candidates, iqCandidateId, rvCandidateId]);

  /* ---------------------------------------------------------
     UPLOAD HANDLERS
     --------------------------------------------------------- */

  const handleFile = (file) => {
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "docx"].includes(ext)) {
      setUploadError("Only PDF (.pdf) and Word (.docx) files are supported.");
      setSelectedFile(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("File size exceeds 5 MB limit.");
      setSelectedFile(null);
      return;
    }
    setUploadError("");
    setUploadMessage("");
    setLatestUploaded(null);
    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const uploadResume = async () => {
    if (!selectedFile) {
      setUploadError("Please choose a resume file first.");
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadMessage("");

    const formData = new FormData();
    formData.append("resume", selectedFile);
    formData.append("file", selectedFile);

    try {
      // Support backward compatibility (try /upload, falls back to /upload-resume)
      const data = await apiRequest("/upload", {
        method: "POST",
        body: formData,
      });

      setUploadMessage(data.message || "Resume uploaded and screened successfully!");
      setLatestUploaded(data.candidate);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      refreshAll();
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  /* ---------------------------------------------------------
     DELETE CANDIDATE HANDLER
     --------------------------------------------------------- */

  const handleDeleteCandidate = async (candidate) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete candidate "${candidate.name}"? This removes their resume, verification, and interview questions from the MySQL database.`
    );
    if (!confirmDelete) return;

    try {
      await apiRequest(`/candidates/${candidate.id}`, { method: "DELETE" });
      if (viewCandidate?.id === candidate.id) setViewCandidate(null);
      refreshAll();
    } catch (err) {
      alert(`Could not delete candidate: ${err.message}`);
    }
  };

  /* ---------------------------------------------------------
     JOB MATCHING HANDLER
     --------------------------------------------------------- */

  const handleMatchJobs = async () => {
    if (!jobDescription.trim() || jobDescription.trim().length < 20) {
      setMatchError("Please enter a job description of at least 20 characters.");
      return;
    }

    setMatching(true);
    setMatchError("");
    setMatchResult(null);

    try {
      const data = await postJson("/match-jobs", {
        job_description: jobDescription.trim(),
      });
      setMatchResult(data);
    } catch (err) {
      setMatchError(err.message);
    } finally {
      setMatching(false);
    }
  };

  /* ---------------------------------------------------------
     AI INTERVIEW QUESTIONS HANDLERS
     --------------------------------------------------------- */

  const loadSavedInterviewQuestions = useCallback(async (candidateId) => {
    if (!candidateId) return;
    setIqLoading(true);
    setIqError("");
    try {
      const saved = await apiRequest(`/candidate/${candidateId}/interview-questions`);
      setIqData(saved);
      if (saved.job_description) setIqJobText(saved.job_description);
    } catch {
      // Not yet generated
      setIqData(null);
    } finally {
      setIqLoading(false);
    }
  }, []);

  const handleGenerateQuestions = async () => {
    if (!iqCandidateId) {
      setIqError("Please select a candidate first.");
      return;
    }

    setIqLoading(true);
    setIqError("");

    try {
      const result = await postJson("/generate-interview-questions", {
        candidate_id: Number(iqCandidateId),
        job_description: iqJobText.trim(),
      });
      setIqData(result);
    } catch (err) {
      setIqError(err.message);
    } finally {
      setIqLoading(false);
    }
  };

  const copyInterviewQuestions = () => {
    if (!iqData?.questions) return;
    const cand = candidates.find((c) => String(c.id) === String(iqCandidateId));
    let text = `Candidate: ${cand?.name || "Candidate"}\nRole: ${iqData.job_role || "Target Role"}\nSource: ${iqData.source}\n\n`;

    const labels = {
      technical: "1. Technical Questions",
      project: "2. Project Questions",
      experience: "3. Experience Questions",
      hr: "4. HR & Culture Questions",
      job_specific: "5. Job-Specific Questions",
    };

    Object.entries(labels).forEach(([key, title]) => {
      const qs = iqData.questions[key];
      if (qs && qs.length > 0) {
        text += `${title}:\n` + qs.map((q, i) => `  ${i + 1}. ${q}`).join("\n") + "\n\n";
      }
    });

    navigator.clipboard.writeText(text).then(() => {
      setIqCopied(true);
      setTimeout(() => setIqCopied(false), 2000);
    });
  };

  /* ---------------------------------------------------------
     RESUME VERIFICATION HANDLERS
     --------------------------------------------------------- */

  const loadSavedVerification = useCallback(async (candidateId) => {
    if (!candidateId) return;
    setRvLoading(true);
    setRvError("");
    try {
      const saved = await apiRequest(`/candidate/${candidateId}/verification`);
      setRvData(saved);
    } catch {
      setRvData(null);
    } finally {
      setRvLoading(false);
    }
  }, []);

  const handleRunVerification = async () => {
    if (!rvCandidateId) {
      setRvError("Please select a candidate first.");
      return;
    }

    setRvLoading(true);
    setRvError("");

    try {
      const result = await postJson("/check-resume-consistency", {
        candidate_id: Number(rvCandidateId),
      });
      setRvData(result);
    } catch (err) {
      setRvError(err.message);
    } finally {
      setRvLoading(false);
    }
  };

  /* ---------------------------------------------------------
     NAV SHORTCUTS (from Candidate Cards)
     --------------------------------------------------------- */

  const openInterviewQuestionsFor = (candidate) => {
    setIqCandidateId(String(candidate.id));
    loadSavedInterviewQuestions(candidate.id);
    setActivePage("AI Interview Questions");
  };

  const openVerificationFor = (candidate) => {
    setRvCandidateId(String(candidate.id));
    loadSavedVerification(candidate.id);
    setActivePage("Resume Verification");
  };

  /* ---------------------------------------------------------
     FILTERED CANDIDATES
     --------------------------------------------------------- */

  const filteredCandidates = candidates.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch =
      c.name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.filename?.toLowerCase().includes(q) ||
      c.skills?.some((s) => s.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (statusFilter === "Shortlisted") return c.status === "Shortlisted";
    if (statusFilter === "Review") return c.status === "Review";
    if (statusFilter === "Needs Improvement") return c.status === "Needs Improvement";
    return true;
  });

  const shortlistedList = candidates.filter((c) => c.status === "Shortlisted");

  /* =========================================================
     PAGE RENDERERS
     ========================================================= */

  /* 1. DASHBOARD */
  const renderDashboard = () => {
    const totalCount = stats?.total ?? candidates.length;
    const shortlistedCount = stats?.shortlisted ?? shortlistedList.length;
    const reviewCount = stats?.review ?? candidates.filter((c) => c.status === "Review").length;
    const needsImprovementCount =
      stats?.needs_improvement ?? candidates.filter((c) => c.status === "Needs Improvement").length;
    const avgScore = stats?.average_score ?? 0;
    const shortlistRate = stats?.shortlist_rate ?? (totalCount ? Math.round((shortlistedCount / totalCount) * 100) : 0);
    const topSkills = stats?.top_skills || [];
    const recentCandidates = stats?.recent || candidates.slice(0, 5);

    return (
      <>
        <div className="topbar">
          <div>
            <h1>Dashboard</h1>
            <p>AI-powered candidate screening and candidate management</p>
          </div>
          <div className="profile">
            <div className="avatar">AI</div>
            <div>
              <strong>Recruiter Admin</strong>
              <span>MySQL 8.0 Connected</span>
            </div>
          </div>
        </div>

        {backendError && (
          <div className="error-message">
            <span>{backendError}</span>
            <button className="small-btn" onClick={refreshAll}>
              Retry Connection
            </button>
          </div>
        )}

        {/* 4 Statistics Cards */}
        <div className="stats">
          <div className="stat-card">
            <span>Total Resumes</span>
            <strong>{totalCount}</strong>
            <small className="primary">Database records</small>
          </div>

          <div className="stat-card">
            <span>Shortlisted</span>
            <strong>{shortlistedCount}</strong>
            <small className="good">Score ≥ 70%</small>
          </div>

          <div className="stat-card">
            <span>Under Review</span>
            <strong>{reviewCount}</strong>
            <small className="review">Score 40–69%</small>
          </div>

          <div className="stat-card">
            <span>Needs Improvement</span>
            <strong>{needsImprovementCount}</strong>
            <small className="danger">Score &lt; 40%</small>
          </div>
        </div>

        {/* 2-Column Dashboard Grid */}
        <div className="dashboard-grid">
          {/* Recent Candidates */}
          <div className="card large">
            <div className="card-header">
              <div>
                <h2>Recent Candidates</h2>
                <p className="card-desc">Latest processed resumes from MySQL</p>
              </div>
              <button
                className="primary-btn"
                onClick={() => setActivePage("Upload Resume")}
              >
                + Upload Resume
              </button>
            </div>

            {loadingCandidates ? (
              <div className="empty-state">
                <p>Loading candidate records from MySQL...</p>
              </div>
            ) : recentCandidates.length === 0 ? (
              <div className="empty-state">
                <h3>No resumes uploaded yet</h3>
                <p>Upload a PDF or DOCX resume to start automated screening.</p>
              </div>
            ) : (
              recentCandidates.map((c) => (
                <CandidateRow
                  key={c.id}
                  candidate={c}
                  onView={setViewCandidate}
                  onInterview={openInterviewQuestionsFor}
                  onVerify={openVerificationFor}
                />
              ))
            )}
          </div>

          {/* Right Column: Screening Analytics & Skill Distribution */}
          <div>
            {/* Screening Analytics */}
            <div className="card">
              <h2>Screening Analytics</h2>
              <p className="card-desc">Current selection conversion</p>

              <div className="match-circle">
                <strong>{shortlistRate}%</strong>
                <span>Shortlist Rate</span>
              </div>

              <div className="progress-row">
                <span>Average Screening Score</span>
                <strong>{avgScore}%</strong>
              </div>
              <div className="progress">
                <div style={{ width: `${Math.min(avgScore, 100)}%` }} />
              </div>

              <div className="progress-row" style={{ marginTop: "14px" }}>
                <span>Shortlist Conversion</span>
                <strong>
                  {shortlistedCount} of {totalCount}
                </strong>
              </div>
              <div className="progress">
                <div style={{ width: `${shortlistRate}%` }} />
              </div>
            </div>

            {/* Top Detected Skills */}
            <div className="card">
              <h2>Skill Distribution</h2>
              <p className="card-desc">Most prevalent skills across resumes</p>

              {topSkills.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                  No skills detected yet. Upload resumes to see skill analytics.
                </p>
              ) : (
                topSkills.slice(0, 6).map((item) => {
                  const maxCount = topSkills[0]?.count || 1;
                  const pct = Math.round((item.count / maxCount) * 100);
                  return (
                    <div className="skill-bar-row" key={item.skill}>
                      <span className="skill-bar-name" title={item.skill}>
                        {item.skill}
                      </span>
                      <div className="skill-bar-bg">
                        <div
                          className="skill-bar-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="skill-bar-count">{item.count}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </>
    );
  };

  /* 2. UPLOAD RESUME */
  const renderUpload = () => {
    return (
      <>
        <div className="topbar">
          <div>
            <h1>Upload Resume</h1>
            <p>Upload PDF or DOCX resumes for automated extraction, scoring, and storage</p>
          </div>
        </div>

        <div className="card upload-card">
          <div
            className={`upload-box ${isDragging ? "dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="upload-icon">↑</div>
            <h3>Drop your resume here</h3>
            <p>or click to browse from your computer</p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx"
              style={{ display: "none" }}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            <button
              type="button"
              className="primary-btn"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              Choose Resume File
            </button>

            {selectedFile && (
              <div>
                <span className="selected-file-badge">
                  📄 {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                </span>
              </div>
            )}

            <div style={{ marginTop: "14px" }}>
              <button
                type="button"
                className="primary-btn"
                disabled={!selectedFile || uploading}
                onClick={(e) => {
                  e.stopPropagation();
                  uploadResume();
                }}
              >
                {uploading ? "Screening Resume & Saving..." : "Upload & Screen Resume"}
              </button>
            </div>

            <small style={{ display: "block", marginTop: "16px", color: "var(--text-muted)" }}>
              Supported file formats: PDF (.pdf) and Microsoft Word (.docx) • Max size: 5 MB
            </small>
          </div>

          {uploadMessage && <div className="success-message">{uploadMessage}</div>}
          {uploadError && <div className="error-message">{uploadError}</div>}

          {latestUploaded && (
            <div className="card" style={{ marginTop: "20px", background: "#f8fafc" }}>
              <h3>Processed Candidate Details</h3>
              <div className="candidate-meta" style={{ marginTop: "8px", fontSize: "13.5px" }}>
                <span><strong>Name:</strong> {latestUploaded.name}</span>
                <span><strong>Email:</strong> {latestUploaded.email}</span>
                <span><strong>Phone:</strong> {latestUploaded.phone}</span>
                <span><strong>Score:</strong> {latestUploaded.score}%</span>
                <span><strong>Status:</strong> {latestUploaded.status}</span>
              </div>
              <div style={{ marginTop: "12px", display: "flex", gap: "10px" }}>
                <button
                  className="small-btn primary"
                  onClick={() => openInterviewQuestionsFor(latestUploaded)}
                >
                  Generate Interview Questions
                </button>
                <button
                  className="small-btn"
                  onClick={() => openVerificationFor(latestUploaded)}
                >
                  Verify Resume Consistency
                </button>
                <button
                  className="small-btn"
                  onClick={() => setActivePage("Candidates")}
                >
                  View in Candidate List
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  /* 3. CANDIDATES */
  const renderCandidates = () => {
    return (
      <>
        <div className="topbar">
          <div>
            <h1>Candidates</h1>
            <p>Search, inspect, and manage screened candidates stored in MySQL</p>
          </div>
          <button
            className="primary-btn"
            onClick={() => setActivePage("Upload Resume")}
          >
            + Upload Resume
          </button>
        </div>

        {/* Search Bar */}
        <div className="search-container">
          <input
            className="search-box"
            type="text"
            placeholder="Search candidates by name, email, phone, filename, or skills..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Filter Pills */}
        <div className="filter-pills">
          {["All", "Shortlisted", "Review", "Needs Improvement"].map((f) => (
            <button
              key={f}
              className={`filter-pill ${statusFilter === f ? "active" : ""}`}
              onClick={() => setStatusFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        {/* Candidates List */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2>Screened Candidates</h2>
              <p className="card-desc">
                Showing {filteredCandidates.length} of {candidates.length} total candidates
              </p>
            </div>
          </div>

          {loadingCandidates ? (
            <div className="empty-state">
              <p>Loading candidates from MySQL database...</p>
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="empty-state">
              <h3>
                {candidates.length === 0
                  ? "No resumes uploaded yet"
                  : "No candidates matching your search/filter"}
              </h3>
              <p>
                {candidates.length === 0
                  ? "Upload a resume to begin AI screening."
                  : "Try clearing search keywords or changing the status filter."}
              </p>
            </div>
          ) : (
            filteredCandidates.map((c) => (
              <CandidateRow
                key={c.id}
                candidate={c}
                detailed
                onView={setViewCandidate}
                onInterview={openInterviewQuestionsFor}
                onVerify={openVerificationFor}
                onDelete={handleDeleteCandidate}
              />
            ))
          )}
        </div>
      </>
    );
  };

  /* 4. JOB MATCHING */
  const renderJobMatching = () => {
    return (
      <>
        <div className="topbar">
          <div>
            <h1>Job Matching</h1>
            <p>Match uploaded candidates against specific job descriptions and rank them</p>
          </div>
        </div>

        <div className="card">
          <h2>Target Job Requirements</h2>
          <p className="card-desc">
            Paste a job description or click a sample preset. Skills are extracted and matched automatically.
          </p>

          <div className="sample-prompts">
            <span>Presets:</span>
            {SAMPLE_JDS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                className="sample-chip"
                onClick={() => setJobDescription(preset.text)}
              >
                + {preset.title}
              </button>
            ))}
          </div>

          <textarea
            className="job-input"
            placeholder="Paste complete job description or role requirements here (e.g. Python, SQL, Machine Learning, Docker, Git)..."
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
          />

          <button
            className="primary-btn"
            onClick={handleMatchJobs}
            disabled={matching || jobDescription.trim().length < 20}
          >
            {matching ? "Matching & Ranking Candidates..." : "Match Candidates"}
          </button>

          {matchError && <div className="error-message">{matchError}</div>}
        </div>

        {matchResult && (
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Ranked Match Results: {matchResult.job_role}</h2>
                <p className="card-desc">
                  Detected {matchResult.required_skills?.length || 0} required skills:{" "}
                  <strong>{matchResult.required_skills?.join(", ") || "None"}</strong>
                </p>
              </div>
            </div>

            {matchResult.results.length === 0 ? (
              <div className="empty-state">
                <p>No candidates available in database to match against.</p>
              </div>
            ) : (
              matchResult.results.map((item, idx) => (
                <div className="candidate" key={item.id}>
                  <div className="candidate-avatar">{idx + 1}</div>
                  <div className="candidate-info">
                    <strong>{item.name}</strong>
                    <div style={{ marginTop: "4px" }}>
                      <span style={{ color: "var(--good)", fontWeight: 600 }}>
                        Matched Skills ({item.matched_skills.length}):
                      </span>{" "}
                      <span>
                        {item.matched_skills.length > 0
                          ? item.matched_skills.join(" • ")
                          : "None"}
                      </span>
                    </div>
                    {item.missing_skills.length > 0 && (
                      <div style={{ marginTop: "2px" }}>
                        <span style={{ color: "var(--review)", fontWeight: 600 }}>
                          Missing Skills ({item.missing_skills.length}):
                        </span>{" "}
                        <span>{item.missing_skills.join(" • ")}</span>
                      </div>
                    )}
                    <div style={{ marginTop: "4px", fontSize: "12px", color: "var(--text-muted)" }}>
                      Skill Match: <strong>{item.match_percent}%</strong> • Resume Score:{" "}
                      <strong>{item.score}%</strong>
                    </div>
                  </div>

                  <div className="score">
                    <div>{item.final_score}%</div>
                    <small style={{ fontSize: "10px", color: "var(--text-muted)", display: "block" }}>
                      Match Score
                    </small>
                  </div>

                  <div className="candidate-actions">
                    <button
                      className="small-btn primary"
                      onClick={() => {
                        const cand = candidates.find((c) => c.id === item.id);
                        if (cand) setViewCandidate(cand);
                      }}
                    >
                      View Profile
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </>
    );
  };

  /* 5. SHORTLISTED */
  const renderShortlisted = () => {
    return (
      <>
        <div className="topbar">
          <div>
            <h1>Shortlisted Candidates</h1>
            <p>Candidates scoring 70% or higher during screening</p>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2>High-Rank Candidates (Score ≥ 70%)</h2>
              <p className="card-desc">{shortlistedList.length} candidate(s) meet shortlisting criteria</p>
            </div>
          </div>

          {shortlistedList.length === 0 ? (
            <div className="empty-state">
              <h3>No shortlisted candidates yet</h3>
              <p>Uploaded resumes with a screening score of 70% or higher will appear here.</p>
            </div>
          ) : (
            shortlistedList.map((c) => (
              <CandidateRow
                key={c.id}
                candidate={c}
                detailed
                onView={setViewCandidate}
                onInterview={openInterviewQuestionsFor}
                onVerify={openVerificationFor}
                onDelete={handleDeleteCandidate}
              />
            ))
          )}
        </div>
      </>
    );
  };

  /* 6. AI INTERVIEW QUESTIONS (TOP-LEVEL PAGE) */
  const renderInterviewQuestionsPage = () => {
    const selectedCandidate = candidates.find((c) => String(c.id) === String(iqCandidateId));

    return (
      <>
        <div className="topbar">
          <div>
            <h1>AI Interview Questions</h1>
            <p>Generate targeted technical, behavioral, and job-specific interview questions</p>
          </div>
        </div>

        <div className="card">
          {/* Candidate Selector */}
          <div className="select-row">
            <label htmlFor="iq-select">Select Candidate:</label>
            <select
              id="iq-select"
              className="candidate-select"
              value={iqCandidateId}
              onChange={(e) => {
                setIqCandidateId(e.target.value);
                loadSavedInterviewQuestions(Number(e.target.value));
              }}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.score}% • {c.status})
                </option>
              ))}
            </select>
          </div>

          {selectedCandidate && (
            <div style={{ background: "#f8fafc", padding: "14px 18px", borderRadius: "8px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{selectedCandidate.name}</strong>
                <span className={`status ${selectedCandidate.status === "Needs Improvement" ? "low" : selectedCandidate.status !== "Shortlisted" ? "review" : ""}`}>
                  {selectedCandidate.status} ({selectedCandidate.score}%)
                </span>
              </div>
              <div style={{ marginTop: "6px", fontSize: "13px", color: "var(--text-muted)" }}>
                Experience: {selectedCandidate.experience || "Not specified"} • Skills:{" "}
                {selectedCandidate.skills?.join(", ") || "None"}
              </div>
            </div>
          )}

          {/* Job Description (Optional) */}
          <p style={{ fontSize: "13px", color: "var(--text-muted)", marginBottom: "6px" }}>
            Optional: Add target job role or description to generate role-aligned questions:
          </p>
          <textarea
            className="job-input small"
            placeholder="e.g. Senior Backend Engineer specializing in Python, MySQL, and Docker..."
            value={iqJobText}
            onChange={(e) => setIqJobText(e.target.value)}
          />

          <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
            <button
              className="primary-btn"
              onClick={handleGenerateQuestions}
              disabled={iqLoading || !iqCandidateId}
            >
              {iqLoading
                ? "Generating Questions..."
                : iqData
                ? "Regenerate Questions"
                : "Generate Questions"}
            </button>

            {iqData && (
              <button className="small-btn" onClick={copyInterviewQuestions}>
                {iqCopied ? "✓ Copied to Clipboard!" : "Copy All Questions"}
              </button>
            )}
          </div>

          {iqError && <div className="error-message">{iqError}</div>}
        </div>

        {/* Questions Display */}
        {iqData && (
          <div className="card questions-box">
            <div className="card-header">
              <div>
                <h2>Generated Interview Questions</h2>
                <p className="card-desc">
                  Candidate: <strong>{selectedCandidate?.name}</strong> • Role:{" "}
                  <strong>{iqData.job_role}</strong>
                  <span
                    className={`badge-source ${
                      iqData.source === "openai" ? "ai" : "rule"
                    }`}
                  >
                    {iqData.source === "openai"
                      ? "AI (OpenAI)"
                      : "Screening Knowledge Engine"}
                  </span>
                </p>
              </div>
            </div>

            {QUESTION_GROUPS.map(([key, title]) => {
              const list = iqData.questions?.[key] || [];
              if (list.length === 0) return null;
              return (
                <div className="question-category" key={key}>
                  <h4>{title}</h4>
                  <ol>
                    {list.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  };

  /* 7. RESUME VERIFICATION (TOP-LEVEL PAGE) */
  const renderVerificationPage = () => {
    const selectedCandidate = candidates.find((c) => String(c.id) === String(rvCandidateId));

    return (
      <>
        <div className="topbar">
          <div>
            <h1>Resume Verification</h1>
            <p>Automated consistency analysis, timeline validation, and credential cross-checks</p>
          </div>
        </div>

        <div className="card">
          {/* Candidate Selector */}
          <div className="select-row">
            <label htmlFor="rv-select">Select Candidate:</label>
            <select
              id="rv-select"
              className="candidate-select"
              value={rvCandidateId}
              onChange={(e) => {
                setRvCandidateId(e.target.value);
                loadSavedVerification(Number(e.target.value));
              }}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.score}% • {c.status})
                </option>
              ))}
            </select>
          </div>

          {selectedCandidate && (
            <div style={{ background: "#f8fafc", padding: "14px 18px", borderRadius: "8px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{selectedCandidate.name}</strong>
                <span className="small-btn">{selectedCandidate.filename}</span>
              </div>
              <div style={{ marginTop: "6px", fontSize: "13px", color: "var(--text-muted)" }}>
                Email: {selectedCandidate.email} • Phone: {selectedCandidate.phone} • Education:{" "}
                {selectedCandidate.education?.join(", ") || "None"}
              </div>
            </div>
          )}

          <button
            className="primary-btn"
            onClick={handleRunVerification}
            disabled={rvLoading || !rvCandidateId}
          >
            {rvLoading ? "Analyzing Consistency..." : "Run Resume Verification Analysis"}
          </button>

          {rvError && <div className="error-message">{rvError}</div>}
        </div>

        {/* Verification Report Display */}
        {rvData && (
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Verification Analysis Report</h2>
                <p className="card-desc">Candidate: {selectedCandidate?.name}</p>
              </div>
            </div>

            <div
              className={`verify-summary ${
                rvData.risk_score >= 90
                  ? "good"
                  : rvData.risk_score >= 60
                  ? "mid"
                  : "low"
              }`}
            >
              <div>
                <span>Overall Status</span>
                <strong>{rvData.status}</strong>
              </div>
              <div>
                <span>Consistency Score</span>
                <strong>{rvData.risk_score} / 100</strong>
              </div>
            </div>

            <h3 style={{ fontSize: "16px", marginBottom: "12px" }}>Detailed Checks</h3>
            {rvData.findings?.map((f, i) => (
              <div className={`finding ${f.level}`} key={i}>
                <div className="finding-icon">
                  {f.level === "ok" ? "✓" : f.level === "warn" ? "⚠" : "i"}
                </div>
                <div>
                  <strong>{f.check}</strong>
                  <p>{f.message}</p>
                </div>
              </div>
            ))}

            {rvData.timeline?.length > 0 && (
              <div style={{ marginTop: "20px" }}>
                <h3 style={{ fontSize: "16px", marginBottom: "8px" }}>Detected Career Timeline</h3>
                <ol className="timeline-list">
                  {rvData.timeline.map((item, idx) => (
                    <li key={idx}>
                      <strong>{item.type}:</strong> {item.period}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <p className="disclaimer">{rvData.disclaimer}</p>
          </div>
        )}
      </>
    );
  };

  /* =========================================================
     APP ROOT RENDER
     ========================================================= */

  return (
    <div className="app">
      {/* SIDEBAR NAVIGATION */}
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon">AI</div>
          <div>
            <h2>ResumeAI</h2>
            <span>Recruitment Suite</span>
          </div>
        </div>

        <nav>
          {[
            { name: "Dashboard", icon: "📊" },
            { name: "Upload Resume", icon: "📤" },
            { name: "Candidates", icon: "👥" },
            { name: "Job Matching", icon: "🎯" },
            { name: "Shortlisted", icon: "⭐" },
            { name: "AI Interview Questions", icon: "💬" },
            { name: "Resume Verification", icon: "🛡️" },
          ].map((item) => (
            <button
              key={item.name}
              className={`nav-item ${activePage === item.name ? "active" : ""}`}
              onClick={() => {
                setActivePage(item.name);
                if (item.name === "AI Interview Questions" && iqCandidateId) {
                  loadSavedInterviewQuestions(Number(iqCandidateId));
                }
                if (item.name === "Resume Verification" && rvCandidateId) {
                  loadSavedVerification(Number(rvCandidateId));
                }
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.name}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <p>ResumeAI Platform</p>
          <small>MySQL 8.0 • Flask • React</small>
          <div className="db-pill">
            <span className="db-dot" />
            <span>Database Online</span>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="main">
        {activePage === "Dashboard" && renderDashboard()}
        {activePage === "Upload Resume" && renderUpload()}
        {activePage === "Candidates" && renderCandidates()}
        {activePage === "Job Matching" && renderJobMatching()}
        {activePage === "Shortlisted" && renderShortlisted()}
        {activePage === "AI Interview Questions" && renderInterviewQuestionsPage()}
        {activePage === "Resume Verification" && renderVerificationPage()}
      </main>

      {/* CANDIDATE DETAILS MODAL */}
      {viewCandidate && (
        <CandidateModal
          candidate={viewCandidate}
          onClose={() => setViewCandidate(null)}
          onDelete={handleDeleteCandidate}
        />
      )}
    </div>
  );
}

/* =========================================================
   CANDIDATE ROW COMPONENT
   ========================================================= */

function CandidateRow({
  candidate,
  detailed = false,
  onView,
  onInterview,
  onVerify,
  onDelete,
}) {
  const initial =
    candidate.name && candidate.name !== "Name not found"
      ? candidate.name.charAt(0).toUpperCase()
      : "?";

  return (
    <div className="candidate">
      <div className="candidate-avatar">{initial}</div>

      <div className="candidate-info">
        <strong>{candidate.name}</strong>

        <div className="skills-preview">
          {candidate.skills && candidate.skills.length > 0 ? (
            candidate.skills.slice(0, 5).map((skill) => (
              <span className="skill-tag" key={skill}>
                {skill}
              </span>
            ))
          ) : (
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              No skills detected
            </span>
          )}
          {candidate.skills && candidate.skills.length > 5 && (
            <span className="skill-tag accent">+{candidate.skills.length - 5}</span>
          )}
        </div>

        {detailed && (
          <div className="candidate-meta">
            <span>📧 {candidate.email}</span>
            <span>📱 {candidate.phone}</span>
            <span>📄 {candidate.filename}</span>
          </div>
        )}
      </div>

      <div className="score">
        <div>{candidate.score}%</div>
        <small style={{ fontSize: "10px", color: "var(--text-muted)" }}>Score</small>
      </div>

      <div
        className={`status ${
          candidate.status === "Needs Improvement"
            ? "low"
            : candidate.status !== "Shortlisted"
            ? "review"
            : ""
        }`}
      >
        {candidate.status}
      </div>

      <div className="candidate-actions">
        {onView && (
          <button className="small-btn" onClick={() => onView(candidate)}>
            View
          </button>
        )}
        {onInterview && (
          <button
            className="small-btn primary"
            title="Generate Interview Questions"
            onClick={() => onInterview(candidate)}
          >
            Questions
          </button>
        )}
        {onVerify && (
          <button
            className="small-btn"
            title="Verify Resume"
            onClick={() => onVerify(candidate)}
          >
            Verify
          </button>
        )}
        {onDelete && (
          <button
            className="small-btn danger"
            title="Delete Candidate"
            onClick={() => onDelete(candidate)}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   CANDIDATE DETAILS MODAL COMPONENT
   ========================================================= */

const QUESTION_GROUPS = [
  ["technical", "1. Technical Questions"],
  ["project", "2. Project Questions"],
  ["experience", "3. Experience Questions"],
  ["hr", "4. HR & Culture Questions"],
  ["job_specific", "5. Job-Specific Questions"],
];

function CandidateModal({ candidate, onClose, onDelete }) {
  const [tab, setTab] = useState("Overview");

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{candidate.name}</h2>
            <span>
              Score: <strong>{candidate.score}%</strong> • Status:{" "}
              <strong>{candidate.status}</strong>
            </span>
          </div>
          <button className="small-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <div className="modal-tabs">
          {["Overview", "Resume Verification", "Interview Questions"].map((t) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {tab === "Overview" && (
            <div>
              <div className="info-grid">
                <div>
                  <span>Full Name</span>
                  <strong>{candidate.name}</strong>
                </div>
                <div>
                  <span>Email Address</span>
                  <strong>{candidate.email}</strong>
                </div>
                <div>
                  <span>Phone Number</span>
                  <strong>{candidate.phone}</strong>
                </div>
                <div>
                  <span>Experience</span>
                  <strong>{candidate.experience}</strong>
                </div>
                <div>
                  <span>Education</span>
                  <strong>{candidate.education?.join(", ") || "Not detected"}</strong>
                </div>
                <div>
                  <span>Resume Filename</span>
                  <strong>{candidate.filename}</strong>
                </div>
              </div>

              <h4 className="modal-subtitle">Detected Skills ({candidate.skills?.length || 0})</h4>
              <div className="skill-tags">
                {candidate.skills?.length > 0 ? (
                  candidate.skills.map((s) => <span key={s}>{s}</span>)
                ) : (
                  <em>No skills detected in resume.</em>
                )}
              </div>

              {onDelete && (
                <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
                  <button
                    className="small-btn danger"
                    onClick={() => {
                      onDelete(candidate);
                      onClose();
                    }}
                  >
                    Delete Candidate from Database
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === "Resume Verification" && (
            <ModalVerificationTab candidateId={candidate.id} />
          )}

          {tab === "Interview Questions" && (
            <ModalInterviewQuestionsTab candidate={candidate} />
          )}
        </div>
      </div>
    </div>
  );
}

function ModalVerificationTab({ candidateId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const runCheck = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await postJson("/check-resume-consistency", { candidate_id: candidateId });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => {
    runCheck();
  }, [runCheck]);

  if (loading) return <p style={{ color: "var(--text-muted)" }}>Analyzing resume consistency...</p>;
  if (error) return <div className="error-message">{error}</div>;
  if (!data) return null;

  return (
    <div>
      <div
        className={`verify-summary ${
          data.risk_score >= 90 ? "good" : data.risk_score >= 60 ? "mid" : "low"
        }`}
      >
        <div>
          <span>Status</span>
          <strong>{data.status}</strong>
        </div>
        <div>
          <span>Consistency Score</span>
          <strong>{data.risk_score}/100</strong>
        </div>
      </div>

      <h4 style={{ fontSize: "14px", margin: "14px 0 10px" }}>Verification Findings</h4>
      {data.findings?.map((f, i) => (
        <div className={`finding ${f.level}`} key={i}>
          <div className="finding-icon">
            {f.level === "ok" ? "✓" : f.level === "warn" ? "⚠" : "i"}
          </div>
          <div>
            <strong>{f.check}</strong>
            <p>{f.message}</p>
          </div>
        </div>
      ))}

      {data.timeline?.length > 0 && (
        <div style={{ marginTop: "14px" }}>
          <strong>Detected Timeline:</strong>
          <ol className="timeline-list">
            {data.timeline.map((item, idx) => (
              <li key={idx}>
                {item.type}: {item.period}
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="disclaimer">{data.disclaimer}</p>
    </div>
  );
}

function ModalInterviewQuestionsTab({ candidate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [jobText, setJobText] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiRequest(`/candidate/${candidate.id}/interview-questions`)
      .then((saved) => {
        setData(saved);
        if (saved.job_description) setJobText(saved.job_description);
      })
      .catch(() => {});
  }, [candidate.id]);

  const generate = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await postJson("/generate-interview-questions", {
        candidate_id: candidate.id,
        job_description: jobText.trim(),
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const copyQuestions = () => {
    if (!data?.questions) return;
    let text = `Candidate: ${candidate.name}\nRole: ${data.job_role || "Target Role"}\n\n`;
    QUESTION_GROUPS.forEach(([key, title]) => {
      const qs = data.questions[key];
      if (qs && qs.length > 0) {
        text += `${title}:\n` + qs.map((q, i) => `  ${i + 1}. ${q}`).join("\n") + "\n\n";
      }
    });

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div>
      <textarea
        className="job-input small"
        placeholder="Optional: target job description for customized questions..."
        value={jobText}
        onChange={(e) => setJobText(e.target.value)}
      />

      <div style={{ display: "flex", gap: "10px", margin: "10px 0" }}>
        <button className="primary-btn" onClick={generate} disabled={loading}>
          {loading ? "Generating..." : data ? "Regenerate Questions" : "Generate Questions"}
        </button>
        {data && (
          <button className="small-btn" onClick={copyQuestions}>
            {copied ? "✓ Copied!" : "Copy Questions"}
          </button>
        )}
      </div>

      {error && <div className="error-message">{error}</div>}

      {data && (
        <div style={{ marginTop: "14px" }}>
          {QUESTION_GROUPS.map(([key, title]) => {
            const list = data.questions?.[key] || [];
            if (list.length === 0) return null;
            return (
              <div key={key} style={{ marginBottom: "16px" }}>
                <h4 style={{ fontSize: "14px", marginBottom: "6px" }}>{title}</h4>
                <ol style={{ paddingLeft: "20px", fontSize: "13px" }}>
                  {list.map((q, idx) => (
                    <li key={idx} style={{ marginBottom: "4px" }}>
                      {q}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
