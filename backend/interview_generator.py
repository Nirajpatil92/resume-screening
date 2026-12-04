"""Interview question generator: OpenAI when a key exists, template fallback otherwise."""
import json
import os
import re
from consistency_checker import split_sections

CATEGORIES = ["technical", "project", "experience", "hr", "job_specific"]


def _titles(block, limit):
    out = []
    for line in block.splitlines():
        s = line.strip()
        if 5 <= len(s) <= 80 and not re.match(r"^[•\-\*●▪◦]", s) and not s.endswith("."):
            out.append(re.sub(r"\s+", " ", s))
        if len(out) >= limit:
            break
    return out


def guess_job_role(jd):
    for line in (jd or "").splitlines():
        s = line.strip()
        if s:
            return s[:60] if len(s) <= 60 else "the advertised role"
    return "Not specified"


def template_questions(candidate, text, jd, jd_skills):
    secs = split_sections(text)
    skills = candidate.get("skills", [])
    projects = _titles(secs.get("projects", ""), 3)
    jobs = _titles(secs.get("experience", ""), 2)
    role = guess_job_role(jd)

    t_forms = ["How have you used {s} in a real project, and what problem did it solve?",
               "What are the common pitfalls when working with {s}, and how do you avoid them?",
               "Explain a core concept of {s} as if to a teammate who is new to it.",
               "How would you debug or optimise something that is slow or failing in {s}?",
               "How do you test or validate your work when using {s}?"]
    technical = [t_forms[i % 5].format(s=s) for i, s in enumerate(skills[:5])] or \
        ["Which technical skills are you strongest in, and why?", "Describe a technical problem you solved recently."]

    p_forms = ["Walk us through \"{p}\". What was your specific contribution?",
               "In \"{p}\", why did you choose that technology stack, and what alternatives did you consider?",
               "What was the hardest challenge in \"{p}\", and how would you improve it today?"]
    project = [p_forms[i % 3].format(p=p) for i, p in enumerate(projects)] or \
        ["Explain your most important project and your contribution.",
         "What challenges did you face in it and how did you solve them?",
         "How would you improve that project?"]

    experience = [f"Tell us about your role in \"{j}\" and what you achieved." for j in jobs] + \
        ["Describe a difficult situation during an internship, job or project and how you handled it."]
    experience = experience[:3]

    hr = ["Tell me about yourself.", f"Why are you interested in {'this role' if role in ('Not specified', 'the advertised role') else role}?",
          "What are your strengths and areas you want to improve?", "Why should we hire you?"]

    have = {s.lower() for s in skills}
    missing = [s for s in jd_skills if s.lower() not in have]
    job_specific = [f"The role needs {s}. How would you get productive in it quickly?" for s in missing[:2]]
    job_specific += [f"This role uses {s}. Describe your closest experience with it." for s in jd_skills if s.lower() in have][:2]
    job_specific = job_specific or ["What interests you most about this job description?",
                                    "Which responsibilities in the job description fit your experience best?"]
    return {"technical": technical, "project": project, "experience": experience,
            "hr": hr, "job_specific": job_specific}


def _openai_questions(candidate, text, jd):
    from openai import OpenAI
    client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    prompt = (
        "You are an experienced technical recruiter. Create personalised interview questions as JSON with keys "
        "technical (5), project (3), experience (2-3), hr (4), job_specific (2-3); each value is a list of strings. "
        "Base them only on the data below. Do not invent projects or employers.\n\n"
        f"Candidate: {candidate.get('name')}\nSkills: {', '.join(candidate.get('skills', []))}\n"
        f"Education: {', '.join(candidate.get('education', []))}\nExperience: {candidate.get('experience')}\n"
        f"Screening score: {candidate.get('score')} ({candidate.get('status')})\n\n"
        f"Job description:\n{(jd or 'Not provided')[:3000]}\n\nResume text:\n{text[:6000]}"
    )
    resp = client.chat.completions.create(
        model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        response_format={"type": "json_object"},
        messages=[{"role": "user", "content": prompt}],
        temperature=0.7, timeout=40)
    data = json.loads(resp.choices[0].message.content)
    out = {k: [str(q) for q in data.get(k, [])][:6] for k in CATEGORIES}
    if not any(out.values()):
        raise ValueError("Empty AI response")
    return out


def generate_questions(candidate, text, jd, jd_skills):
    """Returns (questions, source)."""
    if os.getenv("OPENAI_API_KEY"):
        try:
            return _openai_questions(candidate, text, jd), "openai"
        except Exception as err:
            print("OpenAI failed, using templates:", err)
    return template_questions(candidate, text, jd, jd_skills), "template"
