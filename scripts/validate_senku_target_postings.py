
from pathlib import Path
import pandas as pd

PATH = Path(
    "data/processed/senku_target_role_audit/matched_target_postings.csv"
)

CHUNK_SIZE = 10000

total_rows = 0
missing_links = 0
missing_titles = 0
duplicate_links = 0
families = {}
levels = {}
seen_links = set()

for chunk in pd.read_csv(
    PATH,
    chunksize=CHUNK_SIZE,
    dtype="string",
    low_memory=False,
):
    total_rows += len(chunk)

    missing_links += chunk["job_link"].isna().sum()
    missing_titles += chunk["job_title"].isna().sum()

    duplicate_links += chunk["job_link"].duplicated().sum()

    # Also detect duplicate links across different chunks.
    for link in chunk["job_link"].dropna():
        if link in seen_links:
            duplicate_links += 1
        else:
            seen_links.add(link)

    families.update(
        chunk["family"].value_counts().to_dict()
    )
    levels.update(
        chunk["job_level"].fillna("<NULL>").value_counts().to_dict()
    )

print("\n=== POSTING FILE VALIDATION ===")
print("Total rows:", f"{total_rows:,}")
print("Missing job_link:", f"{missing_links:,}")
print("Missing job_title:", f"{missing_titles:,}")
print("Duplicate job_link occurrences:", f"{duplicate_links:,}")

print("\n=== FAMILY COUNTS ===")
for key, value in sorted(families.items()):
    print(f"{key}: {value:,}")

print("\n=== JOB LEVEL COUNTS ===")
for key, value in sorted(levels.items()):
    print(f"{key}: {value:,}")

print("\n=== VALIDATION STATUS ===")
if missing_links == 0 and missing_titles == 0 and duplicate_links == 0:
    print("PASS: no missing keys, missing titles, or duplicate job links.")
else:
    print("REVIEW REQUIRED: inspect the data-quality issues above.")
