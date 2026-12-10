#!/usr/bin/env python3
"""Run with: python3 tests/dashboard-layout.py"""

from html.parser import HTMLParser
from pathlib import Path
import re


class DashboardParser(HTMLParser):
    void_tags = {"area", "base", "br", "col", "embed", "hr", "img", "input",
                 "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__()
        self.stack = []
        self.nodes = []

    def handle_starttag(self, tag, attrs):
        node = {"tag": tag, "attrs": dict(attrs), "parent": self.stack[-1] if self.stack else None}
        self.nodes.append(node)
        if tag not in self.void_tags:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.void_tags:
            self.stack.pop()

    def handle_endtag(self, tag):
        assert self.stack and self.stack[-1]["tag"] == tag, f"Unexpected closing {tag}"
        self.stack.pop()


parser = DashboardParser()
parser.feed(Path("PaxNonCerta.html").read_text())


def by_class(name):
    return next(node for node in parser.nodes if name in node["attrs"].get("class", "").split())


def by_id(name):
    matches = [node for node in parser.nodes if node["attrs"].get("id") == name]
    assert len(matches) == 1, f"Expected exactly one {name}"
    return matches[0]


dashboard = by_class("board-dashboard")
assert "hidden" not in by_id("main-menu-modal")["attrs"].get("class", "").split()
assert not any(node["attrs"].get("id") == "btn-menu-hotseat" for node in parser.nodes)
for removed_modal in ("player-selection-modal", "privacy-modal", "alliance-review-modal"):
    assert not any(node["attrs"].get("id") == removed_modal for node in parser.nodes)
html_ids = {node["attrs"]["id"] for node in parser.nodes if "id" in node["attrs"]}
multiplayer_source = Path("js/multiplayer.js").read_text()
for element_id in re.findall(r"\$\('([^']+)'\)\.addEventListener", multiplayer_source):
    assert element_id in html_ids, f"Multiplayer wiring references missing element {element_id}"
by_id("btn-menu-multiplayer")
top = by_class("board-top-controls")
board = by_class("board-wrapper")
cards = by_class("player-cards")
room_code = by_id("game-room-code")
assert room_code["parent"] is by_class("board-container")
assert by_id("game-room-code-value")["parent"] is room_code
assert "hidden" in room_code["attrs"]["class"].split()
assert parser.nodes.index(room_code) > parser.nodes.index(cards)
assert [node for node in parser.nodes if node["parent"] is dashboard] == [
    top, board, by_id("purchase-requirements"), cards
]
assert by_id("objectives-panel")["parent"] is by_class("board-objectives")
assert by_class("board-objectives")["parent"] is top
sections = by_class("objectives-sections")
assert sections["parent"] is by_id("objectives-panel")
assert by_id("objectives-list")["parent"]["parent"]["parent"] is sections
assert by_id("temporary-objectives-panel")["parent"] is sections
actions = by_class("plan-actions")
plan_column = by_class("plan-column")
assert plan_column["parent"] is top
assert actions["parent"] is plan_column
request_panels = by_class("pending-request-panels")
assert request_panels["parent"] is plan_column
assert by_id("pending-trade-warning")["parent"] is request_panels
assert by_id("pending-alliance-warning")["parent"] is request_panels
for panel in ("pending-trade-warning", "pending-alliance-warning"):
    assert "hidden" not in by_id(panel)["attrs"]["class"].split()
assert parser.nodes.index(request_panels) > parser.nodes.index(actions)
assert by_id("round-clock")["parent"] is actions
controls = by_class("plan-controls")
assert controls["parent"] is actions
assert [by_id(name)["parent"] for name in ("round-clock-status", "planning-countdown", "btn-finish-plan", "btn-clear-plan")] == [controls] * 4
assert [node["attrs"]["id"] for node in parser.nodes if node["parent"] is cards] == [
    f"card-p{player}" for player in range(1, 17)
]
for player in range(1, 17):
    status = by_id(f"badge-p{player}")
    horde = by_id(f"horde-p{player}")
    assert status["parent"] is horde["parent"]
    assert status["parent"]["attrs"].get("class") == "player-status-badges"
    assert status["parent"]["parent"] is by_id(f"card-p{player}")
    shop = by_id(f"resource-purchases-p{player}")
    group = shop["parent"]
    assert group["attrs"].get("class") == "player-purchase-actions"
    assert group["parent"]["attrs"].get("class") == "player-card-heading"
    assert group["parent"]["parent"] is by_id(f"card-p{player}")
styles = Path("styles.css").read_text()
badge_rule = styles.split(".player-status-badges {", 1)[1].split("}", 1)[0]
assert "display: flex;" in badge_rule and "flex-wrap: wrap;" in badge_rule
assert ".player-status-badges:not(:has(:not(.hidden))) { display: none; }" in styles
plan_rule = styles.split(".plan-actions {", 1)[1].split("}", 1)[0]
assert "width: min(100%, 22rem);" in plan_rule
assert "grid-template-rows: 3.4rem minmax(0, 1fr) 3.4rem;" in plan_rule
button_rule = styles.split(".plan-reset .plan-action-icon {", 1)[1].split("}", 1)[0]
assert "width: 3rem;" in button_rule and "height: 3rem;" in button_rule
assert "font-size: 2.1rem;" in button_rule
assert re.search(r"#planning-countdown\s*\{[^}]*font-size:\s*2\.15rem;", styles)
assert "font-size: 1.2rem;" in styles.split(".plan-controls {", 1)[1].split("}", 1)[0]
for selector, size in ((".objectives-panel", "0.85rem"),
                       (".objectives-panel h2", "1rem"),
                       (".objectives-section h3", "0.9rem"),
                       (".completed-goals-popup h3", "0.9rem")):
    rule = styles.split(f"{selector} {{", 1)[1].split("}", 1)[0]
    assert f"font-size: {size};" in rule, f"Expected readable font size for {selector}"
assert "flex: 0 0 auto;" in styles.split(".player-purchase-actions {", 1)[1].split("}", 1)[0]
assert "hidden" in by_id("objectives-panel")["attrs"]["class"].split()
print("Dashboard layout checks passed.")
