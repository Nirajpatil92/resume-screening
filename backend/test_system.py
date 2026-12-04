"""
ResumeAI End-to-End System Integration Test
Verifies all backend endpoints, MySQL 8.0 database persistence,
resume parsing, job matching, interview generation, and verification.
"""
import io
import os
import sys
import new

def run_tests():
    print("=" * 60)
    print("RESUMEAI END-TO-END INTEGRATION TEST SUITE")
    print("=" * 60)

    client = new.app.test_client()
    passed = 0
    total = 0

    def assert_test(name, condition, details=""):
        nonlocal passed, total
        total += 1
        if condition:
            passed += 1
            print(f"[PASS] {name}")
        else:
            print(f"[FAIL] {name}: {details}")

    # 1. Health check
    res = client.get("/")
    assert_test("Health Check GET /", res.status_code == 200 and res.get_json().get("success") is True)

    # 2. Get initial stats
    res = client.get("/stats")
    stats = res.get_json()
    assert_test("Get Stats GET /stats", res.status_code == 200 and "total" in stats and "status_counts" in stats)

    # 3. Get candidates list
    res = client.get("/candidates")
    candidates_data = res.get_json()
    assert_test("List Candidates GET /candidates", res.status_code == 200 and "candidates" in candidates_data)

    # 4. Upload resume PDF via /upload
    sample_pdf_path = r"C:\Users\Niraj Patil\resume screening project\uploads\Sydney-Resume-Template-Modern.pdf"
    if not os.path.exists(sample_pdf_path):
        sample_pdf_path = r"C:\Users\Niraj Patil\resume screening project\uploads\Amsterdam-Modern-Resume-Template.pdf"

    with open(sample_pdf_path, "rb") as f:
        pdf_bytes = f.read()

    res = client.post(
        "/upload",
        data={"file": (io.BytesIO(pdf_bytes), os.path.basename(sample_pdf_path))},
        content_type="multipart/form-data"
    )
    upload_res = res.get_json()
    assert_test("Upload Resume POST /upload", res.status_code == 200 and upload_res.get("success") is True)
    uploaded_cand_id = upload_res.get("candidate", {}).get("id")
    print(f"       Uploaded candidate id: {uploaded_cand_id}, name: {upload_res.get('candidate', {}).get('name')}")

    # 5. Candidate details
    if uploaded_cand_id:
        res = client.get(f"/candidate/{uploaded_cand_id}")
        assert_test(f"Get Candidate Details GET /candidate/{uploaded_cand_id}", res.status_code == 200 and res.get_json().get("success") is True)

        # 6. Job Matching
        jd = "Software Engineer with experience in Python, MySQL, Git, Docker, and REST API."
        res = client.post("/match-jobs", json={"job_description": jd})
        match_data = res.get_json()
        assert_test("Job Matching POST /match-jobs", res.status_code == 200 and len(match_data.get("results", [])) > 0)
        print(f"       Detected JD skills: {match_data.get('required_skills')}")

        # 7. Generate Interview Questions
        res = client.post("/generate-interview-questions", json={
            "candidate_id": uploaded_cand_id,
            "job_description": jd
        })
        iq_data = res.get_json()
        assert_test(
            "Generate Interview Questions POST /generate-interview-questions",
            res.status_code == 200 and "questions" in iq_data and len(iq_data["questions"]) >= 5
        )
        print(f"       Questions source: {iq_data.get('source')}, categories: {list(iq_data.get('questions', {}).keys())}")

        # 8. Retrieve saved Interview Questions from DB
        res = client.get(f"/candidate/{uploaded_cand_id}/interview-questions")
        saved_iq = res.get_json()
        assert_test(
            f"Retrieve Saved Interview Questions GET /candidate/{uploaded_cand_id}/interview-questions",
            res.status_code == 200 and saved_iq.get("success") is True
        )

        # 9. Resume Consistency / Verification Check
        res = client.post("/check-resume-consistency", json={"candidate_id": uploaded_cand_id})
        rv_data = res.get_json()
        assert_test(
            "Check Resume Consistency POST /check-resume-consistency",
            res.status_code == 200 and "risk_score" in rv_data and "findings" in rv_data
        )
        print(f"       Consistency status: {rv_data.get('status')}, score: {rv_data.get('risk_score')}/100")

        # 10. Retrieve saved Verification Report from DB
        res = client.get(f"/candidate/{uploaded_cand_id}/verification")
        saved_rv = res.get_json()
        assert_test(
            f"Retrieve Saved Verification GET /candidate/{uploaded_cand_id}/verification",
            res.status_code == 200 and saved_rv.get("success") is True
        )

        # 11. Delete candidate (cleanup test record)
        res = client.delete(f"/candidates/{uploaded_cand_id}")
        del_res = res.get_json()
        assert_test(
            f"Delete Candidate DELETE /candidates/{uploaded_cand_id}",
            res.status_code == 200 and del_res.get("success") is True
        )

        # 12. Verify deleted from DB
        res = client.get(f"/candidate/{uploaded_cand_id}")
        assert_test("Verify Candidate Deleted GET /candidate/<id> -> 404", res.status_code == 404)

    # 13. Verify original candidate Esther Scott still exists
    res = client.get("/candidate/1")
    assert_test("Preserve Original Candidate 1 (Esther Scott)", res.status_code == 200 and res.get_json().get("candidate", {}).get("name") == "Esther Scott")

    print("=" * 60)
    print(f"RESULTS: {passed}/{total} tests passed ({passed/total*100:.1f}%)")
    print("=" * 60)
    return passed == total

if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)
