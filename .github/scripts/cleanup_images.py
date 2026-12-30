#!/usr/bin/env python3
"""Delete container images that are no longer needed from ghcr.io.

Kept are

- all images with a tag, except the tags given with --obsolete-tag
- the images given with --keep, by digest
- the manifests these images consist of (platforms, attestations).
  GitHub lists them as untagged versions of their own, but deleting them
  would break the image.

Everything else is deleted. Without --delete the script only lists what it
would do. If anything needed for the decision can't be read, it stops
before deleting.

Needs the environment variable GH_TOKEN with permission to read (or with
--delete: write) packages. The images have to be public.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

API = "https://api.github.com"
REGISTRY = "https://ghcr.io"
MANIFEST_TYPES = ", ".join((
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
    "application/vnd.docker.distribution.manifest.v2+json",
))


def request(url, token=None, method="GET", accept="application/json"):
    headers = {"Accept": accept, "User-Agent": "cleanup-images"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=60) as response:
        body = response.read()
    return json.loads(body) if body else None


def list_versions(owner, package, token):
    """Return all versions of the package, newest first."""
    versions = []
    page = 1
    while True:
        batch = request(
            f"{API}/users/{owner}/packages/container/{package}/versions"
            f"?per_page=100&page={page}", token)
        versions.extend(batch)
        if len(batch) < 100:
            return sorted(versions, key=lambda v: v["created_at"],
                          reverse=True)
        page += 1


def registry_reader(owner, package):
    """Return a function that reads the manifest for a digest."""
    name = f"{owner}/{package}".lower()
    token = request(
        f"{REGISTRY}/token?scope=repository:{name}:pull")["token"]

    def read(digest):
        return request(f"{REGISTRY}/v2/{name}/manifests/{digest}", token,
                       accept=MANIFEST_TYPES)
    return read


def tags_of(version):
    return version["metadata"]["container"]["tags"]


def select(versions, read_manifest, pinned, obsolete_tags):
    """Split versions into those to keep and those to delete.

    Return a list of (version, reason) and a list of versions.
    """
    by_digest = {v["name"]: v for v in versions}
    missing = [d for d in pinned if d not in by_digest]
    if missing:
        raise SystemExit("pinned image not found: " + ", ".join(missing))

    reasons = {}
    for version in versions:
        tags = set(tags_of(version)) - set(obsolete_tags)
        if tags:
            reasons[version["name"]] = "tag " + ", ".join(sorted(tags))
    if not reasons:
        raise SystemExit("no tagged image left to keep")
    for digest in pinned:
        reasons[digest] = ", ".join(
            filter(None, (reasons.get(digest), "pinned")))

    pending = list(reasons)
    while pending:
        parent = pending.pop()
        for child in read_manifest(parent).get("manifests", ()):
            digest = child["digest"]
            if digest not in reasons:
                reasons[digest] = "part of " + parent[:19]
                pending.append(digest)

    keep = [(v, reasons[v["name"]]) for v in versions
            if v["name"] in reasons]
    delete = [v for v in versions if v["name"] not in reasons]
    # tagged images first, so that an interrupted run leaves no tag that
    # points to an incomplete image
    delete.sort(key=lambda v: not tags_of(v))
    return keep, delete


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--owner", required=True)
    parser.add_argument("--package", required=True)
    parser.add_argument("--keep", action="append", default=[],
                        metavar="DIGEST")
    parser.add_argument("--obsolete-tag", action="append", default=[],
                        metavar="TAG")
    parser.add_argument("--delete", action="store_true",
                        help="really delete, default is to list only")
    args = parser.parse_args()
    token = os.environ["GH_TOKEN"]

    versions = list_versions(args.owner, args.package, token)
    keep, delete = select(versions,
                          registry_reader(args.owner, args.package),
                          args.keep, args.obsolete_tag)

    print(f"Keep {len(keep)} of {len(versions)} versions:")
    for version, reason in keep:
        print(f"  {version['created_at']}  {version['name']}  {reason}")
    print(f"{'Delete' if args.delete else 'Would delete'} "
          f"{len(delete)} versions:")
    failed = 0
    for version in delete:
        print(f"  {version['created_at']}  {version['name']}  "
              f"{', '.join(tags_of(version)) or 'untagged'}", flush=True)
        if args.delete:
            try:
                request(f"{API}/users/{args.owner}/packages/container/"
                        f"{args.package}/versions/{version['id']}",
                        token, method="DELETE")
            except urllib.error.HTTPError as error:
                print(f"    failed: {error}")
                failed += 1
    if failed:
        print(f"{failed} versions could not be deleted")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
