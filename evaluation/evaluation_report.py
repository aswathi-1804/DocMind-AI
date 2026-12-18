import csv
import json
from pathlib import Path
from typing import Any, Dict, List


def export_report_json(results: List[Dict[str, Any]], output_path: str) -> None:
    Path(output_path).write_text(json.dumps(results, indent=2), encoding="utf-8")


def export_report_csv(results: List[Dict[str, Any]], output_path: str) -> None:
    if not results:
        return
    fieldnames = list(results[0].keys())
    with open(output_path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)
