import asyncio
import json

from ruleharbor import Failure, object_schema, preprocess, string, validate_fields_async, validation_error_body


async def main():
    schema = object_schema({
        "name": preprocess(string(min_length=3), lambda value: value.strip().lower() if isinstance(value, str) else value),
    })
    existing = {"taken"}

    async def inspect(value, issue):
        if value["name"] in existing:
            issue(("name",), "Name is already in use.")

    result = await validate_fields_async(schema, [("name", " TAKEN ")], inspect)
    print(json.dumps(validation_error_body(result) if isinstance(result, Failure) else result.data))


if __name__ == "__main__":
    asyncio.run(main())
