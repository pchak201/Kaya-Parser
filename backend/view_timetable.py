import json
from datetime import datetime

# Load the saved timetable
with open("timetable.json", "r", encoding="utf-8") as json_timetable:
    timetable_data = json.load(json_timetable)

# Extract the timestamp and class list
last_updated = datetime.fromisoformat(timetable_data["last_updated"])
loaded_timetable = timetable_data["classes"]

# Ask which day's timetable to display
search_day = input("Which day's timetable would you like to see? ").strip()

# Filter classes by day
day_classes = [
    entry for entry in loaded_timetable
    if entry["day"].lower() == search_day.lower()
]

# Display the selected day's timetable
if day_classes:
    print(f"\n{'=' * 45}")
    print(f"  {search_day.upper()} TIMETABLE")
    print(f"{'=' * 45}")

    for entry in day_classes:
        print(f"\n{entry['time']}")
        print(f"Course:  {entry['course_name']}")
        print(f"Faculty: {entry['faculty']}")
        print(f"Room:    {entry['room']}")
        print(f"Type:    {entry['type']}")
        print("-" * 45)

else:
    print(f"\nNo classes found for {search_day}.")

# Display when the timetable was last updated
print("\nLast updated:", last_updated.strftime("%d %b %Y, %I:%M %p IST"))
