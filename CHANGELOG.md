## [5.4.0](https://github.com/improvemess/habits-connect/compare/v5.3.0...v5.4.0) (2026-12-14)

* keep the share management tests off the network ([#117](https://github.com/improvemess/habits-connect/issues/117)) ([fd6f7d0](https://github.com/improvemess/habits-connect/commit/fd6f7d0b8ab74d608ccc2f15c39035d79e8b6ec6)), closes [#116](https://github.com/improvemess/habits-connect/issues/116)

### Features

* show joint habits ([#121](https://github.com/improvemess/habits-connect/issues/121)) ([89c853a](https://github.com/improvemess/habits-connect/commit/89c853a257abe819db582fc25a119f79a9c3926e)), closes [#120](https://github.com/improvemess/habits-connect/issues/120)

## [5.3.0](https://github.com/improvemess/habits-connect/compare/v5.2.0...v5.3.0) (2026-12-13)

### Features

* take the caller's today and list target and today's entry ([#115](https://github.com/improvemess/habits-connect/issues/115)) ([f17b8a6](https://github.com/improvemess/habits-connect/commit/f17b8a62dcaeed28b2c71cfb36d9302d27de06db)), closes [#109](https://github.com/improvemess/habits-connect/issues/109) [#112](https://github.com/improvemess/habits-connect/issues/112)

## [5.2.0](https://github.com/improvemess/habits-connect/compare/v5.1.0...v5.2.0) (2026-12-13)

### Features

* fixed public OAuth client for Home Assistant ([#114](https://github.com/improvemess/habits-connect/issues/114)) ([c39fdfc](https://github.com/improvemess/habits-connect/commit/c39fdfc7268e660db6ee3dc3c770bc3d231d1174)), closes [#110](https://github.com/improvemess/habits-connect/issues/110)

## [5.1.0](https://github.com/improvemess/habits-connect/compare/v5.0.0...v5.1.0) (2026-12-13)

### Features

* GET /api/v1/me with a stable account id ([#113](https://github.com/improvemess/habits-connect/issues/113)) ([00ca361](https://github.com/improvemess/habits-connect/commit/00ca361ec1a47b9f520888cb1b4fd6b6fa85dc05)), closes [#108](https://github.com/improvemess/habits-connect/issues/108)

## [5.0.0](https://github.com/improvemess/habits-connect/compare/v4.0.0...v5.0.0) (2026-12-13)

### ⚠ BREAKING CHANGES

* renamed to habits-connect (image ghcr.io/improvemess/habits-connect). New key derivation strings: existing vaults, tokens and client registrations are not carried over. The friend is named "Connected service" and the default habits-server is https://share.habits.improvemess.com.

  🤖 Generated with [Claude Code](https://claude.com/claude-code)

### Features

* habits-connect, connected service and new domain ([#107](https://github.com/improvemess/habits-connect/issues/107)) ([a64fc08](https://github.com/improvemess/habits-connect/commit/a64fc08f7f29f26d4a393b60bc166df122927742)), closes [#95](https://github.com/improvemess/habits-connect/issues/95) [#96](https://github.com/improvemess/habits-connect/issues/96) [#97](https://github.com/improvemess/habits-connect/issues/97) [#98](https://github.com/improvemess/habits-connect/issues/98) [#101](https://github.com/improvemess/habits-connect/issues/101)

## [4.0.0](https://github.com/improvemess/habits-mcp-server/compare/v3.12.1...v4.0.0) (2026-12-13)

### ⚠ BREAKING CHANGES

* Vaults in the old v1 format are not read anymore, and shares that came from invite links are removed. The tools remove_share and delete_all_shares are now habits_share_remove and habits_share_delete_all, and the list_shares alias is gone. A token with habits-share:read now accepts newly shared habits.

### Features

* HTTP API and cleanup of legacy formats ([#94](https://github.com/improvemess/habits-mcp-server/issues/94)) ([3b6b6b8](https://github.com/improvemess/habits-mcp-server/commit/3b6b6b86719d17fe2f041d7e5c6bfb6a2f366bc2)), closes [#74](https://github.com/improvemess/habits-mcp-server/issues/74) [#75](https://github.com/improvemess/habits-mcp-server/issues/75) [#76](https://github.com/improvemess/habits-mcp-server/issues/76) [#77](https://github.com/improvemess/habits-mcp-server/issues/77) [#78](https://github.com/improvemess/habits-mcp-server/issues/78) [#79](https://github.com/improvemess/habits-mcp-server/issues/79) [#80](https://github.com/improvemess/habits-mcp-server/issues/80) [#81](https://github.com/improvemess/habits-mcp-server/issues/81) [#82](https://github.com/improvemess/habits-mcp-server/issues/82) [#83](https://github.com/improvemess/habits-mcp-server/issues/83) [#84](https://github.com/improvemess/habits-mcp-server/issues/84), references [#84](https://github.com/improvemess/habits-mcp-server/issues/84)

## [3.12.1](https://github.com/improvemess/habits-mcp-server/compare/v3.12.0...v3.12.1) (2026-12-12)

### Bug Fixes

* say in web pages and docs that entries can be recorded if the owner allows it ([#72](https://github.com/improvemess/habits-mcp-server/issues/72)) ([62fab23](https://github.com/improvemess/habits-mcp-server/commit/62fab235ddbb3c9cef2a24ce7bd940aaaf0f0fed))

## [3.12.0](https://github.com/improvemess/habits-mcp-server/compare/v3.11.0...v3.12.0) (2026-12-12)

### Features

* tool habits_share_write_status and pending days in entry results ([#73](https://github.com/improvemess/habits-mcp-server/issues/73)) ([f787d7e](https://github.com/improvemess/habits-mcp-server/commit/f787d7efcc2db68b7f162c9606b168fcf18025b3))

## [3.11.0](https://github.com/improvemess/habits-mcp-server/compare/v3.10.0...v3.11.0) (2026-12-12)

### Features

* tool habits_share_set_entry to record entries in shared habits ([#71](https://github.com/improvemess/habits-mcp-server/issues/71)) ([bb8932c](https://github.com/improvemess/habits-mcp-server/commit/bb8932c013d21794e61ab2953b383a2989867dc7))

## [3.10.0](https://github.com/improvemess/habits-mcp-server/compare/v3.9.0...v3.10.0) (2026-12-12)

### Features

* add OAuth scope habits-share:write with its own consent ([#70](https://github.com/improvemess/habits-mcp-server/issues/70)) ([ad31495](https://github.com/improvemess/habits-mcp-server/commit/ad314953edc25677c2a97c7c95bc41125eda473e))

## [3.9.0](https://github.com/improvemess/habits-mcp-server/compare/v3.8.0...v3.9.0) (2026-12-12)

### Features

* show a shared habit as a card in clients with MCP Apps ([#65](https://github.com/improvemess/habits-mcp-server/issues/65)) ([59f68f5](https://github.com/improvemess/habits-mcp-server/commit/59f68f5c2fa903479e0b624d56be07a88506ffeb)), closes [#53](https://github.com/improvemess/habits-mcp-server/issues/53)

## [3.8.0](https://github.com/improvemess/habits-mcp-server/compare/v3.7.0...v3.8.0) (2026-12-12)

### Features

* query habit entries by date and friend ([#63](https://github.com/improvemess/habits-mcp-server/issues/63)) ([830ae71](https://github.com/improvemess/habits-mcp-server/commit/830ae71fc4d60b18a94dc9a805f3d7465c81d3a1)), closes [#52](https://github.com/improvemess/habits-mcp-server/issues/52)

### Bug Fixes

* stop exporting an internal type that failed the lint job ([#64](https://github.com/improvemess/habits-mcp-server/issues/64)) ([e90d810](https://github.com/improvemess/habits-mcp-server/commit/e90d810eedab90b64124ae338e5f23baa15f3910))

## [3.7.0](https://github.com/improvemess/habits-mcp-server/compare/v3.6.0...v3.7.0) (2026-12-12)

### Features

* one list tool, clear next steps, titles and annotations ([#62](https://github.com/improvemess/habits-mcp-server/issues/62)) ([1c21be9](https://github.com/improvemess/habits-mcp-server/commit/1c21be9cac15fd0206b64d2df640be8c182c3418)), closes [#51](https://github.com/improvemess/habits-mcp-server/issues/51)

## [3.6.0](https://github.com/improvemess/habits-mcp-server/compare/v3.5.0...v3.6.0) (2026-12-12)

### Features

* confirm a friend request by comparing emojis ([#61](https://github.com/improvemess/habits-mcp-server/issues/61)) ([1d88a24](https://github.com/improvemess/habits-mcp-server/commit/1d88a24574a0e4c345a3050e36b622a8a98914f3)), closes [#50](https://github.com/improvemess/habits-mcp-server/issues/50)

## [3.5.0](https://github.com/improvemess/habits-mcp-server/compare/v3.4.0...v3.5.0) (2026-12-12)

### Features

* guide the /friend setup in steps and update the page by itself ([#60](https://github.com/improvemess/habits-mcp-server/issues/60)) ([84d26f9](https://github.com/improvemess/habits-mcp-server/commit/84d26f9dfa00c838403d77275a9777405fe2d1d6)), closes [#49](https://github.com/improvemess/habits-mcp-server/issues/49)

## [3.4.0](https://github.com/improvemess/habits-mcp-server/compare/v3.3.0...v3.4.0) (2026-12-12)

### Features

* shorten the consent page, add a copy button and sign /friend in on allow ([#59](https://github.com/improvemess/habits-mcp-server/issues/59)) ([bf45248](https://github.com/improvemess/habits-mcp-server/commit/bf452489c4a14970ea7b1745cacd337be44565c3))

## [3.3.0](https://github.com/improvemess/habits-mcp-server/compare/v3.2.0...v3.3.0) (2026-12-12)

### Features

* give the web pages one design with dark mode, mobile layout and German ([#58](https://github.com/improvemess/habits-mcp-server/issues/58)) ([c062014](https://github.com/improvemess/habits-mcp-server/commit/c06201487fe5fbde1dff64bc8228975850293a70))

## [3.2.0](https://github.com/improvemess/habits-mcp-server/compare/v3.1.0...v3.2.0) (2026-12-12)

### Features

* show who shared a habit, and its real name ([#57](https://github.com/improvemess/habits-mcp-server/issues/57)) ([d06b7e0](https://github.com/improvemess/habits-mcp-server/commit/d06b7e0562986c487e836d8467bfc3787a75b89a))

## [3.1.0](https://github.com/improvemess/habits-mcp-server/compare/v3.0.2...v3.1.0) (2026-12-12)

### Features

* use the neutral name "AI assistant" and let the user choose it ([#56](https://github.com/improvemess/habits-mcp-server/issues/56)) ([1d4dcad](https://github.com/improvemess/habits-mcp-server/commit/1d4dcad79a8076ee5b4bd4cfcabdb0558eca23b8))

## [3.0.2](https://github.com/improvemess/habits-mcp-server/compare/v3.0.1...v3.0.2) (2026-12-12)

### Bug Fixes

* keep /friend actions inside the card and label the fingerprint checkbox ([#55](https://github.com/improvemess/habits-mcp-server/issues/55)) ([8e56e94](https://github.com/improvemess/habits-mcp-server/commit/8e56e94ff91c16f3bd9eebc2f996a25f109b02f9))

## [3.0.1](https://github.com/improvemess/habits-mcp-server/compare/v3.0.0...v3.0.1) (2026-12-12)

### Bug Fixes

* use an existing default habits-server and explain unreachable servers ([#54](https://github.com/improvemess/habits-mcp-server/issues/54)) ([186df85](https://github.com/improvemess/habits-mcp-server/commit/186df858dd77f36ac4f820bf6080c726f73b8ee8))

## [3.0.0](https://github.com/improvemess/habits-mcp-server/compare/v2.0.0...v3.0.0) (2026-12-12)

### ⚠ BREAKING CHANGES

* the add_share tool, the /shares/add page, POST /shares/api/shares and
  ADD_SHARE_MAX_PER_HOUR are removed. Add this server as a friend via /friend instead. Listing and
  removing shares and deleting all data moved to /friend; existing invite shares keep working.
* tool calls of a token without habits-share:manage no longer process the grants
  inbox.

### Features

* redeem grants only with habits-share:manage, mark friends links with kind=mcp ([#42](https://github.com/improvemess/habits-mcp-server/issues/42)) ([729cbc0](https://github.com/improvemess/habits-mcp-server/commit/729cbc0d63426f542d88442463f36180bf1d7021))

## [2.0.0](https://github.com/improvemess/habits-mcp-server/compare/v1.9.0...v2.0.0) (2026-12-12)

### ⚠ BREAKING CHANGES

* the add_share tool, the /shares/add page, POST /shares/api/shares and
  ADD_SHARE_MAX_PER_HOUR are removed. Add this server as a friend via /friend instead. Listing and
  removing shares and deleting all data moved to /friend; existing invite shares keep working.

### Features

* remove invite links, friends grants are the only way to add shares ([#41](https://github.com/improvemess/habits-mcp-server/issues/41)) ([d5f1220](https://github.com/improvemess/habits-mcp-server/commit/d5f1220f674ce5796ae9db6879ebadc61c1939a0))

## [1.9.0](https://github.com/improvemess/habits-mcp-server/compare/v1.8.0...v1.9.0) (2026-12-11)

* document the friends path in the threat model, user guide and privacy statement ([#40](https://github.com/improvemess/habits-mcp-server/issues/40)) ([b4b68ab](https://github.com/improvemess/habits-mcp-server/commit/b4b68abc0a98139d2996e33d51ebe876a57efd73))

### Features

* add the /friend page with friends link, QR code and friend requests ([#37](https://github.com/improvemess/habits-mcp-server/issues/37)) ([af8b6b7](https://github.com/improvemess/habits-mcp-server/commit/af8b6b7f709dcd42a7bf9e6c15029a122d3e3650))
* deregister the identity and friendships when the user deletes their data ([#39](https://github.com/improvemess/habits-mcp-server/issues/39)) ([7eed1a9](https://github.com/improvemess/habits-mcp-server/commit/7eed1a918c9272a988a38b6fb509e0f9202223ce))
* process the grants inbox lazily and add shares automatically ([#38](https://github.com/improvemess/habits-mcp-server/issues/38)) ([349643f](https://github.com/improvemess/habits-mcp-server/commit/349643f5996dbec02e0a2f0672f4f9dd8346806e))
* register an identity on habits-server for the vault ([#36](https://github.com/improvemess/habits-mcp-server/issues/36)) ([aa9a509](https://github.com/improvemess/habits-mcp-server/commit/aa9a509a499dc9c70d37626405742fdd0cd867a7))

## [1.8.0](https://github.com/improvemess/habits-mcp-server/compare/v1.7.0...v1.8.0) (2026-12-11)

### Features

* report revoked and stale-key shares in the read tools ([#35](https://github.com/improvemess/habits-mcp-server/issues/35)) ([f86da2e](https://github.com/improvemess/habits-mcp-server/commit/f86da2e1c04781045dd739e251bef1f06d9bcd98))

## [1.7.0](https://github.com/improvemess/habits-mcp-server/compare/v1.6.0...v1.7.0) (2026-12-11)

### Features

* vault format v2 with identities, friends and share provenance ([#34](https://github.com/improvemess/habits-mcp-server/issues/34)) ([40c6ef5](https://github.com/improvemess/habits-mcp-server/commit/40c6ef56cc9275b89393571ffd3f3e6d2930a3a2))

## [1.6.0](https://github.com/improvemess/habits-mcp-server/compare/v1.5.0...v1.6.0) (2026-12-11)

* propose the MCP server as a friend with a friends link ([#23](https://github.com/improvemess/habits-mcp-server/issues/23)) ([10d4d0e](https://github.com/improvemess/habits-mcp-server/commit/10d4d0e8696c6ffe171e001cfb6a7d4e5792ce4f))

### Features

* update a share when a new invite for it is redeemed ([#33](https://github.com/improvemess/habits-mcp-server/issues/33)) ([b07d3dc](https://github.com/improvemess/habits-mcp-server/commit/b07d3dcdc65e9458aa286c448c6373f05f8eb5e1))

## [1.5.0](https://github.com/improvemess/habits-mcp-server/compare/v1.4.0...v1.5.0) (2026-12-11)

### Features

* add Docker deployment docs and the user guide ([#21](https://github.com/improvemess/habits-mcp-server/issues/21)) ([079f732](https://github.com/improvemess/habits-mcp-server/commit/079f732e30135122a3d7681a4fadec2be6f6d1b3))
* harden the public instance (limits, data deletion, cleanup) ([#22](https://github.com/improvemess/habits-mcp-server/issues/22)) ([ea873ed](https://github.com/improvemess/habits-mcp-server/commit/ea873ed22f0fc92089445dddfef19164b43e99f9))

## [1.4.0](https://github.com/improvemess/habits-mcp-server/compare/v1.3.0...v1.4.0) (2026-12-11)

### Features

* add the fragment-safe web page to add shares ([#20](https://github.com/improvemess/habits-mcp-server/issues/20)) ([226a6c9](https://github.com/improvemess/habits-mcp-server/commit/226a6c94cfcb177ad13b8fc03f6a358873df7f7e))

## [1.3.0](https://github.com/improvemess/habits-mcp-server/compare/v1.2.0...v1.3.0) (2026-12-11)

### Features

* add MCP tools to add, remove and list shares ([#19](https://github.com/improvemess/habits-mcp-server/issues/19)) ([c0ad392](https://github.com/improvemess/habits-mcp-server/commit/c0ad3923e12cf8be8ffb5f081b2ed6e0edbff110))
* add read tools backed by the user's vault ([#18](https://github.com/improvemess/habits-mcp-server/issues/18)) ([e09e04c](https://github.com/improvemess/habits-mcp-server/commit/e09e04cef4353e968a4f6cbb391ecdf6b939b120))

## [1.2.0](https://github.com/improvemess/habits-mcp-server/compare/v1.1.0...v1.2.0) (2026-12-11)

* drop references to the archived habits-share-server ([#17](https://github.com/improvemess/habits-mcp-server/issues/17)) ([79ff9e5](https://github.com/improvemess/habits-mcp-server/commit/79ff9e591212e00f8f7a9f0bbe296ebfaed79735))

### Features

* add OAuth 2.1 authorization and the consent page ([#16](https://github.com/improvemess/habits-mcp-server/issues/16)) ([2fc149e](https://github.com/improvemess/habits-mcp-server/commit/2fc149e375c9692597ba8b25c33f3f414800a561)), closes [#4](https://github.com/improvemess/habits-mcp-server/issues/4) [#5](https://github.com/improvemess/habits-mcp-server/issues/5)

## [1.1.0](https://github.com/improvemess/habits-mcp-server/compare/v1.0.0...v1.1.0) (2026-12-11)

### Features

* guard outbound share requests against SSRF and add a threat model ([#15](https://github.com/improvemess/habits-mcp-server/issues/15)) ([8a210e5](https://github.com/improvemess/habits-mcp-server/commit/8a210e59d82b1a9bd80c5ce67a32c3c0ef0bd0f4))

## 1.0.0 (2026-12-11)

* set up repository, CI and release pipeline ([#12](https://github.com/improvemess/habits-mcp-server/issues/12)) ([ccf75b0](https://github.com/improvemess/habits-mcp-server/commit/ccf75b0da14d3918bd0cde480c0fb795c789f5ac))

### Features

* add connect codes and the encrypted per-user vault ([#14](https://github.com/improvemess/habits-mcp-server/issues/14)) ([11093b2](https://github.com/improvemess/habits-mcp-server/commit/11093b21e6e48d2213d1170354147c18a9ea4817))
