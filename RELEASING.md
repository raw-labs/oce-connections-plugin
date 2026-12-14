# Packages and releases

The public successor repository is `raw-labs/oce-connections-plugin`. Its
package is `@raw-labs/oce-connections-plugin`. The original Gateway plugin has
its own repository and package. This successor keeps the inherited version
history. Gateway deployments need a fresh enrollment through OCE when
moving to the successor.

`package.json` owns the version. Release Please opens the release PR and
maintains the changelog and tag. The bootstrap SHA starts the successor's
first release notes after the fork point. Review the release PR after its required
`verify` check passes. CI and publication run on RAW Labs' Depot Linux ARM
runners with the pinned Node and pnpm toolchains and the frozen lockfile.

Run `pnpm check`, `pnpm build` and `pnpm inspect:package` locally. The tarball
includes the built remote MCP service, the catalog, OAuth constants, a sample
configuration and notices. Install the public tarball with npm to resolve
runtime dependencies. Follow the [operator guide](README.md) to start it.
The OCE Plugins page imports the deployed HTTPS URL.

The Release workflow verifies the tagged build and publishes the same tarball
to the private GitHub Packages package and the public GitHub Release. It uses
the workflow token. The registry package must already exist and report private
visibility before publication. A missing or non-private package stops the job.
After publishing, the workflow checks visibility, repository linkage and bytes.
Public release archives require no registry credentials to download.

For v0.4.0, GitHub reported public registry visibility after the first
publication. The workflow stopped before attaching the release archive.
Use the [tagged build instructions](README.md#run-the-service) for this version.
Future registry publication requires a private destination.

A failed publication can be resumed from the Release workflow with the
existing tag. Published versions and archives are immutable. Consumer
workflows need `packages: read` and access to the package in its **Manage
Actions access** settings. Local registry consumers need a classic PAT with
`read:packages` and applicable organization SSO authorization.

CI has read-only permissions for contributor PRs. Keep release jobs confined
to main and maintainer dispatch. Enable secret scanning, push protection and
private vulnerability reporting.
