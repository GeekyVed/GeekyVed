"""Update the profile's shared tic-tac-toe board from GitHub issue ballots."""
import json
import random
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlencode

REPO = "GeekyVed/GeekyVed"
STATE = Path("game/state.json")
README = Path("README.md")
START, END = "<!-- game:start -->", "<!-- game:end -->"
EMPTY = "." * 9
CELLS = tuple(row + col for row in "ABC" for col in "123")
LINES = (
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
)
BALLOT = re.compile(r"Tic-tac-toe · game ([1-9]\d*) · turn ([1-5]) · ([ABC][123])")
BODY = "My vote for team X in GeekyVed's profile game."


def turn(state):
    return state["board"].count("X") + 1


def vote_link(state, cell):
    title = f'Tic-tac-toe · game {state["game"]} · turn {turn(state)} · {cell}'
    query = urlencode({"title": title, "body": BODY})
    return f"https://github.com/{REPO}/issues/new?{query.replace('&', '&amp;')}"


def tally(state, issues):
    votes = {}
    consumed = []
    current = (str(state["game"]), str(turn(state)))
    for issue in sorted(issues, key=lambda item: item["number"]):
        user = issue.get("user")
        if "pull_request" in issue or not user or user["type"] != "User":
            continue
        match = BALLOT.fullmatch(issue["title"])
        if not match or issue["body"] != BODY:
            continue
        game, move, cell = match.groups()
        if (int(game), int(move)) > (state["game"], turn(state)):
            continue
        consumed.append(issue["number"])
        if (game, move) == current and state["board"][CELLS.index(cell)] == ".":
            votes[user["id"]] = cell
    return Counter(votes.values()), consumed


def result(board):
    for a, b, c in LINES:
        if board[a] != "." and board[a] == board[b] == board[c]:
            return board[a]
    return "draw" if "." not in board else None


def bot(board, mark):
    free = [i for i, square in enumerate(board) if square == "."]
    for target in (mark, "O" if mark == "X" else "X"):
        for i in free:
            if any(i in line and sum(board[j] == target for j in line) == 2 for line in LINES):
                return i
    if 4 in free:
        return 4
    corners = [i for i in free if i in (0, 2, 6, 8)]
    return random.choice(corners or free)


def play(state, votes):
    board = list(state["board"])
    if not votes and state["board"] == EMPTY:
        return False
    if votes:
        highest = max(votes.values())
        choices = [cell for cell, count in votes.items() if count == highest]
        x = CELLS.index(random.choice(choices))
        label = "vote" if highest == 1 else "votes"
        message = f"X took {CELLS[x]} with {highest} {label}."
    else:
        x = bot(board, "X")
        message = f"No votes this round. The bot played {CELLS[x]} for X."
    board[x] = "X"
    if not result(board):
        o = bot(board, "O")
        board[o] = "O"
        message += f" O replied at {CELLS[o]}."
    outcome = result(board)
    if outcome:
        state["score"][outcome] += 1
        ending = {"X": "Team X won!", "O": "The bot won.", "draw": "It was a draw."}
        message = f'Game {state["game"]} ended. {ending[outcome]} Your next vote starts a new game.'
        state["game"] += 1
        board = list(EMPTY)
    state["board"] = "".join(board)
    state["message"] = message
    return True


def render(state):
    score = state["score"]
    draws = "draw" if score["draw"] == 1 else "draws"
    lines = [
        f'<p align="center"><b>Game {state["game"]}</b> · {score["draw"]} {draws}</p>',
        "",
        '<table align="center">',
        '  <thead>',
        '    <tr>',
        '      <th width="64" align="center"><img src="assets/mark-x.png" width="26" alt="X"><br>Crowd</th>',
        f'      <th width="64" align="center">{score["X"]} – {score["O"]}<br>Wins</th>',
        '      <th width="64" align="center"><img src="assets/mark-o.png" width="26" alt="O"><br>Bot</th>',
        '    </tr>',
        '  </thead>',
        '  <tbody>',
    ]
    for row in range(0, 9, 3):
        lines.append("    <tr>")
        for i in range(row, row + 3):
            cell, mark = CELLS[i], state["board"][i]
            if mark == ".":
                content = f'<a href="{vote_link(state, cell)}"><b>{cell}</b></a>'
            else:
                content = f'<img src="assets/mark-{mark.lower()}.png" width="28" alt="{cell} {mark}">'
            lines.append(f'      <td width="64" height="54" align="center">{content}</td>')
        lines.append("    </tr>")
    lines.extend([
        "  </tbody>",
        "</table>",
        "",
        f'<p align="center">{state["message"]}</p>',
        "",
        '<p align="center">Pick a square and submit the prefilled GitHub issue to vote.<br>',
        "Once a day, X takes the most popular square and O replies. Ties are random.",
        "The bot plays for X during quiet rounds.</p>",
    ])
    before, rest = README.read_text().split(START)
    _, after = rest.split(END)
    README.write_text(before + START + "\n" + "\n".join(lines) + "\n" + END + after)


def run():
    state = json.loads(STATE.read_text())
    if sys.argv[1:] == ["--render"]:
        render(state)
        return
    pages = subprocess.check_output([
        "gh", "api", "--paginate", "--slurp",
        f"repos/{REPO}/issues?state=open&per_page=100",
    ])
    votes, consumed = tally(state, (issue for page in json.loads(pages) for issue in page))
    if play(state, votes):
        STATE.write_text(json.dumps(state, indent=2) + "\n")
        render(state)
        subprocess.run(["git", "add", str(README), str(STATE)], check=True)
        subprocess.run(["git", "commit", "-m", "Update the tic-tac-toe board"], check=True)
        subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)
    # Keep ballots open until the board is published, even if the push fails.
    for number in consumed:
        subprocess.run([
            "gh", "api", "--method", "PATCH", f"repos/{REPO}/issues/{number}",
            "-f", "state=closed", "-f", "state_reason=completed", "--silent",
        ], check=True)


if __name__ == "__main__":
    run()
