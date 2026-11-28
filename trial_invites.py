"""管理三個試用名額的本機邀請碼；只有摘要需設定到 Sites。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
from tempfile import NamedTemporaryFile

FILE = Path(__file__).resolve().parent / ".env.trial-invites"
SLOTS = ("A", "B", "C")


def hashes(codes):
    return {slot: hashlib.sha256(value.encode()).hexdigest()
            for slot, value in codes.items() if value}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("init", help="首次建立三組邀請碼")
    commands.add_parser("hashes", help="輸出供 Sites 管理者設定的 INVITE_HASHES")
    for action in ("rotate", "disable"):
        commands.add_parser(action).add_argument("slot", choices=SLOTS)
    args = parser.parse_args()
    if args.action == "init":
        codes = {slot: secrets.token_urlsafe(24) for slot in SLOTS}
        # 使用排他建立，重跑時保留已發給訪客的邀請碼。
        try:
            fd = os.open(FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            parser.exit(message="邀請碼檔案已存在。\n")
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump(codes, out, indent=2)
    else:
        codes = json.loads(FILE.read_text(encoding="utf-8"))
        if args.action == "hashes":
            print(json.dumps(hashes(codes)))
            return
        codes[args.slot] = secrets.token_urlsafe(24) if args.action == "rotate" else None
        with NamedTemporaryFile("w", dir=FILE.parent, delete=False, encoding="utf-8") as tmp:
            json.dump(codes, tmp, indent=2)
        os.replace(tmp.name, FILE)
    print("管理者本機邀請碼檔案已就緒：.env.trial-invites")


if __name__ == "__main__":
    main()
