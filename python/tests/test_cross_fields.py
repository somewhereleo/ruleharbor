import unittest

from ruleharbor import check, group_issues, object_schema, optional, required_when, string, validate_fields


class CrossFieldsTests(unittest.TestCase):
    def test_form_fields_and_pointer_escaping(self):
        schema = object_schema({"name": string(), "confirm": optional(string()), "tax/id": optional(string())})
        required = required_when(schema, "tax/id", lambda data: data["name"] == "business")
        rejected = validate_fields(required, [("name", "business")])
        self.assertEqual(group_issues(rejected.issues)["/tax~1id"][0].code, "required")

        def compare(data, add):
            if data["name"] != data.get("confirm"):
                add(("confirm",), "Confirmation must match.")

        rejected = validate_fields(check(schema, compare), [("name", "a"), ("confirm", "b")])
        self.assertEqual(group_issues(rejected.issues)["/confirm"][0].message, "Confirmation must match.")
