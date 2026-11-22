
from pathlib import Path
import pandas as pd

DATA_DIR = Path("data/raw/linkedin_2024")

FILES = [
    "linkedin_job_postings.csv",
    "job_skills.csv",
    "job_summary.csv",
]

for filename in FILES:
    path = DATA_DIR / filename

    print("\n" + "=" * 80)
    print(f"FILE: {filename}")
    print(f"SIZE: {path.stat().st_size / (1024 * 1024):.2f} MB")

    # Read only a small sample for initial inspection.
    sample = pd.read_csv(path, nrows=5, low_memory=False)

    print("\nCOLUMNS:")
    print(sample.columns.tolist())

    print("\nDATA TYPES:")
    print(sample.dtypes)

    print("\nSAMPLE RECORDS:")
    print(sample.head(3).to_string(index=False))

    print("\nNULL COUNTS IN SAMPLE:")
    print(sample.isna().sum())
