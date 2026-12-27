import json
import os
import requests
from bs4 import BeautifulSoup
from datetime import datetime, timezone, timedelta


def fetch_timetable():

    load_dotenv()
    username = os.getenv("KAYA_USERNAME")
    password = os.getenv("KAYA_PASSWORD")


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
            "course": button.get("data-course"),
            "course_name": button.get("data-course-name"),
            "faculty": button.get("data-faculty"),
            "day": button.get("data-day"),
            "time": button.get("data-time"),
            "room": button.get("data-room"),
            "type": button.get("data-type")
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
        "classes": timetable
    }

    # Write to a temporary file first
    temp_file = "timetable.tmp"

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
    print("Last updated:", last_updated)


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
