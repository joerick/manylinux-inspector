# Implementation plan for cibuildwheel comparisons

## 1. Record image identity

Keep the Quay manifest digest when selecting latest and dated images in
`inspect_latest.py`. Pass the immutable reference to Docker. Keep the tagged
image name and filenames stable. Store `manifest_digest` and `digest_source`
in report metadata. Reuse a matching report. Warn on a moved tag and replace
the report only after successful reinspection. Show the digest on the image
detail page when available.

## 2. Populate historical data

Run `python backfill_digests.py` in the project environment. It looks up
dated reports from the last six calendar months by repository, leaves known
digests intact and logs unresolved tags. Commit the report changes separately.
Backfilled associations use current Quay metadata and cannot prove historical
identity if a tag moved. Retain provenance internally.

## 3. Resolve and compare

Run `npm run data` in webapp. The importer generates a separate digests.json
mapping repository@digest to candidate date tags. Load it on demand. Prefer
the matching comment, otherwise pick the latest matching date and numeric
revision and warn. Verify repository, architecture and digest in the report.

Fetch the public PR and compare its base and head SHAs via GitHub. Read both
complete pin files at the resulting merge base and head. Parse the generated
INI subset strictly. Group slots by family, then architecture. Compare raw
field values by ID before grouping equal pairs. Keep an absent pin, an absent
field, a null value and a missing inspection distinct.

## 4. Integrate and verify

Use hash routing for submitted PR numbers, separate draft input, and cancel
superseded requests. Keep a successful result on failed refresh and display
the underlying error. Reuse the grid’s ordering and disclosure controls.

Run `python -m unittest test_inspection` in the project environment, then
`npm run build` and `npm run test:e2e -- --project=chromium` in webapp.
The fixtures capture the pin files before and after cibuildwheel commit
26564c2b (PR 3078). Smoke test PRs 3078 and 3095 for full coverage. To test
partial coverage, omit one digest from a local copy of the index. Deploy through the
existing static site build alongside the updated inspection workflow.
