from bs4 import BeautifulSoup

# Read our HTML file
with open("timetable.html", "r", encoding="utf-8") as file:
    html = file.read()

# Convert HTML (file object's name is html) into something Python can navigate
parsed_html = BeautifulSoup(html, "html.parser")

# Find timetable buttons
buttons = parsed_html.find_all(
    "button",
    attrs={"data-dashboard-tt-chip": True}
)

# Extract information from each button
for button in buttons:
    timetable_entry = {
        "course": button.get("data-course"),
        "course_name": button.get("data-course-name"),
        "faculty": button.get("data-faculty"),
        "day": button.get("data-day"),
        "time": button.get("data-time"),
        "room": button.get("data-room"),
        "type": button.get("data-type")
    }

# print(timetable_entry)
for key in timetable_entry :
    print(key, " : " , timetable_entry.get(key))