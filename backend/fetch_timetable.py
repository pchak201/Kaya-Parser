import json
import os
import re
import requests
from dotenv import load_dotenv
from bs4 import BeautifulSoup
from datetime import datetime, timezone, timedelta


def parse_support_staff(raw_json):
    if not raw_json or not raw_json.strip().startswith("["):
        return []

    try:
        items = json.loads(raw_json)
    except json.JSONDecodeError:
        return []

    staff_list = []
    for staff in items:
        raw_name = staff.get("name") or ""
        clean_name = re.sub(r"\s+", " ", raw_name).strip()
        staff_list.append({
            "role": staff.get("role_label") or "",
            "name": clean_name,
            "code": staff.get("code") or "",
            "mobile": staff.get("mobile") or "",
            "group": staff.get("responsibility_label") or "",
        })
    return staff_list


def parse_student_profile(dashboard_html):
    profile = {
        "student_name": "",
        "email": "",
        "roll_number": "",
        "section": "",
        "semester": "",
        "academic_session": "",
        "year": "",
        "term": "",
        "timetable_published": "",
    }

    # Parse name, email, and roll number from the user dropdown header
    user_header_p = dashboard_html.select_one(".user-header p")
    if user_header_p:
        raw_lines = [
            re.sub(r"\s+", " ", line).strip()
            for line in user_header_p.get_text("\n").splitlines()
            if line.strip()
        ]
        if raw_lines:
            profile["student_name"] = raw_lines[0]
        for line in raw_lines[1:]:
            if "@" in line:
                profile["email"] = line
            roll_match = re.search(r"Roll:\s*(\S+)", line, re.IGNORECASE)
            if roll_match:
                profile["roll_number"] = roll_match.group(1).strip()

    if not profile["roll_number"]:
        toggle_span = dashboard_html.select_one(".user-menu .dropdown-toggle span")
        if toggle_span:
            profile["roll_number"] = toggle_span.get_text(strip=True)

    # Parse Current Section and Semester from summary cards
    page_text = dashboard_html.get_text("\n")
    section_match = re.search(r"Current:\s*([A-Z0-9-]+)", page_text, re.IGNORECASE)
    if section_match:
        profile["section"] = section_match.group(1).strip()

    semester_match = re.search(r"Semester:\s*(\d+)", page_text, re.IGNORECASE)
    if semester_match:
        profile["semester"] = semester_match.group(1).strip()

    # Parse Academic Session (e.g. "2027 Spring")
    session_match = re.search(r"(\d{4}\s+(?:Spring|Autumn|Summer|Winter))", page_text, re.IGNORECASE)
    if session_match:
        session_str = re.sub(r"\s+", " ", session_match.group(1)).strip()
        profile["academic_session"] = session_str
        parts = session_str.split(" ", 1)
        if len(parts) == 2:
            profile["year"] = parts[0]
            profile["term"] = parts[1]

    # Parse timetable published timestamp
    pub_match = re.search(r"Published\s+([0-9]{1,2}\s+[A-Za-z]+,\s+[0-9]{1,2}:[0-9]{2}\s*[AP]M)", page_text, re.IGNORECASE)
    if pub_match:
        profile["timetable_published"] = re.sub(r"\s+", " ", pub_match.group(1)).strip()

    return profile


def parse_holidays(dashboard_html):
    """Find holiday JSON embedded in dashboard scripts when Kaya exposes it."""
    holidays = []
    for script in dashboard_html.find_all("script"):
        text = script.string or script.get_text()
        if "holiday" not in text.lower():
            continue
        for match in re.finditer(r"(?:holidays|holiday_list)\s*=\s*(\[[\s\S]*?\])", text, re.IGNORECASE):
            try:
                value = json.loads(match.group(1))
            except json.JSONDecodeError:
                continue
            if isinstance(value, list):
                holidays.extend(item for item in value if isinstance(item, dict))
    return holidays


def fetch_timetable(username=None, password=None, write_file=True):

    load_dotenv()
    username = username or os.getenv("KAYA_USERNAME")
    password = password or os.getenv("KAYA_PASSWORD")

    if not username or not password:
        raise RuntimeError("Kaya username and password are required.")

    session = requests.Session()
    login_url = "https://kaya.cse.kiit.ac.in/login/"

    # Fetch the login page
    response = session.get(login_url, timeout=20)
    response.raise_for_status()

    parsed_html = BeautifulSoup(response.text, "html.parser")

    # Extract the CSRF token
    csrf_input = parsed_html.find(
        "input",
        attrs={"name": "csrfmiddlewaretoken"}
    )

    if csrf_input is None:
        raise RuntimeError("Could not find the CSRF token.")

    csrf_token = csrf_input.get("value")

    # Prepare login form data
    login_data = {
        "csrfmiddlewaretoken": csrf_token,
        "username": username,
        "password": password
    }

    # Submit login form
    login_response = session.post(
        login_url,
        data=login_data,
        headers={"Referer": login_url},
        timeout=20
    )

    login_response.raise_for_status()

    # Check whether login succeeded
    if "/dashboard/student/" not in login_response.url:
        raise RuntimeError("Login failed. Check your credentials.")

    print("Successfully logged in!")

    # Parse dashboard HTML
    dashboard_html = BeautifulSoup(login_response.text, "html.parser")
    profile = parse_student_profile(dashboard_html)
    holidays = parse_holidays(dashboard_html)

    buttons = dashboard_html.find_all(
        "button",
        attrs={"data-dashboard-tt-chip": True}
    )

    if not buttons:
        raise RuntimeError("No timetable entries found.")

    # Extract timetable information
    timetable = []

    for button in buttons:
        entry = {
            "course": button.get("data-course") or "",
            "course_name": button.get("data-course-name") or "",
            "section": button.get("data-section-short") or button.get("data-section") or "",
            "faculty": button.get("data-faculty") or "",
            "faculty_code": button.get("data-faculty-code") or "",
            "faculty_mobile": button.get("data-faculty-mobile") or "",
            "day": button.get("data-day") or "",
            "time": button.get("data-time") or "",
            "room": button.get("data-full-room") or button.get("data-room") or "",
            "type": button.get("data-type") or "",
            "support_staff": parse_support_staff(button.get("data-support-staff-json")),
        }

        timetable.append(entry)

    print("Timetable entries found:", len(timetable))

    # Sort classes by starting time
    def get_start_time(entry):
        time_range = entry["time"].split("|", 1)[1].strip()
        start_time = time_range.split("-", 1)[0].strip()

        return datetime.strptime(start_time, "%H:%M").time()

    timetable.sort(key=get_start_time)

    # Record the update time in Indian Standard Time
    india_timezone = timezone(timedelta(hours=5, minutes=30))
    last_updated = datetime.now(india_timezone).isoformat(timespec="seconds")

    timetable_data = {
        "last_updated": last_updated,
        **profile,
        "holidays": holidays,
        "classes": timetable
    }

    # Write to a temporary file first
    temp_file = "timetable.tmp"

    if write_file:
        try:
            with open(temp_file, "w", encoding="utf-8") as json_timetable:
                json.dump(
                    timetable_data,
                    json_timetable,
                    indent=4,
                    ensure_ascii=False
                )

            os.replace(temp_file, "timetable.json")

        except Exception:
            if os.path.exists(temp_file):
                os.remove(temp_file)
            raise

    print("Timetable successfully updated!")
    print("Student:", profile["student_name"], f"({profile['roll_number']})")
    print("Last updated:", last_updated)
    return timetable_data


if __name__ == "__main__":
    try:
        fetch_timetable()

    except requests.exceptions.Timeout:
        print("Error: Kaya took too long to respond. Try again later.")

    except requests.exceptions.ConnectionError:
        print("Error: Could not connect to Kaya. Check your internet connection.")

    except requests.exceptions.HTTPError as error:
        print("Error: Kaya returned an unsuccessful HTTP response.")
        print("Details:", error)

    except requests.exceptions.RequestException as error:
        print("Network error:", error)

    except RuntimeError as error:
        print("Refresh failed:", error)
