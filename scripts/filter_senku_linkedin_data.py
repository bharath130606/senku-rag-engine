
from pathlib import Path
import pandas as pd

POSTINGS_FILE = Path(
    "data/processed/senku_target_role_audit/matched_target_postings.csv"
)

SKILLS_FILE = Path("data/raw/linkedin_2024/job_skills.csv")
SUMMARY_FILE = Path("data/raw/linkedin_2024/job_summary.csv")

OUTPUT_DIR = Path("data/processed/senku_linkedin")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

OUTPUT_SKILLS = OUTPUT_DIR / "target_job_skills.csv"
OUTPUT_SUMMARIES = OUTPUT_DIR / "target_job_summaries.csv"

CHUNK_SIZE = 10000

# 1. Load the approved posting keys.
print("Loading approved job links...")

postings = pd.read_csv(
    POSTINGS_FILE,
    usecols=["job_link"],
    dtype={"job_link": "string"},
)

valid_links = set(postings["job_link"].dropna())

print(f"Approved postings: {len(valid_links):,}")

# 2. Filter a source CSV using chunks.
def filter_source(input_path, output_path, label):
    if output_path.exists():
        output_path.unlink()

    total_rows = 0
    matched_rows = 0
    matched_links = set()
    first_write = True

    print(f"\nFiltering {label}...")

    for chunk in pd.read_csv(
        input_path,
        chunksize=CHUNK_SIZE,
        dtype="string",
        low_memory=False,
    ):
        total_rows += len(chunk)

        selected = chunk[
            chunk["job_link"].isin(valid_links)
        ].copy()

        if not selected.empty:
            matched_rows += len(selected)
            matched_links.update(
                selected["job_link"].dropna().tolist()
            )

            selected.to_csv(
                output_path,
                mode="w" if first_write else "a",
                header=first_write,
                index=False,
            )
            first_write = False

        print(
            f"{label}: scanned {total_rows:,} rows | "
            f"matched {matched_rows:,}"
        )

    if first_write:
        # Write an empty CSV with the original column headers.
        columns = pd.read_csv(input_path, nrows=0).columns
        pd.DataFrame(columns=columns).to_csv(
            output_path, index=False
        )

    print(f"\n{label} results:")
    print(f"Source rows scanned: {total_rows:,}")
    print(f"Matching rows: {matched_rows:,}")
    print(f"Distinct matched job links: {len(matched_links):,}")
    print(f"Approved postings without a match: "
          f"{len(valid_links - matched_links):,}")
    print(f"Output: {output_path}")

    return {
        "source_rows": total_rows,
        "matched_rows": matched_rows,
        "distinct_links": len(matched_links),
        "unmatched_postings": len(valid_links - matched_links),
    }


# 3. Filter skills.
skills_result = filter_source(
    SKILLS_FILE,
    OUTPUT_SKILLS,
    "JOB SKILLS",
)

# 4. Filter summaries.
summaries_result = filter_source(
    SUMMARY_FILE,
    OUTPUT_SUMMARIES,
    "JOB SUMMARIES",
)

print("\n=== FINAL EXTRACTION SUMMARY ===")
print("Approved postings:", f"{len(valid_links):,}")
print("Matching skill rows:", f"{skills_result['matched_rows']:,}")
print("Matching summary rows:", f"{summaries_result['matched_rows']:,}")

print("\nExtraction complete.")
