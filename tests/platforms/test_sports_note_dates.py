"""Regression for SportsNote yearless titles and cross-year signup."""
import sys
from datetime import datetime
from pathlib import Path

from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from processors.dedup import merge
from processors.race_normalizer import normalize_all
from scrapers import sports_note_scraper as sports

DETAIL = """
<ul class="stack-list stack-data-list">
  <li><div class="data-title">活動日期</div><div class="data-content">2027/02/20</div></li>
  <li><div class="data-title">其他時程</div>
      <div class="data-content">〖報名日期〗2026/12/05 0:00 ~ 2027/01/10 23:59</div></li>
</ul>
"""
LIST = """
<div class="competition-list-row" data-year="2027">
  <div class="competition-date-title">02-20 (週 六)</div>
  <div class="competition-place">臺中市</div>
  <div class="competition-name"><a href="/index.php?q=competition&act=info&cid=13286">追火星熱身馬拉松</a></div>
  <div class="competition-event"><div class="event-item">5K</div></div>
  <div class="competition-status">01-10截止</div>
</div>
"""


def test_year_priority_and_no_hardcoded_fallback():
    assert sports._parse_date("02-20 (週 六)", "2026 活動", "2027") == "2027-02-20"
    assert sports._parse_date("02-20", "2028 活動") == "2028-02-20"
    assert sports._parse_date("02-20", "無年份") == ""
    assert sports._parse_date("02-30", source_year="2027") == ""
    assert sports._extract_activity_date(BeautifulSoup(DETAIL, "html.parser")) == "2027-02-20"
    no_activity_date = DETAIL.replace("活動日期", "報名截止")
    assert sports._extract_activity_date(BeautifulSoup(no_activity_date, "html.parser")) == ""


def test_scrape_and_merge_corrects_date_without_duplicate_or_new_id(monkeypatch):
    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 11, 12, tzinfo=tz)

    monkeypatch.setattr(sports, "datetime", FixedDatetime)
    # Deliberately disagree with the row year to verify the labelled detail date wins.
    monkeypatch.setattr(sports, "request_text", lambda *a, **kw: LIST.replace('data-year="2027"', 'data-year="2026"'))
    monkeypatch.setattr(sports, "_fetch_detail_soup", lambda *a, **kw: (BeautifulSoup(DETAIL, "html.parser"), ""))
    monkeypatch.setattr(sports, "_extract_rendered_biji_details", lambda *a, **kw: {})
    monkeypatch.setattr(sports.time, "sleep", lambda *a: None)
    fresh, = normalize_all(sports.scrape())
    assert fresh["race_date"] == "2027-02-20"
    assert fresh["registration_opens_at"] == "2026-12-05"
    assert fresh["registration_deadline"] == "2027-01-10"
    assert fresh["registration_status"] == "報名中"

    stale = {**fresh, "race_id": "existing-favorite", "race_date": "2026-02-20", "registration_status": "已截止"}
    stale.pop("_race_date_verified")
    result, added, _ = merge({"original": stale}, [fresh])
    assert added == 0 and len(result) == 1
    [corrected] = result
    assert corrected["race_date"] == fresh["race_date"]
    assert corrected["registration_status"] == "報名中"
    assert corrected["race_id"] == "existing-favorite"
    assert "_race_date_verified" not in corrected

    # Later failure to verify a title-only fallback must not reverse the fix.
    restored, _, _ = merge({"fixed": corrected}, [stale])
    assert restored[0]["race_date"] == "2027-02-20"


def test_numeric_deadline_is_not_evidence_of_actual_closure(monkeypatch):
    assert sports._resolve_deadline_label("01-10截止", "", "") == ""
    assert sports._resolve_deadline_label("已截止", "2026-12-05", "2027-01-10") == "已截止"
    assert sports._resolve_deadline_label("已額滿", "2026-12-05", "2027-01-10") == "已額滿"
