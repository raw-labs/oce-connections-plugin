# Changelog

## [0.4.0](https://github.com/raw-labs/oce-connections-plugin/compare/v0.3.1...v0.4.0) (2026-12-14)


### ⚠ BREAKING CHANGES

* serve grant-specific tools and paged receipts over Streamable HTTP
* bind consent and grants to registered MCP resources and action policies
* retire CLI and image overlays for remote MCP
* Start fresh with service-owned OAuth grants and SQLite, and enroll existing Gateway accounts again through OCE.

### Features

* bind consent and grants to registered MCP resources and action policies ([00993db](https://github.com/raw-labs/oce-connections-plugin/commit/00993db4e9c793ccf6b6f8ffef25647749577426))
* bundle Connections for the OCE pilot ([af84f11](https://github.com/raw-labs/oce-connections-plugin/commit/af84f1129859f3142fc1c14ec9316ff7c24f174e))
* enroll Composio accounts with confidential OAuth ([602b53c](https://github.com/raw-labs/oce-connections-plugin/commit/602b53ce00db46b17bef30493557588b1cb9d6a2))
* expose Connections OAuth metadata and dev registration ([448a732](https://github.com/raw-labs/oce-connections-plugin/commit/448a732b1f63cfc674b82fd798347a40aecae482))
* scope action dispatch and receipts to OAuth grants ([bf15d25](https://github.com/raw-labs/oce-connections-plugin/commit/bf15d25d53752ef0d39fb0e2a24bb339321c5416))
* serve grant-specific tools and paged receipts over Streamable HTTP ([b1bbd68](https://github.com/raw-labs/oce-connections-plugin/commit/b1bbd688dc20b3e447177619cc0130176ffc62c6))
* ship one native Connections CLI and skill ([5fe4c73](https://github.com/raw-labs/oce-connections-plugin/commit/5fe4c73ae6c6a56b799baeb6698028bccaa8d96a))


### Bug Fixes

* bound pending enrollments and dispatch work ([1ba4858](https://github.com/raw-labs/oce-connections-plugin/commit/1ba4858579160896615e0a5d0ca56105df59d56a))
* pin enrollments to each OAuth client connector ([e055609](https://github.com/raw-labs/oce-connections-plugin/commit/e055609ca0827b81d856816e166660b595b35803))
* preserve receipt identity and Unicode pages ([d928f6c](https://github.com/raw-labs/oce-connections-plugin/commit/d928f6caa71dfe40577370809d61eb9206846ff4))
* require Composio callback proof for account enrollment ([ed8970e](https://github.com/raw-labs/oce-connections-plugin/commit/ed8970ec6caf64319d92ad79902453a763f691e9))
* revoke action grants without waiting for dispatch ([c5f6161](https://github.com/raw-labs/oce-connections-plugin/commit/c5f61610556e7da3e71ac66213551f47a55f774d))
* update Zod to the patched validation release ([4ea461c](https://github.com/raw-labs/oce-connections-plugin/commit/4ea461cfe48f187cdae69cad758760226a7b499c))
* validate actions against the discovered catalog ([9a38ed9](https://github.com/raw-labs/oce-connections-plugin/commit/9a38ed9a368c30478e3563c6bf9fa05b3b93fee8))


### Performance Improvements

* index dispatch result expiry ([da8757a](https://github.com/raw-labs/oce-connections-plugin/commit/da8757a3efe011524c46a8eeb5b87db46252d26d))


### Documentation

* document managed MCP installation and the Connections trial ([04b0c5b](https://github.com/raw-labs/oce-connections-plugin/commit/04b0c5be7a68626b5a045a41d0badecbc3d33062))


### Code Refactoring

* retire CLI and image overlays for remote MCP ([df667e5](https://github.com/raw-labs/oce-connections-plugin/commit/df667e51bf57fbe47d107a98ef3047d789196bcf))

## [0.3.1](https://github.com/raw-labs/openclaw-connections/compare/v0.3.0...v0.3.1) (2026-11-19)


### Features

* add Google Search Console and Bing Webmaster Tools ([#23](https://github.com/raw-labs/openclaw-connections/issues/23)) ([2fb288a](https://github.com/raw-labs/openclaw-connections/commit/2fb288adefd59cd3042349205453638ef3d99075))

## [0.3.0](https://github.com/raw-labs/openclaw-connections/compare/v0.2.4...v0.3.0) (2026-11-19)


### Features

* add PostHog support ([#21](https://github.com/raw-labs/openclaw-connections/issues/21)) ([fbdfdc2](https://github.com/raw-labs/openclaw-connections/commit/fbdfdc24cf5587e796b077b549f5327ac89ee3ab))

## [0.2.4](https://github.com/raw-labs/openclaw-connections/compare/v0.2.3...v0.2.4) (2026-11-06)


### Bug Fixes

* correct RAW Labs SA ownership and remove obsolete references ([#18](https://github.com/raw-labs/openclaw-connections/issues/18)) ([847b22b](https://github.com/raw-labs/openclaw-connections/commit/847b22b3c6bc99b6469c5459e9dd4d7c599cd2da))
* remove OpenClaw compatibility ceiling ([#20](https://github.com/raw-labs/openclaw-connections/issues/20)) ([b01dee0](https://github.com/raw-labs/openclaw-connections/commit/b01dee0680cc9c4114b937d7951710c81ae64e2e))

## [0.2.3](https://github.com/raw-labs/openclaw-connections/compare/v0.2.2...v0.2.3) (2026-10-13)


### Bug Fixes

* remove cancelled connections in one action ([#15](https://github.com/raw-labs/openclaw-connections/issues/15)) ([c42783e](https://github.com/raw-labs/openclaw-connections/commit/c42783ed972846a506a8b14cb9fd0c40970d707e))

## [0.2.2](https://github.com/raw-labs/openclaw-connections/compare/v0.2.1...v0.2.2) (2026-10-12)


### Bug Fixes

* distinguish unavailable runtime from missing credentials ([#13](https://github.com/raw-labs/openclaw-connections/issues/13)) ([4ea166c](https://github.com/raw-labs/openclaw-connections/commit/4ea166c3cc9c031744020f6ad2015f1aea65dd0b))

## [0.2.1](https://github.com/raw-labs/openclaw-connections/compare/v0.2.0...v0.2.1) (2026-10-12)


### Bug Fixes

* qualify the OCE-pinned OpenClaw source host ([f038323](https://github.com/raw-labs/openclaw-connections/commit/f03832369a6248d25b63ace194df6973d1abc273))

## [0.2.0](https://github.com/raw-labs/openclaw-connections/compare/v0.1.1...v0.2.0) (2026-10-12)


### ⚠ BREAKING CHANGES

* Requires OpenClaw 2026.10.2 and starts with fresh native state. Existing custom SQLite records are neither imported nor deleted; this cutover is intended for fresh/test installations.

### Features

* use native retained plugin state ([bc1e777](https://github.com/raw-labs/openclaw-connections/commit/bc1e777989603779714f4944af14dc36801f1b68))

## [0.1.1](https://github.com/raw-labs/openclaw-connections/compare/v0.1.0...v0.1.1) (2026-10-10)


### Bug Fixes

* keep Connections available when capability secrets are missing ([#6](https://github.com/raw-labs/openclaw-connections/issues/6)) ([0d9248b](https://github.com/raw-labs/openclaw-connections/commit/0d9248b1f789aa72c663570011bff70742716586))

## 0.1.0 (2026-10-07)


### Features

* prepare private plugin releases and native verification ([ed76020](https://github.com/raw-labs/openclaw-connections/commit/ed7602010f7167391386c4be7ca30ddbc19787e9))


### Bug Fixes

* verify packed tools, documentation and private releases ([ff52647](https://github.com/raw-labs/openclaw-connections/commit/ff5264777fd688649ce2dd16e41d0beca3a54570))
