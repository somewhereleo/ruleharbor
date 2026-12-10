import unittest
from urllib.parse import parse_qsl

from ruleharbor import Failure, Success, array, number, object_schema, optional, refine, string, validate, validate_fields


class FieldTests(unittest.TestCase):
    def test_rejects_duplicate_keys_without_reflecting_input(self):
        schema = object_schema({"page": optional(number(coerce=True))})
        result = validate_fields(schema, parse_qsl("private=first&private=second&private=third"))
        self.assertIsInstance(result, Failure)
        self.assertEqual([(issue.path, issue.code) for issue in result.issues], [((), "duplicate_field")])
        self.assertNotIn("private", repr(result))

    def test_first_last_and_array_policies(self):
        schema = object_schema({"first": string(), "last": string(), "tags": array(string())})
        policy = {"first": "first", "last": "last", "tags": "array"}
        for extra, tags in [("", ["blue"]), ("&tags=green", ["blue", "green"])]:
            entries = parse_qsl("first=a&first=b&last=x&last=y&tags=blue" + extra)
            self.assertEqual(validate_fields(schema, entries, repeated=policy),
                             Success({"first": "a", "last": "y", "tags": tags}))

    def test_entry_limit_and_non_text_input(self):
        schema = object_schema({"page": optional(number(coerce=True))})
        result = validate_fields(schema, [("upload", b"private")])
        self.assertIsInstance(result, Failure)
        self.assertEqual(result.issues[0].code, "type")
        self.assertNotIn("private", repr(result))

        inspected = 0
        def pairs():
            nonlocal inspected
            while True:
                inspected += 1
                yield "page", str(inspected)

        result = validate_fields(schema, pairs(), repeated={"page": "first"}, max_fields=2)
        self.assertIsInstance(result, Failure)
        self.assertEqual(result.issues[0].code, "max")
        self.assertEqual(inspected, 3)

    def test_issue_limits_and_application_exceptions(self):
        schema = object_schema({"data": array(number())})
        result = validate(schema, {"data": ["a", "b", "c"]}, max_issues=1)
        self.assertIsInstance(result, Failure)
        self.assertTrue(result.truncated)
        self.assertEqual([issue.path for issue in result.issues], [("data", 0)])
        exact = validate(schema, {"data": ["a"]}, max_issues=1)
        self.assertIsInstance(exact, Failure)
        self.assertFalse(exact.truncated)
        fields = validate_fields(schema, parse_qsl("a=x&a=y&b=x&b=y"), max_issues=1)
        self.assertIsInstance(fields, Failure)
        self.assertTrue(fields.truncated)
        with self.assertRaises(ValueError):
            validate(schema, {}, max_issues=0)

        def fail(value):
            raise RuntimeError("Application error.")

        with self.assertRaisesRegex(RuntimeError, "Application error"):
            validate(refine(string(), fail), "text", max_issues=1)
