
from pathlib import Path
import pandas as pd

BASE = Path("data/processed")

POSTINGS = BASE / "senku_target_role_audit" / "matched_target_postings.csv"
SKILLS = BASE / "senku_linkedin" / "target_job_skills.csv"
SUMMARIES = BASE / "senku_linkedin" / "target_job_summaries.csv"

def load_links(path):
    df = pd.read_csv(
        path,
        usecols=["job_link"],
        dtype={"job_link": "string"},
    )
    links = set(df["job_link"].dropna())
    return df, links

print("Loading job-link indexes...")

postings_df, posting_links = load_links(POSTINGS)
skills_df, skill_links = load_links(SKILLS)
summaries_df, summary_links = load_links(SUMMARIES)

both = skill_links & summary_links
skills_only = skill_links - summary_links
summaries_only = summary_links - skill_links
neither = posting_links - (skill_links | summary_links)

print("\n=== JOIN COVERAGE ===")
print("Approved postings:", f"{len(posting_links):,}")
print("Jobs with both skills and summaries:", f"{len(both):,}")
print("Jobs with skills only:", f"{len(skills_only):,}")
print("Jobs with summaries only:", f"{len(summaries_only):,}")
print("Jobs with neither:", f"{len(neither):,}")

print("\n=== KEY VALIDATION ===")
print("Duplicate posting links:", int(postings_df["job_link"].duplicated().sum()))
print("Duplicate skill links:", int(skills_df["job_link"].duplicated().sum()))
print("Duplicate summary links:", int(summaries_df["job_link"].duplicated().sum()))

# Inspect empty text values separately from missing links.
def count_empty_text(path, column):
    empty = 0
    total = 0

    for chunk in pd.read_csv(
        path,
        usecols=[column],
        dtype="string",
        chunksize=10000,
    ):
        total += len(chunk)
        empty += (
            chunk[column].isna()
            | chunk[column].str.strip().eq("").fillna(True)
        ).sum()

    return total, int(empty)

skill_total, empty_skills = count_empty_text(SKILLS, "job_skills")
summary_total, empty_summaries = count_empty_text(SUMMARIES, "job_summary")

print("\n=== EMPTY TEXT CHECK ===")
print(f"Empty skill text: {empty_skills:,} / {skill_total:,}")
print(f"Empty summary text: {empty_summaries:,} / {summary_total:,}")

# Print a small sample of actual joined records.
sample_links = set(postings_df["job_link"].dropna().head(5))

postings_sample = pd.read_csv(POSTINGS, dtype="string")
postings_sample = postings_sample[
    postings_sample["job_link"].isin(sample_links)
]

skills_sample = pd.read_csv(SKILLS, dtype="string")
skills_sample = skills_sample[
    skills_sample["job_link"].isin(sample_links)
]

summaries_sample = pd.read_csv(SUMMARIES, dtype="string")
summaries_sample = summaries_sample[
    summaries_sample["job_link"].isin(sample_links)
]

joined = (
    postings_sample
    .merge(skills_sample, on="job_link", how="left")
    .merge(summaries_sample, on="job_link", how="left")
)

print("\n=== SAMPLE JOINED RECORDS ===")
for _, row in joined.iterrows():
    print("\n" + "=" * 70)
    print("Title:", row.get("job_title"))
    print("Family:", row.get("family"))
    print("Level:", row.get("job_level"))
    print("Company:", row.get("company"))
    print("Skills:", str(row.get("job_skills"))[:500])
    print("Summary:", str(row.get("job_summary"))[:700])

print("\nJoin validation complete.")
