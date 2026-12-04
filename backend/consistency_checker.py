"""
Rule-based Resume Inconsistency Checker.
This is a screening aid. It never says a candidate is fraudulent; it only
flags items that may need verification by a human recruiter.
"""
import re
from datetime import datetime

MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}

_DATE = r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+)?(?:19|20)\d{2}"
RANGE_RE = re.compile(
    rf"({_DATE})\s*(?:-|–|—|to)\s*({_DATE}|present|current|till date|ongoing|now)", re.I)
CLAIM_RE = re.compile(r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:\w+\s){0,2}experience", re.I)

HEADINGS = {
    "experience": ["experience", "work experience", "professional experience", "employment",
                   "employment history", "work history", "internship", "internships"],
    "education": ["education", "academic background", "academics", "educational qualification",
                  "educational qualifications"],
    "projects": ["projects", "academic projects", "personal projects", "project work", "key projects"],
    "skills": ["skills", "technical skills", "key skills", "core competencies"],
    "other": ["summary", "objective", "profile", "career objective", "certifications",
              "achievements", "interests", "hobbies", "languages", "references", "declaration"],
}


def _month_index(token, is_end):
    token = token.strip().lower()
    if token in ("present", "current", "till date", "ongoing", "now"):
        now = datetime.now()
        return now.year * 12 + now.month - 1
    year = int(re.search(r"(?:19|20)\d{2}", token).group(0))
    m = re.match(r"[a-z]{3}", token)
    month = MONTHS.get(m.group(0), 12 if is_end else 1) if m else (12 if is_end else 1)
    return year * 12 + month - 1


def split_sections(text):
    sections = {"header": []}
    current = "header"
    for line in text.splitlines():
        clean = re.sub(r"[^a-z ]", "", line.lower()).strip()
        if line.strip() and len(line.strip()) < 40 and clean:
            found = None
            for name, words in HEADINGS.items():
                if clean in words:
                    found = name
                    break
            if found:
                current = found
                sections.setdefault(current, [])
                continue
        sections.setdefault(current, []).append(line)
    return {k: "\n".join(v) for k, v in sections.items()}


def find_ranges(block):
    out = []
    for m in RANGE_RE.finditer(block):
        s, e = _month_index(m.group(1), False), _month_index(m.group(2), True)
        if e >= s:
            out.append({"label": m.group(0).strip(), "start": s, "end": e})
    return out


def _fmt(idx):
    return f"{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][idx % 12]} {idx // 12}"


def _merge_months(ranges):
    total, last_end = 0, None
    for r in sorted(ranges, key=lambda x: x["start"]):
        s, e = r["start"], r["end"]
        if last_end is not None and s <= last_end:
            s = last_end
        if e > s:
            total += e - s
            last_end = e
    return total


def analyze_resume(text, skills=None):
    skills = skills or []
    secs = split_sections(text)
    exp_ranges = find_ranges(secs.get("experience", ""))
    edu_ranges = find_ranges(secs.get("education", ""))
    proj_ranges = find_ranges(secs.get("projects", ""))
    findings = []
    penalty = 0
    now_idx = datetime.now().year * 12 + datetime.now().month - 1

    def add(check, level, message, pts=0):
        nonlocal penalty
        findings.append({"check": check, "level": level, "message": message})
        penalty += pts if level == "warn" else 0

    # CHECK 1: overlapping employment
    overlaps = []
    ordered = sorted(exp_ranges, key=lambda r: r["start"])
    for i in range(len(ordered)):
        for j in range(i + 1, len(ordered)):
            a, b = ordered[i], ordered[j]
            if b["start"] < a["end"] and (min(a["end"], b["end"]) - b["start"]) >= 3:
                overlaps.append(f"{a['label']} and {b['label']}")
    if overlaps:
        add("Employment dates", "warn",
            "Potential inconsistency: employment periods overlap (" + "; ".join(overlaps[:3]) +
            "). Could be part-time or concurrent roles. Verify with the candidate.", 20)
    elif exp_ranges:
        add("Employment dates", "ok", "No overlapping employment periods detected.")
    else:
        add("Employment dates", "info", "No dated employment entries detected, so overlaps could not be checked.")

    # CHECK 2: experience claim vs detected history
    claims = [float(c) for c in CLAIM_RE.findall(text)]
    claimed = max(claims) if claims else None
    detected = round(_merge_months(exp_ranges) / 12, 1) if exp_ranges else 0
    if claimed is not None:
        if not exp_ranges:
            add("Experience claim", "warn",
                f"Candidate claims {claimed:g} years of experience but no dated work history was found. Requires verification.", 15)
        elif claimed - detected >= 2:
            add("Experience claim", "warn",
                f"Potential experience mismatch: {claimed:g} years claimed, about {detected:g} years found in dated history.", 20)
        else:
            add("Experience claim", "ok", f"Claimed experience ({claimed:g} yrs) is broadly in line with dated history (about {detected:g} yrs).")
    else:
        add("Experience claim", "info", "No explicit years-of-experience claim found.")

    # CHECK 3: education timeline
    edu_issues = []
    for r in edu_ranges:
        span = (r["end"] - r["start"]) / 12
        if span < 1.5 or span > 7:
            edu_issues.append(f"{r['label']} spans about {span:.1f} years, which is unusual for a degree")
        if r["end"] > now_idx + 72:
            edu_issues.append(f"{r['label']} ends far in the future")
    if edu_ranges and exp_ranges:
        first_edu = min(r["start"] for r in edu_ranges)
        first_job = min(r["start"] for r in exp_ranges)
        if first_job < first_edu - 12:
            edu_issues.append(f"employment starts ({_fmt(first_job)}) well before education begins ({_fmt(first_edu)})")
    if edu_issues:
        add("Education timeline", "warn", "Suspicious timeline: " + "; ".join(edu_issues[:3]) + ".", 15)
    elif edu_ranges:
        add("Education timeline", "ok", "Education timeline appears consistent.")
    else:
        add("Education timeline", "info", "No dated education entries detected.")

    # CHECK 4: skill claims with no supporting evidence
    evidence = (secs.get("projects", "") + "\n" + secs.get("experience", "")).lower()
    unsupported = [s for s in skills if s.lower() not in evidence]
    if evidence.strip() and len(skills) >= 4 and len(unsupported) / len(skills) > 0.6:
        add("Skill claims", "warn",
            "Skill claim requires verification: little evidence in projects/experience for " +
            ", ".join(unsupported[:5]) + ".", 12)
    elif skills:
        add("Skill claims", "ok", "Skills generally align with projects and experience." if evidence.strip()
            else "Skills listed, but no projects/experience section found to compare against.")
    else:
        add("Skill claims", "info", "No known skills detected to compare.")

    # CHECK 5: duplicate content
    lines = [re.sub(r"\W+", " ", l.lower()).strip() for l in text.splitlines()]
    lines = [l for l in lines if len(l) >= 30]
    dup = {l for l in lines if lines.count(l) > 1}
    labels = [r["label"].lower() for r in exp_ranges]
    dup_ranges = {l for l in labels if labels.count(l) > 1}
    if dup or dup_ranges:
        add("Duplicate content", "warn",
            f"Possible repeated content: {len(dup)} repeated line(s)"
            + (f" and identical employment dates ({', '.join(sorted(dup_ranges))})" if dup_ranges else "")
            + ". Information needs review.", 12)
    else:
        add("Duplicate content", "ok", "No duplicate sections or employment entries detected.")

    # CHECK 6: build a basic timeline
    events = []
    for kind, rs in (("Education", edu_ranges), ("Employment", exp_ranges), ("Project", proj_ranges)):
        for r in rs:
            events.append({"type": kind, "period": r["label"], "start": r["start"]})
    events.sort(key=lambda e: e["start"])
    timeline = [{"type": e["type"], "period": e["period"]} for e in events]
    future = [r["label"] for r in exp_ranges + proj_ranges if r["start"] > now_idx + 1]
    if future:
        add("Timeline", "warn", "Suspicious timeline: entries start in the future (" + ", ".join(future[:2]) + ").", 15)
    elif timeline:
        add("Timeline", "ok", f"Basic timeline built from {len(timeline)} dated entries with no contradictions found.")
    else:
        add("Timeline", "info", "Not enough dated entries to build a timeline.")

    score = max(0, 100 - penalty)
    if score >= 90:
        status = "Appears Consistent"
    elif score >= 60:
        status = "Verification Required"
    else:
        status = "Review Recommended"

    return {"status": status, "risk_score": score, "findings": findings, "timeline": timeline,
            "disclaimer": "Automated screening aid only. It is not proof of misrepresentation and must not be the sole reason to reject a candidate."}
