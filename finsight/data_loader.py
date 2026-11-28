"""從金管會重大裁罰 RSS 辨識受處分銀行，保留原文與官方識別碼。"""
from datetime import date
from decimal import Decimal
from html import unescape
from pathlib import Path
import re
from urllib.parse import urlparse, parse_qs
import unicodedata
import xml.etree.ElementTree as ET

import requests

ROOT = Path(__file__).resolve().parents[1]
FEED = "https://www.fsc.gov.tw/RSS/Messages?language=chinese&serno=201202290003"
SNAPSHOT = ROOT / "data" / "fsc_snapshot.xml"
FIELDS = ("case_id", "institution", "penalty_date", "fine_amount", "violation_type",
          "title", "description", "source_url", "official_category")
RULES = {"洗錢防制": ("洗錢",), "個人資料保護": ("個人資料保護",),
         "公平待客": ("公平待客",), "公司治理": ("公司治理",), "內部控制": ("內部控制", "內控")}


def parse_feed(raw):
    items = ET.fromstring(raw).findall("./channel/item")
    if not items:
        raise ValueError("XML 沒有可辨識的 RSS 公告")
    cases = {}
    for item in items:
        title = item.findtext("title", "").strip()
        body = unescape(re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>", "\n", item.findtext("description", ""), flags=re.I)))
        body = "\n".join(line.strip() for line in body.splitlines() if line.strip())
        bank = re.search(r"^受處分人[：:]\s*([^\n]+)", body, re.M)
        if not bank or not re.fullmatch(r"[\w·（）()]+銀行(?:股份有限公司)?(?:[\w]+分行)?", bank[1].strip()):
            continue
        url = unescape(item.findtext("link", ""))
        link = urlparse(url)
        serial = parse_qs(link.query).get("dataserno", [""])[0]
        if link.scheme != "https" or link.hostname != "www.fsc.gov.tw" or not re.fullmatch(r"\d{8,20}", serial):
            raise ValueError("銀行案件缺少可追溯的官方連結或案件編號")
        # 使用裁處書發文日期。RSS 發布日可能與處分日不同。
        issued = re.search(r"發文日期[：:]\s*(?:中華民國)?\s*(\d{2,3})年\s*(\d+)月\s*(\d+)日", body)
        day = date(int(issued[1])+1911, int(issued[2]), int(issued[3])) if issued else None
        norm = unicodedata.normalize("NFKC", title)
        fines = re.findall(r"(?:核處|裁處|處以|合計處)新[臺台]幣(?:\((?:以)?下同\))?\s*([\d,]+(?:\.\d+)?)\s*(萬|億)?元罰鍰", norm)
        # 僅接受明確且唯一的裁處金額，不從法條上限或個案損失猜測。
        amount = None
        if len(fines) == 1 and norm.count("罰鍰") == 1:
            value, unit = fines[0]
            amount = int(Decimal(value.replace(",", "")) * {"": 1, "萬": 10000, "億": 100000000}[unit])
        category = next((k for k, keywords in RULES.items() if any(w in title for w in keywords)), "未分類")
        official = ",".join(node.text or "" for node in item.findall("category"))
        cases[serial] = dict(zip(FIELDS, (serial, bank[1].strip().removesuffix("股份有限公司"),
                                          day, amount, category, title, body, url, official)))
    return list(cases.values())


def load_cases(live=False):
    if live:
        response = requests.get(FEED, timeout=25)
        response.raise_for_status()
        return parse_feed(response.content)
    return parse_feed(SNAPSHOT.read_bytes())
