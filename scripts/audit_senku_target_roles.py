
from pathlib import Path
import re
import pandas as pd

INPUT = Path("data/raw/linkedin_2024/linkedin_job_postings.csv")
OUT = Path("data/processed/senku_target_role_audit")
OUT.mkdir(parents=True, exist_ok=True)

# Explicit exclusions take priority over positive matches.
EXCLUDE = re.compile(
    r"\b(help ?desk|service desk|desktop support|"
    r"technical support|tech support|it support|"
    r"systems administrator|system administrator|"
    r"network administrator|it administrator)\b",
    re.I,
)

FAMILIES = {
    "SOFTWARE": [
        r"\bsoftware engineer\b",
        r"\bsoftware developer\b",
        r"\bsoftware development\b",
        r"\bbackend developer\b",
        r"\bback[- ]end developer\b",
        r"\bfrontend developer\b",
        r"\bfront[- ]end developer\b",
        r"\bfull[- ]stack (developer|engineer)\b",
        r"\bweb developer\b",
        r"\bmobile developer\b",
        r"\bios developer\b",
        r"\bandroid developer\b",
        r"\bembedded software engineer\b",
        r"\bembedded software developer\b",
        r"\bprogrammer\b",
    ],
    "AI_ML": [
        r"\bmachine learning\b",
        r"\bml engineer\b",
        r"\bai engineer\b",
        r"\bartificial intelligence\b",
        r"\bdeep learning\b",
        r"\bnatural language processing\b",
        r"\bnlp engineer\b",
        r"\bcomputer vision\b",
        r"\bmlops\b",
        r"\bgenai\b",
        r"\bgenerative ai\b",
    ],
    "DATA": [
        r"\bdata engineer\b",
        r"\bdata analyst\b",
        r"\bdata scientist\b",
        r"\banalytics engineer\b",
        r"\bbi developer\b",
        r"\bbusiness intelligence analyst\b",
        r"\bdatabase engineer\b",
        r"\bdatabase developer\b",
        r"\bdatabase administrator\b",
        r"\bsql developer\b",
        r"\bdba\b",
    ],
    "CLOUD": [
        r"\bcloud engineer\b",
        r"\bcloud developer\b",
        r"\bcloud architect\b",
        r"\bdevops engineer\b",
        r"\bdevops\b",
        r"\bsite reliability engineer\b",
        r"\bsre\b",
        r"\bplatform engineer\b",
        r"\bcloud infrastructure engineer\b",
        r"\binfrastructure engineer\b",
    ],
    "SECURITY": [
        r"\bcyber ?security\b",
        r"\binformation security\b",
        r"\bsecurity engineer\b",
        r"\bsecurity analyst\b",
        r"\bapplication security\b",
        r"\bsecurity architect\b",
        r"\bpenetration tester\b",
        r"\bpenetration testing\b",
        r"\bsoc analyst\b",
        r"\bvulnerability analyst\b",
    ],
    "QA": [
        r"\bqa engineer\b",
        r"\bquality assurance engineer\b",
        r"\bsoftware test engineer\b",
        r"\bsoftware tester\b",
        r"\btest automation engineer\b",
        r"\bautomation test engineer\b",
        r"\bqa analyst\b",
        r"\bquality engineer\b",
    ],
    "ARCHITECTURE": [
        r"\bsoftware architect\b",
        r"\bsolutions architect\b",
        r"\bsolution architect\b",
        r"\btechnical architect\b",
        r"\benterprise architect\b",
        r"\bdata architect\b",
    ],
}

COMPILED = {
    family: [re.compile(p, re.I) for p in patterns]
    for family, patterns in FAMILIES.items()
}

def classify(title):
    if pd.isna(title):
        return None

    title = str(title).strip()

    if not title or EXCLUDE.search(title):
        return None

    for family, patterns in COMPILED.items():
        if any(pattern.search(title) for pattern in patterns):
            return family

    return None


matched_path = OUT / "matched_target_postings.csv"
title_path = OUT / "matched_title_counts.csv"

# Start fresh on each run.
for path in [matched_path, title_path]:
    if path.exists():
        path.unlink()

title_counts = {}
family_counts = {}
level_counts = {}
total_rows = 0
matched_rows = 0
first_write = True

columns = [
    "job_link",
    "job_title",
    "company",
    "job_location",
    "job_level",
    "job_type",
    "first_seen",
]

for chunk in pd.read_csv(
    INPUT,
    usecols=columns,
    chunksize=50000,
    dtype="string",
    low_memory=False,
):
    total_rows += len(chunk)

    chunk["family"] = chunk["job_title"].map(classify)
    selected = chunk[chunk["family"].notna()].copy()

    if not selected.empty:
        matched_rows += len(selected)

        selected.to_csv(
            matched_path,
            mode="w" if first_write else "a",
            header=first_write,
            index=False,
        )
        first_write = False

        # Count titles across all chunks.
        counts = (
            selected.groupby(["job_title", "family"], dropna=False)
            .size()
        )
        for key, count in counts.items():
            title_counts[key] = title_counts.get(key, 0) + int(count)

        for family, count in selected["family"].value_counts().items():
            family_counts[family] = (
                family_counts.get(family, 0) + int(count)
            )

        for (family, level), count in (
            selected.groupby(["family", "job_level"], dropna=False).size().items()
        ):
            key = (family, str(level))
            level_counts[key] = level_counts.get(key, 0) + int(count)

    print(
        f"Processed {total_rows:,} postings | "
        f"Matched {matched_rows:,}"
    )

title_df = pd.DataFrame(
    [
        {"job_title": title, "family": family, "count": count}
        for (title, family), count in title_counts.items()
    ]
)

if not title_df.empty:
    title_df = title_df.sort_values("count", ascending=False)
    title_df.to_csv(title_path, index=False)

print("\n=== FAMILY COUNTS ===")
for family, count in sorted(
    family_counts.items(), key=lambda x: x[1], reverse=True
):
    print(f"{family:15} {count:>10,}")

print("\n=== JOB LEVEL BY FAMILY ===")
level_df = pd.DataFrame(
    [
        {"family": family, "job_level": level, "count": count}
        for (family, level), count in level_counts.items()
    ]
)
if not level_df.empty:
    print(
        level_df.pivot_table(
            index="family",
            columns="job_level",
            values="count",
            aggfunc="sum",
            fill_value=0,
        ).to_string()
    )

print("\n=== TOTALS ===")
print(f"Total postings: {total_rows:,}")
print(f"Matched postings: {matched_rows:,}")
print(f"Excluded/unmatched postings: {total_rows - matched_rows:,}")
print(f"Match percentage: {matched_rows / total_rows * 100:.2f}%")

if first_write:
    print("No matching postings found.")

print("\nOutput directory:", OUT)
