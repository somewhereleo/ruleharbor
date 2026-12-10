from urllib.parse import parse_qsl
import unittest

from ruleharbor import Failure, Success, choice, object_schema, validate, validate_fields


class ChoiceTests(unittest.TestCase):
    def test_exact_choices_in_query_fields(self):
        schema = object_schema({"status": choice("draft", "published")})
        result = validate_fields(schema, parse_qsl("status=draft"))
        self.assertIsInstance(result, Success)
        self.assertEqual(result.data, {"status": "draft"})
        rejected = validate(schema, {"status": "Draft"})
        self.assertIsInstance(rejected, Failure)
        self.assertEqual((rejected.issues[0].path, rejected.issues[0].code), (("status",), "choice"))
