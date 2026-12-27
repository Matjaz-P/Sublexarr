"""Offline regression checks for the GitHub merge policy and administrator tool."""

from copy import deepcopy
import json
from unittest.mock import Mock

import pytest
import yaml

from scripts import main_ruleset


POLICY = json.loads(main_ruleset.POLICY.read_text(encoding="utf-8"))


def test_policy_matches_pull_request_ci():
    ci = main_ruleset.POLICY.parents[1] / "workflows/ci.yml"
    workflow = yaml.load(ci.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    assert workflow["on"]["pull_request"] == {"branches": ["main"]}
    assert "pull_request_target" not in workflow["on"]
    assert workflow["permissions"] == {"contents": "read"}
    jobs = {job.get("name", key) for key, job in workflow["jobs"].items()}
    assert jobs == {"web", "backend", "desktop", "container"}
    assert main_ruleset.required_checks(POLICY["rules"]) == {(name, 15368) for name in jobs}
    assert POLICY["conditions"] == {"ref_name": {"include": ["refs/heads/main"], "exclude": []}}
    assert POLICY["target"] == "branch" and POLICY["enforcement"] == "active"
    assert POLICY["bypass_actors"] == []
    rules = {rule["type"]: rule.get("parameters", {}) for rule in POLICY["rules"]}
    assert {"non_fast_forward", "deletion"} <= rules.keys()
    assert rules["pull_request"]["required_review_thread_resolution"] is True
    assert rules["required_status_checks"]["strict_required_status_checks_policy"] is True


@pytest.fixture
def github(monkeypatch):
    state = {
        "": {"full_name": main_ruleset.REPOSITORY, "id": main_ruleset.REPOSITORY_ID, "default_branch": "main"},
        "/branches/main": {"protected": False, "commit": {"sha": "abc"}},
        "/rulesets?includes_parents=true&per_page=100": [],
        "/rules/branches/main": [],
        "/commits/abc/check-runs?per_page=100": {"check_runs": [
            {"name": name, "app": {"id": app}, "conclusion": "success"}
            for name, app in main_ruleset.required_checks(POLICY["rules"])
        ]},
    }

    def request(path, *, create=None):
        if create is not None:
            assert path == "/rulesets" and create == POLICY
            state["/rulesets?includes_parents=true&per_page=100"].append(
                {"source": main_ruleset.REPOSITORY, "name": create["name"], "id": 42})
            state["/rulesets/42"] = deepcopy(create)
            state["/rules/branches/main?per_page=100"] = [dict(r, ruleset_id=42) for r in deepcopy(create["rules"])]
            return {"id": 42}
        return state[path]

    monkeypatch.setattr(main_ruleset, "api", Mock(side_effect=request))
    return state


def test_check_cannot_create_rules(github):
    with pytest.raises(RuntimeError, match="unprotected"):
        main_ruleset.run()
    assert not any(call.kwargs for call in main_ruleset.api.call_args_list)


def test_create_once_and_verify_applied_rules(github):
    main_ruleset.run(apply=True)
    main_ruleset.run(apply=True)
    assert sum("create" in call.kwargs for call in main_ruleset.api.call_args_list) == 1
    github["/rules/branches/main?per_page=100"].pop()
    with pytest.raises(RuntimeError, match="Missing effective rule"):
        main_ruleset.run(apply=True)


def test_rejects_bypass_or_undisclosed_bypass_list(github):
    main_ruleset.run(apply=True)
    github["/rulesets/42"]["bypass_actors"] = [{"actor_type": "Team"}]
    with pytest.raises(RuntimeError, match="bypass_actors"):
        main_ruleset.run()
    del github["/rulesets/42"]["bypass_actors"]
    with pytest.raises(RuntimeError, match="did not disclose"):
        main_ruleset.run()


def test_create_refuses_existing_protection_or_wrong_source(github):
    github["/branches/main"]["protected"] = True
    with pytest.raises(RuntimeError, match="existing protections"):
        main_ruleset.run(apply=True)
    github["/branches/main"]["protected"] = False
    github["/commits/abc/check-runs?per_page=100"]["check_runs"][0]["app"]["id"] = 0
    with pytest.raises(RuntimeError, match="missing or failing"):
        main_ruleset.run(apply=True)
    assert not any(call.kwargs for call in main_ruleset.api.call_args_list)
