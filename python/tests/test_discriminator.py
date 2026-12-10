import unittest

from ruleharbor import array, discriminated_object, group_issues, object_schema, string, validate, validate_fields


class DiscriminatorTests(unittest.TestCase):
    def test_strict_forms_and_nested_issues(self):
        contact = discriminated_object("type", {"email": {"address": string()}, "sms": {"phone": string()}})
        form = validate_fields(contact, [("type", "email"), ("address", "user")])
        self.assertEqual(form.data, {"type": "email", "address": "user"})
        result = validate(object_schema({"contacts": array(contact)}), {
            "contacts": [{"type": "sms", "address": "wrong branch"}, {"type": "unknown"}, {}],
        })
        self.assertEqual({key: issues[0].code for key, issues in group_issues(result.issues).items()}, {
            "/contacts/0/address": "unknown_key", "/contacts/0/phone": "required",
            "/contacts/1/type": "choice", "/contacts/2/type": "required",
        })

    def test_invalid_discriminator_and_branch_definition(self):
        schema = discriminated_object("type", {"sms": {}})
        self.assertEqual(validate(schema, {"type": 1}).issues[0].code, "type")
        with self.assertRaises(ValueError):
            discriminated_object("type", {"sms": {"type": string()}})
