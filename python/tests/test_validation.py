import unittest

from ruleharbor import Failure, Success, array, boolean, email, number, object_schema, optional, phone, refine, string, url, validate


class ValidationTests(unittest.TestCase):
    def test_typed_values_and_unknown_fields(self):
        schema = object_schema({
            "email": email(), "seats": number(integer=True, coerce=True),
            "name": optional(string(trim=True)),
        })
        self.assertEqual(validate(schema, {"email": "user@example.com", "seats": "2", "extra": 1}),
                         Success({"email": "user@example.com", "seats": 2}))
        self.assertEqual(validate(boolean(coerce=True), "false"), Success(False))
        self.assertIsInstance(validate(number(), True), Failure)

    def test_paths_do_not_echo_input(self):
        schema = object_schema({"contacts": array(object_schema({"email": email(), "phone": phone()}))},
                               unknown_keys="reject")
        result = validate(schema, {"contacts": [{"email": "private value"}], "private key": 1})
        self.assertIsInstance(result, Failure)
        self.assertEqual([(x.path, x.code) for x in result.issues], [
            ((), "unknown_key"), (("contacts", 0, "email"), "format"),
            (("contacts", 0, "phone"), "required"),
        ])
        self.assertNotIn("private", repr(result))

    def test_custom_rules_and_array_limits(self):
        schema = object_schema({"count": refine(optional(number()), lambda value: value > 0)})
        self.assertEqual(validate(schema, {}), Success({}))
        self.assertIsInstance(validate(schema, {"count": 0}), Failure)
        self.assertIsInstance(validate(array(number(), max_length=1), [1, 2]), Failure)
        self.assertIsInstance(validate(optional(string()), None), Failure)

    def test_formats_and_number_coercion(self):
        self.assertEqual(validate(phone(), "+12025550134"), Success("+12025550134"))
        self.assertIsInstance(validate(phone(), "202-555-0134"), Failure)
        self.assertIsInstance(validate(url(), "https://user:secret@example.com"), Failure)
        self.assertIsInstance(validate(url(), "https://example.com:invalid"), Failure)
        self.assertEqual(validate(url(), "https://example.com/path"), Success("https://example.com/path"))
        self.assertIsInstance(validate(number(coerce=True), "0x10"), Failure)
        self.assertIsInstance(validate(number(integer=True), 1.2), Failure)
