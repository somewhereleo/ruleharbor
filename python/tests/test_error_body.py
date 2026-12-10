import unittest

from ruleharbor import array, object_schema, string, validate, validation_error_body


class ApiErrorTests(unittest.TestCase):
    def test_nested_paths_and_truncated_issues(self):
        result = validate(array(object_schema({"a/b~c": string()})), [{}, {}], max_issues=1)
        self.assertEqual(validation_error_body(result), {
            "error": "validation_failed",
            "issues": [{"path": "/0/a~1b~0c", "code": "required", "message": "A value is required."}],
            "truncated": True,
        })
