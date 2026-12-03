# Security policy

## Reporting a vulnerability

Please do not report security problems in public issues or pull requests.

Report them privately through GitHub:
[Report a vulnerability](https://github.com/bozlurrahman/vue-graphql-explorer/security/advisories/new). Include
the steps to reproduce, the affected version, and the impact you expect.

We aim to:

- acknowledge a report within 7 days
- agree on a fix and a release date with you
- credit you in the release notes, unless you prefer not to be named

## Supported versions

Only the latest published version gets security fixes. While the package is 0.x, upgrade to the newest minor
version.

## Scope

The explorer runs in the host application's page and handles the host's credentials. Reports we are especially
interested in:

- **Credentials:**
  - credential headers written to `localStorage`, logs or history
  - host `headers` sent to an endpoint whose origin differs from the `url` prop
- **Script injection:** script running from schema text (descriptions, deprecation reasons) or from responses.
- **Published package:** anything in the npm tarball that should not be there.
