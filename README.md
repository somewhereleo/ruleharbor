# Ruleharbor

Ruleharbor validates requests, forms, and structured application data in TypeScript and Python. Each implementation installs and runs independently.

| Platform | Package | Implementation |
| --- | --- | --- |
| Node.js 20+ | [ruleharbor on npm](https://www.npmjs.com/package/ruleharbor) | [TypeScript](typescript/README.md) |
| Python 3.10+ | [ruleharbor on PyPI](https://pypi.org/project/ruleharbor/) | [Python](python/README.md) |

## Install

For JavaScript and TypeScript:

```sh
npm install ruleharbor
```

For Python:

```sh
python -m pip install ruleharbor
```

## Migrating from Valira

Ruleharbor continues the Valira validation library under a new name. The first Ruleharbor release, 0.10.0, follows Valira 0.9.0. Update the dependency and replace `valira` with `ruleharbor` in your imports. Existing Valira releases remain available on [npm](https://www.npmjs.com/package/valira) and [PyPI](https://pypi.org/project/valira/).

## License

[MIT](LICENSE)
