"""Scan reachable historical file blobs without printing file contents or secret values."""

from check_repository import findings, git


def main():
    objects = {}
    for line in git("rev-list", "--objects", "--all").decode().splitlines():
        identifier, separator, name = line.partition(" ")
        if separator:
            objects[identifier] = name
    reviewed = 0
    failures = []
    for identifier, name in objects.items():
        if git("cat-file", "-t", identifier).strip() != b"blob":
            continue
        reviewed += 1
        failures.extend(
            (name, label) for label in findings(name, git("cat-file", "blob", identifier))
        )
    for name, label in failures:
        print(f"{name}: {label} (historical value redacted)")
    print(f"Reviewed {reviewed} reachable historical file blobs; {len(failures)} findings.")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
