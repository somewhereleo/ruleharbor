# ruleharbor development

The first release validates values that applications have already extracted from requests, forms, or JSON. The core is framework-independent, returns typed data, and reports issues without echoing raw input.

| Release | Planned scope |
| --- | --- |
| 0.1.0 | Primitive and composite schemas, format checks, coercion, and custom rules |
| 0.2.0 | Form and query field helpers, repeated-field policies, and schema-wide issue limits |
| Later | Evaluate richer schema composition and message localization based on feedback |

Release verification covers the actual tarball, both module formats, TypeScript inference, and a Node HTTP application that validates query and form input.
