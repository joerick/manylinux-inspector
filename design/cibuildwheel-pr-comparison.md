# Reviewing cibuildwheel image updates

A cibuildwheel pull request can change dozens of Docker image digests.
Reviewers need to know what those updates mean for wheel builds. For example,
will GCC change on every architecture, or only on x86_64?

## Open a comparison

Paste a public pypa/cibuildwheel PR URL into the grid’s query box. Or select
**cibuildwheel PR** from the magnifying-glass menu and enter a PR number.
Press **Enter** or click **Load**. Editing the input makes no GitHub requests.

Share the grid URL, for example `#/?cibwpr=3078`. The link tracks the latest
PR head. The title links to GitHub and the adjacent commits identify the merge
base and head being compared. **Refresh** checks GitHub for new commits.
Reload the page to pick up newly published inspection data. Select **Query**
to return to the latest images.

## Read the grid

Each column represents an image family. The header lists the architectures
whose pins changed and links to the old and new image details in that order.
**Added** and **Removed** mark the missing side. Expand a header warning to
see missing reports, unchanged pins in a partial update, or inconsistent tags.

Each row shows one inspected field. Unchanged values appear once in black.
Changes appear in red and green, old → new. An em dash means the field was
absent. Architectures with identical results share a line. For example, if
both images changed but GCC changed only on x86_64, the GCC cell might show

- **x86_64** 14.2.0 → 14.3.0
- **aarch64** 14.2.0

**Changes only** is on by default. Sections containing changes open automatically.
Clear the checkbox to include fields that are unchanged across all comparable images.

## Inspection limits

The Inspector matches repository and manifest digest for each architecture.
The date comment helps choose between matching tags. A comment change alone
raises a warning. Historical PyPy sections are ignored. Older tag-only files
are unsupported.

**Partial coverage** means at least one architecture was excluded because a
report could not be resolved. Remaining lines name their architectures.
**Unavailable** means no architecture could be compared. Neither implies
a package was removed. GitHub may limit unauthenticated requests.
