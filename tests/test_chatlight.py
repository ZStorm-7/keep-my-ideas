import subprocess
import os
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import chatlight


class Report(unittest.TestCase):
    def test_write_change_close(self):
        with tempfile.TemporaryDirectory() as home:
            file = Path(home) / ".chatlight" / "chats" / "a.json"
            chatlight.main(["--id", "a", "--tool", "Cursor", "--state", "needs-you", "--why", "a question"], home)
            self.assertEqual(json.loads(file.read_text())["why"], "a question")
            chatlight.main(["--id", "a", "--state", "working"], home)
            chat = json.loads(file.read_text())
            self.assertEqual((chat["tool"], chat["state"], "why" in chat), ("Cursor", "working", False))
            chatlight.main(["--id", "a", "--close"], home)
            self.assertFalse(file.exists())

    def test_an_id_cannot_leave_the_folder(self):
        with tempfile.TemporaryDirectory() as home, self.assertRaises(SystemExit):
            chatlight.main(["--id", "../x", "--state", "done"], home)


if __name__ == "__main__":
    unittest.main()


class Connectors(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts", "chatlight.py")

    def hook(self, which, given):
        ran = subprocess.run([sys.executable, self.script, "--hook", which], input=given if isinstance(given, str) else json.dumps(given),
                             capture_output=True, text=True, env={**os.environ, "HOME": self.home, "USERPROFILE": self.home})
        self.assertEqual((ran.returncode, ran.stdout.strip()), (0, "{}"))

    def chat(self, name):
        with open(os.path.join(self.home, ".chatlight", "chats", name + ".json"), encoding="utf-8") as file:
            return json.load(file)

    def test_cursor_and_copilot_report_a_chat(self):
        self.hook("cursor:beforeSubmitPrompt", {"conversation_id": "c1", "prompt": "fix the cart", "workspace_roots": ["/x/shop"]})
        self.hook("cursor:postToolUse", {"conversation_id": "c1"})
        for _ in range(3):
            self.hook("cursor:postToolUseFailure", {"conversation_id": "c1", "tool_name": "Shell", "error_message": "exit 1"})
        chat = self.chat("cursor-c1")
        self.assertEqual((chat["state"], chat["asked"], chat["worked"], chat["failed"], chat["cwd"]), ("stuck", "fix the cart", 1, 3, "/x/shop"))
        self.hook("cursor:stop", {"conversation_id": "c1", "status": "completed"})
        self.assertEqual(self.chat("cursor-c1")["state"], "done")
        self.hook("copilot:notification", {"sessionId": "s2", "notification_type": "permission_prompt", "message": "Run npm test?"})
        self.assertEqual(self.chat("copilot-s2")["state"], "needs-you")
        self.hook("copilot:sessionEnd", {"sessionId": "s2"})
        self.assertFalse(os.path.exists(os.path.join(self.home, ".chatlight", "chats", "copilot-s2.json")))

    def test_a_broken_hook_input_still_lets_the_agent_carry_on(self):
        self.hook("cursor:postToolUse", "not json")
        self.hook("cursor:nonsense", "{}")

    def test_setup_keeps_other_hooks_and_can_be_run_twice(self):
        cursor = os.path.join(self.home, ".cursor", "hooks.json")
        os.makedirs(os.path.dirname(cursor))
        with open(cursor, "w") as file:
            json.dump({"version": 1, "hooks": {"stop": [{"command": "./mine.sh"}]}}, file)
        env = {**os.environ, "HOME": self.home, "USERPROFILE": self.home}
        env.pop("COPILOT_HOME", None)
        for agent in ("cursor", "cursor", "copilot", "opencode"):
            subprocess.run([sys.executable, self.script, "--setup", agent], check=True, capture_output=True, env=env)
        with open(cursor) as file:
            hooks = json.load(file)["hooks"]
        self.assertEqual([h["command"] for h in hooks["stop"]][0], "./mine.sh")
        self.assertEqual(len(hooks["stop"]), 2)
        self.assertNotIn("preToolUse", hooks)
        self.assertTrue(os.path.isfile(os.path.join(self.home, ".copilot", "hooks", "chatlight.json")))
        self.assertTrue(os.path.isfile(os.path.join(self.home, ".config", "opencode", "plugins", "chatlight.js")))
