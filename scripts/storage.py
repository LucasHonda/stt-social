#!/usr/bin/env python3
"""STT Social storage boundary. Standard library only; all remote paths are scoped."""
import argparse
import contextlib
import datetime
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time
import uuid


class StorageError(Exception):
    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def atomic_write(path, text):
    temporary = path.with_name(path.name + '.tmp')
    with temporary.open('w', encoding='utf-8') as target:
        os.fchmod(target.fileno(), 0o600)
        target.write(text)
        target.flush()
        os.fsync(target.fileno())
    temporary.replace(path)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def atomic_json(path, value):
    atomic_write(path, json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def safe_relative(value):
    if not value or value.startswith('/') or '\\' in value or any(ord(c) < 32 for c in value):
        raise StorageError('Invalid relative path', 2)
    if any(p in ('', '.', '..') for p in value.split('/')):
        raise StorageError('Invalid relative path', 2)
    return value


def cache_path(root, value):
    p = root / safe_relative(value)
    if not p.resolve().is_relative_to(root.resolve()) or any(x.is_symlink() for x in (p, *p.parents) if x != root.parent):
        raise StorageError('Cache path escapes root or contains symlink', 2)
    return p


def check_limits(incoming, used, available, limit, minimum):
    if incoming < 0 or incoming + used > limit or available - incoming < minimum:
        raise StorageError('Local capacity policy blocks transfer', 4)


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def receipt_matches(path, receipt):
    return path.is_file() and not path.is_symlink() and path.stat().st_size == receipt.get('size') and digest(path) == receipt.get('sha256')


class Toolkit:
    def __init__(self):
        self.base = pathlib.Path(os.environ.get('STT_STORAGE_BASE', pathlib.Path(__file__).resolve().parents[1]))
        self.cfg = json.loads((self.base / 'config/storage.json').read_text())
        self.cache = self.base / 'cache'
        self.config = self.base / 'config/rclone.conf'
        self.binary = str(self.base / 'bin/rclone')
        self.timeout = int(os.environ.get('STT_TIMEOUT_SECONDS', self.cfg.get('timeoutSeconds', 900)))
        self.limit = int(os.environ.get('STT_CACHE_LIMIT_BYTES', self.cfg['cacheLimitBytes']))
        self.minimum = int(os.environ.get('STT_MIN_FREE_BYTES', self.cfg['minimumFreeBytes']))
        self.root = self.cfg['remote'] + ':' + self.cfg['remoteRoot']
        self.receipts = self.base / 'config/receipts.json'
        mount_file = self.base / 'config/source-mounts.json'
        if mount_file.is_symlink():
            raise StorageError('Invalid source mounts configuration', 2)
        self.source_mounts = json.loads(mount_file.read_text(encoding='utf-8')) if mount_file.exists() else {}
        if not isinstance(self.source_mounts, dict):
            raise StorageError('Invalid source mounts configuration', 2)
        for alias, target in self.source_mounts.items():
            if not isinstance(alias, str) or not isinstance(target, str) or not alias.startswith('library/external/') or len(alias.split('/')) != 3 or ':' in target:
                raise StorageError('Invalid source mounts configuration', 2)
            safe_relative(alias)
            safe_relative(target)

    def log(self, operation, **values):
        row = json.dumps(dict(time=now(), operation=operation, **values), ensure_ascii=False)
        with (self.base / 'logs/storage.jsonl').open('a') as f:
            f.write(row + '\n')
        print(row, file=sys.stderr)

    def run(self, *args, config=None):
        # Serialize logins and leave >=3 seconds between commands (MEGA rate limit).
        stamp = self.base / 'config/last-command'
        try:
            time.sleep(max(0, 3.1 - (time.time() - float(stamp.read_text()))))
        except FileNotFoundError:
            pass
        for attempt in range(3):
            started = time.monotonic()
            try:
                result = subprocess.run([self.binary, '--config', str(config or self.config),
                    '--timeout', '60s', '--contimeout', '15s', '--retries', '1',
                    '--low-level-retries', '2', '--transfers', str(self.cfg['transfers']),
                    '--checkers', '2', '--mega-use-https', *map(str, args)],
                    capture_output=True, timeout=self.timeout)
            except subprocess.TimeoutExpired:
                result = None
            finally:
                atomic_write(stamp, str(time.time()))
            code = result.returncode if result else 124
            self.log('rclone', command=args[0], attempt=attempt + 1, exitCode=code, seconds=round(time.monotonic()-started,3))
            if code == 0:
                return result.stdout
            if code in (3, 4) or attempt == 2:
                # Do not persist provider errors: they can include account information.
                raise StorageError('Rclone operation failed (exit %s)' % code, 3 if code in (3,4) else 5)
            time.sleep(3.1 * (2 ** attempt))

    def remote(self, relative, write=False):
        relative = safe_relative(relative)
        for alias, target in getattr(self, 'source_mounts', {}).items():
            if relative == alias or relative.startswith(alias + '/'):
                if write:
                    raise StorageError('External source is read-only', 2)
                suffix = relative[len(alias):]
                return self.cfg['remote'] + ':' + target + suffix
        return self.root + '/' + relative

    def usage(self):
        return sum(p.stat().st_size for p in self.cache.rglob('*') if p.is_file() and not p.is_symlink())

    def capacity(self, incoming):
        reservation_file = self.base / 'config/reservations.json'
        reservations = json.loads(reservation_file.read_text()) if reservation_file.exists() else {}
        reserved = 0
        owner = os.environ.get('STT_STORAGE_JOB_ID')
        for job_id, reservation in reservations.items():
            directory = cache_path(self.cache, reservation['directory'])
            consumed = sum(p.stat().st_size for p in directory.rglob('*') if p.is_file() and not p.is_symlink())
            remaining = max(0, int(reservation['bytes']) - consumed)
            if job_id == owner:
                if consumed + incoming > int(reservation['bytes']):
                    raise StorageError('Job exceeds reserved cache budget', 4)
            else:
                reserved += remaining
        check_limits(incoming, self.usage() + reserved, shutil.disk_usage(self.cache).free - reserved, self.limit, self.minimum)

    def stat(self, relative):
        # Listing parent catches MEGA duplicate names instead of silently picking one.
        p = pathlib.PurePosixPath(safe_relative(relative))
        parent = self.root if str(p.parent) == '.' else self.remote(str(p.parent))
        try:
            rows = json.loads(self.run('lsjson', parent, '--files-only', '--max-depth', '1'))
        except StorageError as error:
            if error.code == 3:
                return None
            raise
        found = [r for r in rows if r['Name'] == p.name]
        if len(found) > 1:
            raise StorageError('Duplicate remote names require manual resolution', 6)
        return found[0] if found else None

    def verify(self, local, relative):
        entry = self.stat(relative)
        if not entry or entry['Size'] != local.stat().st_size:
            raise StorageError('Remote file missing or size mismatch', 6)
        self.capacity(entry['Size'])
        with tempfile.TemporaryDirectory(prefix='verify-', dir=cache_path(self.cache, 'downloads')) as tmp:
            target = pathlib.Path(tmp) / 'data'
            self.run('copyto', self.remote(relative), target)
            if digest(target) != digest(local):
                raise StorageError('SHA256 mismatch', 6)
        self.log('verified', remote=relative, bytes=entry['Size'], sha256=digest(local))

    def receipt(self, local, relative):
        records = json.loads(self.receipts.read_text()) if self.receipts.exists() else {}
        records[str(local.relative_to(self.cache))] = dict(remote=relative, size=local.stat().st_size, sha256=digest(local), verifiedAt=now())
        atomic_json(self.receipts, records)

    def upload(self, source, relative):
        self.remote(relative, write=True)
        local = cache_path(self.cache, source)
        if not local.is_file():
            raise StorageError('Local file not found', 3)
        self.capacity(local.stat().st_size)
        existing = self.stat(relative)
        if existing:
            self.verify(local, relative)
        else:
            self.run('copyto', local, self.remote(relative), '--immutable')
            self.verify(local, relative)
        self.receipt(local, relative)

    def download(self, relative, destination):
        target = cache_path(self.cache, destination)
        entry = self.stat(relative)
        if not entry:
            raise StorageError('Remote file not found', 3)
        if target.exists():
            self.verify(target, relative)
        else:
            # Reserve both transfer and integrity-read sizes before starting.
            self.capacity(2 * entry['Size'])
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name(target.name + '.partial-' + uuid.uuid4().hex)
            self.run('copyto', self.remote(relative), part)
            self.verify(part, relative)
            part.replace(target)
        self.receipt(target, relative)

    def cleanup(self, only=None):
        records = json.loads(self.receipts.read_text()) if self.receipts.exists() else {}
        reservations_file = self.receipts.parent / 'reservations.json'
        reservations = json.loads(reservations_file.read_text()) if reservations_file.exists() else {}
        owner = os.environ.get('STT_STORAGE_JOB_ID')
        removed = []
        for name, rec in list(records.items()):
            if any(job != owner and name.startswith(reservation['directory'] + '/') for job, reservation in reservations.items()):
                continue
            if only is not None and name not in only:
                continue
            local = cache_path(self.cache, name)
            if not receipt_matches(local, rec):
                continue
            # Revalidate the remote immediately before removing the local copy.
            self.verify(local, rec['remote'])
            local.unlink()
            removed.append(name)
            del records[name]
        atomic_json(self.receipts, records)
        return dict(removed=removed)

    def health(self):
        available = shutil.disk_usage(self.cache).free
        out = dict(provider='mega', remote=self.cfg['remote'], connected=False, readable=False, writable=False,
            localCache=dict(usedBytes=self.usage(), limitBytes=self.limit, availableBytes=available),
            remoteStorage=dict(totalBytes=None, usedBytes=None, availableBytes=None), status='unhealthy', checkedAt=now())
        try:
            self.run('lsjson', self.root, '--dirs-only', '--max-depth', '1')
            out.update(connected=True, readable=True)
            about = json.loads(self.run('about', self.cfg['remote'] + ':', '--json'))
            out['remoteStorage'] = dict(totalBytes=about.get('total'), usedBytes=about.get('used'), availableBytes=about.get('free'))
            self.capacity(4096)
            with tempfile.TemporaryDirectory(prefix='health-', dir=cache_path(self.cache, 'uploads')) as tmp:
                local = pathlib.Path(tmp)/'probe'
                local.write_bytes(os.urandom(128))
                relative = 'system/manifests/health-' + uuid.uuid4().hex + '.bin'
                self.run('copyto', local, self.remote(relative), '--immutable')
                self.verify(local, relative)
                self.run('deletefile', self.remote(relative))
            out['writable'] = True
            out['status'] = 'healthy' if self.usage() <= self.limit and available >= self.minimum else 'degraded'
        except StorageError as e:
            out['error'] = str(e)
        return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['health','list','upload','download','verify','cache-cleanup','benchmark'])
    parser.add_argument('paths', nargs='*')
    args = parser.parse_args()
    os.umask(0o077)
    tool = Toolkit()
    # Global lock protects capacity accounting, receipts and MEGA command pacing.
    import fcntl
    with (tool.base/'config/toolkit.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            if args.command == 'health':
                result = tool.health()
                print(json.dumps(result, ensure_ascii=False))
                return 0 if result['status'] == 'healthy' else 5
            elif args.command == 'list':
                remote = tool.remote(args.paths[0]) if args.paths else tool.root
                print(tool.run('lsjson', remote).decode())
            elif args.command in ('upload','download','verify'):
                if len(args.paths) != 2:
                    raise StorageError('Expected two paths; see README', 2)
                if args.command == 'verify':
                    tool.verify(cache_path(tool.cache,args.paths[0]),args.paths[1])
                else:
                    getattr(tool,args.command)(*args.paths)
                print(json.dumps(dict(status='ok',operation=args.command)))
            elif args.command == 'cache-cleanup':
                print(json.dumps(tool.cleanup()))
            elif args.command == 'benchmark':
                import runpy
                sys.argv = ['e2e.py', '--benchmark-only']
                runpy.run_path(str(tool.base/'tests/e2e.py'))['main']()
            return 0
        except (StorageError, OSError, ValueError) as e:
            tool.log('error', message=str(e), exitCode=getattr(e,'code',1))
            return getattr(e,'code',1)


if __name__ == '__main__':
    sys.exit(main())
