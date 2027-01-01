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
