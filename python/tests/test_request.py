import unittest

from ruleharbor import RequestSchemas, array, number, object_schema, string, validate_request, validation_error_body


class RequestTests(unittest.TestCase):
    def test_sources_and_shared_issue_budget(self):
        schema = RequestSchemas(object_schema({"id": string()}), object_schema({"id": array(string())}),
                                object_schema({"id": number()}))
        query = [("id", "first"), ("id", "second")]
        result = validate_request(schema, params={"id": "route"}, query=query, body={"id": 4}, repeated={"id": "array"})
        self.assertEqual((result.data.params, result.data.query, result.data.body),
                         ({"id": "route"}, {"id": ["first", "second"]}, {"id": 4}))
        result = validate_request(schema, params={}, query=query, body={}, max_issues=2)
        self.assertEqual([issue["path"] for issue in validation_error_body(result)["issues"]], ["/params/id", "/query"])
        self.assertTrue(result.truncated)
        result = validate_request(schema, params={}, query=query, body={}, repeated={"id": "array"})
        self.assertEqual([issue["path"] for issue in validation_error_body(result)["issues"]], ["/params/id", "/body/id"])
