import unittest

from ruleharbor import check, group_issues, nullable, number, object_schema, optional, patch_object, string, validate


class PatchTests(unittest.TestCase):
    def test_submitted_fields_and_merged_constraints(self):
        shape = {"start": number(), "end": number(), "note": nullable(string())}
        patch = patch_object(shape)

        def compare(value, issue):
            if value["end"] < value["start"]:
                issue(("end",), "End must follow start.")

        complete = check(object_schema(shape), compare)
        result = validate(patch, {"end": 4, "note": None})
        self.assertEqual(result.data, {"end": 4, "note": None})
        self.assertEqual(validate(patch, {}).data, {})
        self.assertEqual(group_issues(validate(complete, {"start": 5, **result.data}).issues)["/end"][0].code, "custom")

    def test_errors_and_optional_nullable_fields(self):
        patch = patch_object({"count": number(), "nested": object_schema({"value": string()})})
        result = validate(patch, {"extra": True, "count": None, "nested": {}})
        self.assertEqual({path: issues[0].code for path, issues in group_issues(result.issues).items()}, {
            "/extra": "unknown_key", "/count": "type", "/nested/value": "required",
        })
        self.assertEqual(validate(object_schema({"note": nullable(optional(string()))}), {}).data, {})
