# Protecting main on GitHub

[Protect main](../.github/rulesets/main.json) defines the branch rules for [Matjaz-P/Sublexarr](https://github.com/Matjaz-P/Sublexarr). Checking this file into Git does **not** activate or update the GitHub settings. Always verify the live rules after making a change.

## Policy

- Changes to `main` go through a pull request. Resolve review threads and update the branch against the latest `main` before merging.
- Require all four [Sublexarr CI](../.github/workflows/ci.yml) checks, `web`, `backend`, `desktop` and `container`. Each must come from the GitHub Actions app (ID `15368`).
- Block force pushes and deletion. The bypass list is empty, so maintainers use the same pull request process.
- The minimum approval count is **zero** while the project has one maintainer. GitHub does not let authors approve their own pull requests. The maintainer can merge their own passing pull requests and remains responsible for reviewing contributions. Opening a pull request does not grant merge access.

The rule matches only `refs/heads/main`. It leaves topic branches and tags alone. Limit write and release access to trusted maintainers. Check that [private vulnerability reporting](https://github.com/Matjaz-P/Sublexarr/security/advisories/new) is available before inviting security reports.

## Apply once

1. Confirm GitHub Actions is enabled. Check a recent run on `main` or a pull request targeting it. All four job names must appear. Investigate missing jobs before requiring them.
2. As a repository administrator, sign in with GitHub CLI using `gh auth login` if needed. From the repository root, run the read-only check below. Review existing repository and inherited protections before making changes.
3. If the ruleset is absent, apply it once. Run the check again to verify. If there is a conflicting ruleset, inspect it in GitHub and reconcile it deliberately. Multiple matching rulesets and classic protections can stack.

```sh
python3 scripts/main_ruleset.py
python3 scripts/main_ruleset.py --apply
python3 scripts/main_ruleset.py
```

**GitHub UI alternative.** Save the [JSON](../.github/rulesets/main.json) locally. Open [Settings → Rules → Rulesets](https://github.com/Matjaz-P/Sublexarr/settings/rules), select **New ruleset → Import a ruleset**, and choose the file. Verify the branch, check sources, empty bypass list and **Active** status before saving. Use either this import or the script to create the ruleset.

## Verify without changing main

Inspect [the rules for main](https://github.com/Matjaz-P/Sublexarr/rules?ref=refs%2Fheads%2Fmain) or use the GitHub CLI to list the active rules applying to the branch.

```sh
gh api repos/Matjaz-P/Sublexarr/rules/branches/main --paginate
```

On the next ordinary pull request, confirm that GitHub marks all four jobs as required and blocks merging while any required job is pending or failing. Resolve discussions and update the branch if GitHub reports that it is behind. There is no need to test protection by pushing directly or deleting a branch.

## Maintain and recover

- Keep required job names unique. For a rename, first run the old and new checks together. Verify the new name and source, update the live rules and JSON, then retire the old check. Keep pull request triggers on `main`. A skipped workflow can leave a required check waiting indefinitely.
- If a merge is stuck, inspect the Actions run, approvals for first-time contributors, branch freshness and all applicable rules. Rerun a failed job after a temporary outage. If the check name is wrong, a repository administrator can export the current ruleset and correct the affected entry under **Settings → Rules → Rulesets**. Keep the remaining rules active. Record the change, reconcile the JSON and verify again.
- To undo a bad merge, open a revert pull request. To undo an unintended rule change, restore the previous settings from the export in the existing ruleset. An inherited organization rule requires its organization administrator.
- Once another maintainer can review changes independently, raise the minimum approval count to one and dismiss stale approvals on new commits. Consider code-owner review for workflow, authentication and release changes when reviewers are available.
