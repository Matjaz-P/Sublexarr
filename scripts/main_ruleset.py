"""Verify Sublexarr's GitHub rules, or create the reviewed main ruleset once."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


REPOSITORY = "Matjaz-P/Sublexarr"
REPOSITORY_ID = 1513776513
POLICY = Path(__file__).resolve().parents[1] / ".github/rulesets/main.json"


def api(path, *, create=None):
    command = ["gh", "api", "--hostname", "github.com", f"repos/{REPOSITORY}{path}"]
    if create is not None:
        command += ["--method", "POST", "--input", "-"]
    result = subprocess.run(command, input=json.dumps(create) if create is not None else None,
                            text=True, capture_output=True, timeout=30)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "GitHub API request failed.")
    return json.loads(result.stdout)


def required_checks(rules):
    status = next(rule for rule in rules if rule["type"] == "required_status_checks")
    return {(check["context"], check["integration_id"])
            for check in status["parameters"]["required_status_checks"]}


def verify(policy, ruleset_id):
    live = api(f"/rulesets/{ruleset_id}")
    for key in ("name", "target", "enforcement", "conditions", "bypass_actors"):
        if key not in live:
            raise RuntimeError(f"GitHub did not disclose {key}. Verify with an administrator account.")
        if live[key] != policy[key]:
            raise RuntimeError(f"Review {key} in ruleset {ruleset_id}. No automatic updates are made.")

    # Effective rules include inherited rules. Only count rules from the intended policy.
    effective = [rule for rule in api("/rules/branches/main?per_page=100")
                 if rule.get("ruleset_id") == ruleset_id]
    by_type = {rule["type"]: rule.get("parameters", {}) for rule in effective}
    for rule in policy["rules"]:
        kind = rule["type"]
        if kind not in by_type:
            raise RuntimeError(f"Missing effective rule on main: {kind}")
        for key, value in rule.get("parameters", {}).items():
            if key == "required_status_checks":
                if required_checks(effective) != required_checks(policy["rules"]):
                    raise RuntimeError("The live CI check names or app IDs differ from the policy.")
            elif by_type[kind].get(key) != value:
                raise RuntimeError(f"Review the live {kind} setting {key}.")
    print(f"Verified active ruleset {ruleset_id} on {REPOSITORY}:main.")


def run(apply=False):
    policy = json.loads(POLICY.read_text(encoding="utf-8"))
    repository = api("")
    if (repository["id"] != REPOSITORY_ID or repository["full_name"] != REPOSITORY
            or repository["default_branch"] != "main"):
        raise RuntimeError("Unexpected repository identity or default branch. Check the target.")
    rulesets = api("/rulesets?includes_parents=true&per_page=100")
    existing = [r for r in rulesets if r["name"] == policy["name"] and r["source"] == REPOSITORY]
    if len(existing) == 1:
        return verify(policy, existing[0]["id"])

    branch = api("/branches/main")
    if branch["protected"] or api("/rules/branches/main") or existing or len(rulesets) >= 100:
        raise RuntimeError("Review existing protections and rulesets manually. Nothing was changed.")
    if not apply:
        raise RuntimeError(f"{REPOSITORY}:main is unprotected. Review {POLICY.name} before using --apply.")

    # Never require a check that has not passed on the actual default branch.
    head = branch["commit"]["sha"]
    runs = api(f"/commits/{head}/check-runs?per_page=100")["check_runs"]
    passing = {(run["name"], run["app"]["id"]) for run in runs if run["conclusion"] == "success"}
    missing = required_checks(policy["rules"]) - passing
    if missing:
        raise RuntimeError(f"Checks missing or failing on main: {sorted(missing)}. Nothing was changed.")
    created = api("/rulesets", create=policy)
    print(f"Created ruleset {created['id']}. Checking effective rules.")
    verify(policy, created["id"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help=f"Create the ruleset on {REPOSITORY} if unprotected")
    try:
        run(parser.parse_args().apply)
    except (RuntimeError, OSError, subprocess.TimeoutExpired, ValueError, KeyError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
