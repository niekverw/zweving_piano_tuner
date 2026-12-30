"""GET /api/methods is built from engine/method_catalogue.py; the OpenAPI document types every response."""
from engine.method_catalogue import REFERENCE_ID
from engine.methods import METHODS, FAMILY


def test_methods_endpoint_lists_every_method_in_order(client):
    r = client.get("/api/methods")
    assert r.status_code == 200
    ms = r.json()["methods"]
    assert [m["order"] for m in ms] == list(range(len(ms)))
    assert {m["id"] for m in ms if not m["reference"]} == set(METHODS)
    assert [m["id"] for m in ms][-1] == REFERENCE_ID
    for m in ms:
        assert m["family"] == ("reference" if m["reference"] else FAMILY[m["id"]])
        assert m["name"] and m["explanation"] and m["about"]["aim"] and m["about"]["source"]
        assert m["offered"] == (m["hidden_reason"] is None) or m["reference"]
    assert [m["id"] for m in ms if m["recommended"]] == ["modelled_b"]
    assert {m["id"] for m in ms if m["default_visible"]} == {"modelled_b"}
    assert [m["id"] for m in ms if m["research"]] == ["entropy", "railsback_nmf", "cri"]
    assert all(m["tune_target"] != m["research"] for m in ms)


def test_group_text_is_shared_and_variant_line_is_own(client):
    ms = {m["id"]: m for m in client.get("/api/methods").json()["methods"]}
    a, b = ms["railsback_pfd"]["about"], ms["railsback_best"]["about"]
    assert a["aim"] == b["aim"] and a["group"] == b["group"] == "railsback" and a["group_name"] == "2:1 octaves"
    assert a["variant"] != b["variant"]
    assert ms["modelled_b"]["about"]["group"] is None and ms["modelled_b"]["about"]["variant"] is None
    assert ms["cri"]["offered"] is True


def test_every_json_endpoint_has_a_typed_response(client):
    """openapi-typescript needs a schema for every JSON response; only file downloads may be untyped."""
    spec = client.get("/openapi.json").json()
    untyped = []
    for path, ops in spec["paths"].items():
        for verb, op in ops.items():
            ok = op["responses"].get("200", {}).get("content", {}).get("application/json", {}).get("schema")
            if not ok or ok == {}:
                untyped.append(f"{verb.upper()} {path}")
    assert untyped == ["GET /api/sessions/{session_id}/download",                     # a JSON file
                       "GET /api/{session_id}/recordings/wav/{midi_note}"], untyped
