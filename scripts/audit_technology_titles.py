
from pathlib import Path
import pandas as pd

INPUT = Path("data/raw/linkedin_2024/linkedin_job_postings.csv")
OUTPUT_DIR = Path("data/processed/linkedin_2024_audit")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Deliberately specific patterns.
# Do not add a generic "engineer" or "engineering" pattern.
TITLE_FAMILIES = {
    "AI_ML": [
        r"\b(ai|artificial intelligence|machine learning|ml engineer)\b",
        r"\bdeep learning\b",
        r"\bnlp\b",
        r"\bcomputer vision\b",
        r"\bdata scientist\b",
        r"\bresearch scientist\b",
    ],
    "DATA": [
        r"\bdata engineer\b",
        r"\banalytics engineer\b",
        r"\bdata analyst\b",
        r"\bbusiness intelligence\b",
        r"\bbi developer\b",
        r"\banalytics developer\b",
        r"\bdata architect\b",
    ],
    "SOFTWARE": [
        r"\bsoftware engineer\b",
        r"\bsoftware developer\b",
        r"\bsoftware architect\b",
        r"\bapplication developer\b",
        r"\bapplication engineer\b",
        r"\bbackend developer\b",
        r"\bback[- ]end developer\b",
        r"\bfrontend developer\b",
        r"\bfront[- ]end developer\b",
        r"\bfull[- ]stack developer\b",
        r"\bfull[- ]stack engineer\b",
        r"\bweb developer\b",
        r"\bmobile developer\b",
        r"\bios developer\b",
        r"\bandroid developer\b",
        r"\bprogrammer\b",
    ],
    "CLOUD_DEVOPS": [
        r"\bdevops\b",
        r"\bsite reliability engineer\b",
        r"\bsre\b",
        r"\bcloud engineer\b",
        r"\bcloud architect\b",
        r"\bplatform engineer\b",
        r"\binfrastructure engineer\b",
        r"\bcloud developer\b",
        r"\bbuild and release engineer\b",
        r"\brelease engineer\b",
    ],
    "CYBERSECURITY": [
        r"\bcyber ?security\b",
        r"\binformation security\b",
        r"\bsecurity engineer\b",
        r"\bsecurity analyst\b",
        r"\bpenetration tester\b",
        r"\bsecurity architect\b",
        r"\bsoc analyst\b",
        r"\bapplication security\b",
    ],
    "NETWORK_IT": [
        r"\bnetwork engineer\b",
        r"\bnetwork administrator\b",
        r"\bsystems administrator\b",
        r"\bsystem administrator\b",
        r"\bit infrastructure\b",
        r"\bit engineer\b",
        r"\binfrastructure administrator\b",
    ],
    "DATABASE": [
        r"\bdatabase administrator\b",
        r"\bdatabase engineer\b",
        r"\bdatabase developer\b",
        r"\bdba\b",
        r"\bsql developer\b",
    ],
    "QA_TESTING": [
        r"\bqa engineer\b",
        r"\bquality assurance engineer\b",
        r"\bsoftware tester\b",
        r"\btest engineer\b",
        r"\bautomation tester\b",
        r"\btest automation\b",
        r"\bqa analyst\b",
    ],
    "ARCHITECTURE": [
        r"\bsolutions architect\b",
        r"\bsolution architect\b",
        r"\btechnical architect\b",
        r"\benterprise architect\b",
        r"\bsoftware architect\b",
    ],
}

# Compile the family patterns once.
compiled = {
    family: [pd.Series([pattern]).iloc[0] for pattern in patterns]
    for family, patterns in TITLE_FAMILIES.items()
}

def classify_title(title):
    if pd.isna(title):
        return None

    title = str(title).lower()

    # A title can match multiple families. We assign the first match
    # according to the order in TITLE_FAMILIES.
    for family, patterns in TITLE_FAMILIES.items():
        for pattern in patterns:
            import re
            if re.search(pattern, title):
                return family

    return None


counts = {}
matched_titles = []
unmatched_titles = []

for chunk in pd.read_csv(
    INPUT,
    usecols=["job_title"],
    chunksize=50000,
    dtype={"job_title": "string"},
    low_memory=False,
):
    titles = chunk["job_title"].dropna().str.strip()
    titles = titles[titles != ""]

    for title, count in titles.value_counts().items():
        family = classify_title(title)
        destination = matched_titles if family else unmatched_titles
        destination.append({
            "job_title": title,
            "count": int(count),
            "family": family,
        })

    print(f"Processed title rows: {sum(counts.values()) + len(titles):,}")

matched_df = pd.DataFrame(matched_titles)
unmatched_df = pd.DataFrame(unmatched_titles)

if not matched_df.empty:
    matched_df = (
        matched_df.groupby(["job_title", "family"], as_index=False)["count"]
        .sum()
        .sort_values("count", ascending=False)
    )

if not unmatched_df.empty:
    unmatched_df = (
        unmatched_df.groupby("job_title", as_index=False)["count"]
        .sum()
        .sort_values("count", ascending=False)
    )

matched_df.to_csv(OUTPUT_DIR / "matched_technology_titles.csv", index=False)
unmatched_df.head(200).to_csv(
    OUTPUT_DIR / "top_unmatched_titles.csv", index=False
)

print("\n=== MATCHED TECHNOLOGY TITLES BY FAMILY ===")
if not matched_df.empty:
    print(matched_df.groupby("family")["count"].sum().sort_values(
        ascending=False
    ).to_string())

print("\n=== TOTALS ===")
print("Matched distinct titles:", matched_df["job_title"].nunique())
print("Unmatched distinct titles:", unmatched_df["job_title"].nunique())
print("Matched job-title rows:", int(matched_df["count"].sum()))
print("Unmatched job-title rows:", int(unmatched_df["count"].sum()))

print("\nAudit files saved to:", OUTPUT_DIR)
