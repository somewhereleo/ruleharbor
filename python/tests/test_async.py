import unittest

from ruleharbor import object_schema, preprocess, string, validate_async, validate_fields_async


class AsyncValidationTests(unittest.IsolatedAsyncioTestCase):
    async def test_only_valid_input_reaches_async_checks(self):
        schema = object_schema({"name": preprocess(string(min_length=2),
                               lambda value: value.strip().lower() if isinstance(value, str) else value)})
        calls = []

        async def inspect(value, report):
            calls.append(value["name"])
            if value["name"] == "taken":
                report(("name",), "Name is taken.")
                report(("name",), "Choose a different name.")

        self.assertFalse((await validate_async(schema, {"name": ""}, inspect)).ok)
        self.assertEqual(calls, [])
        result = await validate_fields_async(schema, [("name", " TAKEN ")], inspect, max_issues=1)
        self.assertEqual(calls, ["taken"])
        self.assertTrue(result.truncated)
        self.assertEqual(result.issues[0].path, ("name",))

        async def unavailable(value, report):
            raise RuntimeError("Service unavailable.")

        with self.assertRaisesRegex(RuntimeError, "Service unavailable"):
            await validate_async(schema, {"name": "ready"}, unavailable)
