"""Package rebuildable source without credentials or key-bearing build output."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {'.git', 'node_modules', 'dist', '.cache', '.vite', '.openai', '.openai-local', '__pycache__'}
EXCLUDED_FILES = {'apikey.txt', '.npmrc', '.yarnrc.yml', '.ds_store'}
LOCAL_DATA_DIRS = tuple(Path(name) for name in ('data', 'src/snapshot', 'public/data', 'public/photos'))


def include_file(path: Path) -> bool:
    relative = path.relative_to(ROOT)
    name = path.name.lower()
    return (
        path.is_file()
        and not path.is_symlink()
        and not any(part in EXCLUDED_DIRS for part in relative.parts)
        and not any(relative.is_relative_to(directory) for directory in LOCAL_DATA_DIRS)
        and relative != Path('public/seongnam-parks-preview.png')
        and name not in EXCLUDED_FILES
        and not (name.startswith('apikey') and name != 'apikey.example.txt')
        and not name.startswith(('.npmrc', '.yarnrc.yml', '.git.'))
        and not name.startswith('.env')
        and not name.endswith('.tsbuildinfo')
        and not re.search(r'\.(?:pem|key|crt|p12|pfx|cer|der)(?:$|[.~])', name)
    )


def configured_credentials() -> list[bytes]:
    entries = list(os.environ.items())
    for path in [ROOT / 'apikey.txt', *ROOT.glob('.env*')]:
        if not path.is_file():
            continue
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            match = re.match(r'^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$', line)
            if match:
                value = match[2].split(' #', 1)[0].strip().strip('\'"')
                entries.append((match[1], value))
    return list({value.encode() for name, value in entries if len(value) >= 8
                 and re.search(r'(?:^|_)(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|DATABASE_URL)(?:$|_)', name, re.I)})


def package(destination: Path) -> None:
    destination = destination.expanduser().resolve()
    if destination.is_relative_to(ROOT):
        raise SystemExit('Choose an archive location outside the project folder.')
    credentials = configured_credentials()
    files = [path for path in sorted(ROOT.rglob('*')) if include_file(path)]
    for path in files:
        content = path.read_bytes()
        if any(value in content for value in credentials):
            raise SystemExit('Delivery blocked: a configured credential was found in source files.')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, 'x', ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, Path(ROOT.name) / path.relative_to(ROOT))
    with ZipFile(destination) as archive:
        assert archive.testzip() is None
        assert not any(Path(name).name.lower() == 'apikey.txt' for name in archive.namelist())
    print('Source delivery archive verified; credentials and built output excluded.')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 scripts/package-delivery.py /absolute/output.zip')
    package(Path(sys.argv[1]))
