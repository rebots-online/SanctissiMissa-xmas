# Architecture amendment signoff ledger

One entry per operator decision executing an ARCHITECTURE.md amendment. Prose
in ARCHITECTURE.md alone is never an executed approval; this ledger is the
record the amendment-sequence gate (operator directive 2026-09-17, bound in
CLAUDE.md at `3021d442`) requires before CHECKLIST derivation and code.

## 2026-09-18 — Automatic Surge web publication (executed)

- **Amendment:** DOCS/ARCHITECTURE.md § "Automatic Surge web publication
  (operator request 2026-09-18)" — added at `e750f198`, drafted as "pending
  amendment signoff".
- **Operator directive (verbatim, 2026-09-18):** "Build the latest with
  working chatbot and mount at sanctissimissa.surge.sh"
- **Authorized by this entry:** executing that amendment end to end — the
  `web-deploy` release stage immediately after `web`, the standalone
  `deploy:web` command, `build:web` = build + publish, pinned Surge CLI
  dependency, SPA fallback, host-managed credentials, and exactly one minor
  increment performed once by the fresh-release stamp (no pre-stamp of the
  source edit). Live publication to `https://sanctissimissa.surge.sh` and
  verification of the served version are in scope. Existing release states
  from an earlier source are preserved via the existing restart/archive
  behavior, not silently migrated.
- **Reconciliation recorded with this signoff:** the amendment prose says the
  deploy command "requires `dist/index.html`" and "prepares the SPA fallback
  `dist/200.html`". Root `dist/` is the tracked release-artifact home
  (CC12/CC14) and never holds raw web-build output; the web build output
  directory is `dist-web/` (vite.config.ts `outDir`, gitignored via
  `dist-*/`). "The completed `dist` web output" therefore means
  `dist-web/index.html` and `dist-web/200.html`. This is a naming
  reconciliation of the same contract, not a scope change.
- **Still pending operator decisions:** none for this amendment. (Venice AI
  hosted-provider preference recorded in the 2026-09-18 handoff is noted,
  not executed: no hosted provider is authorized for SanctissiMissa by this
  entry, and the on-device default is unchanged.)

## 2026-09-18 — Orientation geometry, feedback plane, universal default model (executed)

- **Amendment:** DOCS/ARCHITECTURE.md § "Orientation geometry, feedback plane,
  and universal default model amendment (2026-09-18)".
- **Operator directives (verbatim, 2026-09-18, this session):** "move the
  'Orientation walk-through' notification at the bottom left somewhere
  else--and make sure it is moveable by dragging: it is obscuring the text box
  to type in"; "In the linux, it defauted to full-screen, also, obscuring all
  of the Mass; this is totally unacceptable--the main USP of the main feature
  cannot be completely obscurfed by a supporting function--especially when it
  doesn3 work"; "the latency with no spinner or 'please wait... %' animation
  ... progress animation/spinners with percentages are critically important in
  these situations, and even feedback of a button 3D 'pressing,' clicking,
  changing colour on press, etc."; "The universal default model should be the
  qwen3.5:2b and no heavier without their expressly choosing it."
- **Authorized by this entry:** §A top-right default + pointer-drag +
  persisted/clamped position + hard size caps for the orientation cards;
  §B global button press/disabled states, busy indicators, generation
  elapsed/spinner/streaming/cancel, inline failure surfaces; §C 2B-only
  automatic default, heavier models by express choice only. CHECKLIST stanza
  OG.1–OG.5 derives 1:1 from §A–§C; code lands only through those tasks.
- **Qualitative gate (operator, same session):** "You must check your work
  with the rubrics and make qualitative observations before declaring success
  conditions" — acceptance for this stanza is judged from rendered screens,
  not tests alone.

## 2026-09-18 — Whole-card orientation interaction, workspace-aware placement, hosted OpenRouter debug default, version uniqueness (executed)

- **Amendment:** DOCS/ARCHITECTURE.md § "Whole-card orientation interaction,
  workspace-aware placement, and hosted OpenRouter debug default (2026-09-18)"
  (§D/§E/§F) — added at `f47a3284`, drafted as pending signoff.
- **Operator directives (verbatim, this session):** "the method of dragging by
  clicking on the title with no indication to, is so extremely unintuitive it
  would be a turnoff and frfustration either mke it draggble anywhere you
  click on it or add window dressing like MS Windows. But better to jsut allow
  dragging by clicking anywhere on the box"; "i closed it. you cannot coninue
  testing on the webapp until you fix the atomic.bot chatbot on webapp";
  "easier, replace the webapp/pwa and FOR NOW default for all platforms, to
  openrouter/free as per api key in admin-manual we are losing too much time
  to the chatbot problems and making no progress; so fowr now, make the
  default to use hosted openrouter/free. But leave everything in place to
  fix--openrouter is for debug only because it is not scalable";
  "THEN TRANSLATE TO @CHECKLIST.md AAND THEN ASSIGN CODING SUBAGENTS TO
  @CHECKLIST.md looking only at their one assigned task"; signoff:
  "signed off if it is as pasted in last message" (the amendment text as
  presented in the signoff-request message, §D/§E/§F, was confirmed as pasted).
- **Authorized by this entry:** §D whole-card drag (both orientation cards,
  4 px threshold, click passthrough), grip `⠿` + "Drag to move" affordance,
  keyboard nudge/reset + "Reset position" button, `src/core/orientation/layout.ts`
  (`occupiedRects`/`resolveGuidePlacement`/`ORIENTATION_GAP`, compact
  `'compact'` fallback), validation on mount/step/START_GUIDE/OPEN_COMPANION/
  resize/ResizeObserver with self-healing persistence; §E
  `HostedOpenRouterProvider` (`reusable-chatbot/engines/hosted-openrouter/index.ts`),
  `resolveHostedEngine` tried first on every platform, local stack retained,
  picker hosted entry first, `hostedProvider` config block
  (`qwen/qwen3.8-27b:free` / `z-ai/glm-5.2:free` / label "Qwen 3.8 27B"),
  `OPENROUTER_API_KEY` provision-secrets materialization → gitignored
  `.env.local` `VITE_OPENROUTER_API_KEY`, feedback `hostedKeyMissing`/
  `hostedNetwork`, `HOSTED` engine chip, exposure record (debug-only, rotate
  before non-debug use; metered `companion_hosted` proxy NOT implemented);
  §F one minor increment (→ v1.59.x) at the next build's fresh-release stamp.
  CHECKLIST stanza HC.1–HC.2 / OG.6–OG.8 derives 1:1; code lands only through
  those tasks.
- **Additional operator directives (verbatim, same session, before dispatch):**
  "but you are adding openrouter/free as default, right?" — YES, confirmed:
  §E makes the hosted OpenRouter free tier the automatic default engine on
  every platform, tried first; local engines retained and picker-selectable.
  "this MUST be at LEAST v1.59 or higher" — binding version floor for this
  wave's build (the one-minor-increment stamp satisfies it; no build of this
  wave may ship under 1.59). "if it is an lfs issue then chatgpt already
  recoverfed it" — Forgejo recovery reported by the operator; pushes retried
  this turn (this session's blocker was network unreachability, not LFS).
- **Execution scope (operator, same session): "not #4"** — the post-dispatch
  step (running-app qualitative verification drive and the ≥v1.59 release
  build/publish) is NOT authorized this wave-turn; it stays pending an
  explicit operator go. Task-completion commits and pushes remain in force.
- **Still pending operator decisions:** the ≥v1.59 build/verify go (see
  execution-scope note above; the version floor above is binding whenever
  that go comes).

## 2026-09-18 — Hosted-provider refinements executed under the §E signoff (same session, operator-directed)

- **Operator directives (verbatim):** "openrouter key is only to touch
  codebase ethrough .env"; "current cenvironment .bashrc for key then"; "no
  they ae not ALLOWED to fail; but they can fail"; "there is no fallback for
  openrouter/free"; "openrouter/free cannot fail with a valid api key.
  zai/glm-5.2:free can fail"; "so do not use fallbacks that can fail more
  than the default"; "only specify openrouter/free for hosted operouter";
  "don't remove the concept of a fallall — its a specific case"; "you juust
  hardcoded sanctissimissa? it canno be hhardcoded because as soon as it
  works, it already ahs to be built as both sanctissimissa and helloword";
  "the app namme, namespaces, everything specific mus be configurable for
  build-time in .env"; "always check yourdefault placement of elements to see
  if it is a stupid choice".
- **Executed:** (1) fallback is a capability, not a configuration — the
  provider keeps the one-shot 404 retry mechanism, and the shipped
  `hostedProvider` config sets `"fallbackModel": null` (only
  `qwen/qwen3.8-27b:free` is specified; z-ai/glm-5.2:free removed because it
  can fail more than the primary); (2) key source: exported environment
  value via `.bashrc` OR `.env` path-pointer to the Admin-Manual canonical —
  `provision-secrets.mjs` accepts both forms and now MASKS pointer values in
  every log/FATAL line (the earlier FATAL printed the raw value into a
  session log — the key should be rotated at the operator's convenience);
  (3) app identity is build-time `.env` — `VITE_APP_NAME` /
  `VITE_APP_URL` feed the provider's `X-Title`/`HTTP-Referer` headers; no
  app name or domain is hardcoded in the reusable provider (dual-build
  sanctissimissa/helloword); (4) default UI placements are checked by
  rendered observation before ship (recorded as standing practice).

## 2026-09-18 — Hosted default model switched to a working free provider (executed under §E, operator-reported failure)

- **Operator report (verbatim):** "it fails" / "and potentially fails to clear also".
- **Evidence (wire, this session):** the deployed v1.60.29651 hosted call
  `POST openrouter.ai/api/v1/chat/completions` returned **HTTP 429
  "Provider returned error"** — the key was accepted; the upstream provider
  behind `qwen/qwen3.8-27b:free` was refusing. Live probes of the free
  catalog: qwen3.8-27b / z-ai glm-5.2 / gemma-4-31b / gemma-4-26b all 429;
  **deepseek/deepseek-v4-flash-0731:free 200**, nvidia/nemotron-3.5-lightning
  200 (slow), liquid/lfm-2.5-2.6b 200.
- **Executed:** hosted default model switched to
  `deepseek/deepseek-v4-flash-0731:free` ("DeepSeek V4 Flash") — still the
  ONLY specified hosted model, fallbackModel stays null (a provider that
  currently refuses must not be configured anywhere); new authored feedback
  `hostedLimited` for 429/402/5xx ("limiting requests right now…") distinct
  from `hostedNetwork` (connection), mapped in ChatView's generation catch;
  failed turns still retain the draft per the CP.11 doctrine (input clearing
  is verified on the success path). Next build stamps ≥ v1.61.

## 2026-09-18 — Hosted model is `openrouter/free`; project key assigned (operator, verbatim)

- Directives: "use 'openrouter/free'. stop randomly experimenting";
  "add and use ethefollowing openrouter api key assigned to sanctissimissa
  project, valid for one year, \$50/month limited: sk-or-…d293b0 [value
  recorded only in Admin-Manual]"; "add to admin-manual for this project".
- Executed: hosted model is the OpenRouter free-router meta-model
  `openrouter/free` (label "OpenRouter Free") — OpenRouter routes each
  request to a working free provider (verified 200, routed
  deepseek-v4-flash-0731:free, 2026-09-18); the earlier per-model probes
  (qwen3.8/z-ai/gemma 429, deepseek 200) are diagnostic history, not
  configuration. The dedicated SanctissiMissa project key (1yr, \$50/mo)
  is recorded in Admin-Manual CREDENTIALS § OpenRouter
  (`OPENROUTER_API_KEY_SANCTISSIMISSA`) and is the build's
  `VITE_OPENROUTER_API_KEY`; the old shared key is marked SUPERSEDED
  (session-log leak via the now-masked FATAL print — rotate/off).

## 2026-09-18 — Hosted model is `openrouter/free`; project key assigned (operator, verbatim)

- Directives: "use 'openrouter/free'. stop randomly experimenting";
  "add and use ethefollowing openrouter api key assigned to sanctissimissa
  project, valid for one year, $50/month limited: [value recorded only in
  Admin-Manual]"; "add to admin-manual for this project".
- Executed: hosted model is the OpenRouter free-router meta-model
  `openrouter/free` (label "OpenRouter Free") — OpenRouter routes each
  request to a working free provider (verified 200, routed
  deepseek-v4-flash-0731:free, 2026-09-18); the earlier per-model probes
  (qwen3.8/z-ai/gemma 429, deepseek 200) are diagnostic history, not
  configuration. The dedicated SanctissiMissa project key (1yr, $50/mo) is
  recorded in Admin-Manual CREDENTIALS § OpenRouter
  (`OPENROUTER_API_KEY_SANCTISSIMISSA`, entry `04801ef`) and is the build's
  `VITE_OPENROUTER_API_KEY`; the old shared key is marked SUPERSEDED
  (session-log leak via the now-masked FATAL print — rotate/off).

## 2026-09-18 — Panel-open announces itself (§D validation trigger correction)

- Evidence (deployed v1.61 drive): with the Companion docked right, the
  guide card sat fully inside the panel (overlap 340×261) — the badge click
  opens the panel through React state only; a `position: fixed` panel never
  changes the document root box, so neither the OPEN_COMPANION event nor the
  ResizeObserver could fire. Fix: the badge `onToggle` dispatches
  `OPEN_COMPANION` after opening (idempotent; the listener's `show` is
  setOpen(true)); regression guard in tests/chatView.test.ts. Deployed
  verification follows the next stamp (≥ v1.62).

## 2026-09-19 — Generation ceiling corrected (operator, verbatim)

- Directive: "It must not be 768: read/write DOM is stipuolted by spec. That
  is wholly vasdylu recklessl4y insufficient".
- Evidence: deployed replies amputated mid-answer (the Liber Usualis reply
  stopped at the promising colon); a routed provider's leaked
  "User Safety: safe Response Safety: safe" preamble rendered as a whole
  reply.
- Amended minutes later by the operator: "16384 to 32768" — executed at
  §E generate body default `max_tokens: req.maxTokens ?? 32768` (the top of
  the directed range, equal to the hosted engine's 32768 context ceiling;
  the per-request `req.maxTokens` override remains available); the
  provider's SSE parser drops
  whole-delta safety-classification preamble lines
  (/^(user|response)\s+safety:/i), which are classifier artifacts, never
  liturgical content.

## 2026-09-19 — §H wave EXECUTED (operator signoff: "signedoff")

- **Amendment:** DOCS/ARCHITECTURE.md § "Companion DOM read/write and
  functional lore on the 32k budget" (H.1–H.7 incl. the H.3 target-side
  attention amendment), drafted pending across commits `82688d38`–`cdb1bec5`.
- **Operator directives (verbatim, this session):** "and r/w DOM access and
  funcional lore"; "ARCHITECTURE.md -> CHECLIST. then hold for sinoff";
  "especially to insert into/edit homily drafts and help annotate and find
  cnocordances with journlling"; "the guided tour at the beginning mustbe
  able to dim background and 'halo' the oint eto be emphasized"; "and it
  must be aware of what is visible and to show how to navigate paths the
  user askd about, ike the coloured ribbon bookmarks,s but more actively
  didactic"; "Have the intercom-stye mascot do the same animated but subtle
  'i'm here' once in  while to emphwsize the USP DOM-aware chatbot";
  "responses need to at least format better" / "bold, centre, tables";
  "highlight on DOM, mke button wave/tilt and colour contrast it, etc.";
  "preloaded prompt guides, like 'How to Pray the Breviary' etc"; signoff:
  "signedoff".
- **Authorized by this entry:** CHECKLIST tasks CL.1–CL.7 and OG.9–OG.11
  execute 1:1 from the signed §H text; delivery runs the sanctioned release
  train (next stamp ≥ v1.66), publishes surge, and renders-verified
  acceptance per task.

## Lite publication target — 2026-12-11

Operator signoff: “A yes”. Architecture SHA-256: `a5d434691c7cbe4034d2b612679e481b13e5e3de11538584c21ca24cf34aadbb`. Publish this checkout to lite.sanctissimissa.com.

## Splash motto word order — 2026-12-15

Operator signoff: “Build it so I can see in place”. Architecture SHA-256: `3a2d78228b5b687a09cc1561a15d080e920979a2e66ad0cdfd625221e93fbc0e`. Amendment: DOCS/ARCHITECTURE.md §App/splash row — the splash motto string is exactly `AD MAJOREM GLORIAM DEI` (operator directive 2026-12-15, to distinguish from the Jesuit motto), replacing `AD MAIOREM DEI GLORIAM` in `src/ui/SplashScreen.tsx` and `index.html`. Authorized by this entry: CHECKLIST task SM.1 only. Recorded by the agent from the operator's reply to the signoff request; the redesigned screens are NOT covered.

## Persistent subway header and connected study journey — 2026-12-16

Operator signoff (Robin, 2026-12-16, Toronto): “Signed off. Proceed directly with implementation and release checks.”
Architecture SHA-256: `49b42deb9767b0bf436142739ace9d61ff1bbc2b16f0d2ad296b302b53a1b1d2`.
Revision `07c52e7c7b1593e347525a7570b1a792ff38989f`, DOCS/ARCHITECTURE.md §K.1–K.6, including the persistent non-scrolling pulsating subway header and the highlight → comment → journal → homily workflow. Codex may implement directly under the operator's instruction to skip GLM. This records design approval. Test results, commercial readiness and store submission are tracked separately.

## Release repair, build-only profile, configuration registry and billing build-out — 2026-12-17

Operator signoff (Robin, 2026-12-17, Toronto, 00:51 EST): “signed off”, given in reply to the sign-off request as `"signed off" for §L`.
Architecture SHA-256: `29fa75e4f47aa12a4979900f204941b66c60e470bb16a4acd73d818250f8935d`.
Revision `d111db38e7738768ebdbd04fe7150c5faa2b06cd`, DOCS/ARCHITECTURE.md §L.0–L.16: release profiles with `--build-only`; CC12 archive layout `dist/v<version>/` with a root link per artifact and `dist/latest`; the rpm deliverable; `versionCode = MAJOR * 1000000 + MINOR` with an UNVERIFIED Play high-water; RevenueCat 9.29.1 with pending purchases and a purchase guard; the closed configuration registry with pointer provisioning; a frozen `.env.local`; Perl-faithful corpus directive resolution; unsigned Windows packaging; and the billing build-out. §L.0 records how §L relates to the VB-P proposal.
Authorized by this entry: CHECKLIST stanza L and its tasks, the build-only release build, the corpus rebuild, and the live changes of §L.15 (RevenueCat, Google Cloud, Play Console, one backend on the LAN behind nginx-ui). VB-P's version chrome, its Playwright matrix and its device rows are NOT covered and stay proposed. Recorded by the agent from the operator's reply to the sign-off request. Test results, Store acceptance and Play acceptance are tracked separately.

## LR — Liturgical re-edification — 2026-12-17

Operator authorization in conversation (before transcription into the repository): “Go. Implement the complete Liturgical Re-edification System as proposed, through testing, merge, build and authorized deployment, respecting all standing conventions.” Operator additionally instructed inclusion of CI/CD, no Forgejo or LFS, ordinary blobs below 100 MB, and GitHub Releases for oversized artifacts. The preceding approved proposal explicitly excluded intermediate approvals. Architecture amendment commit `451eadae83e47915b03e3a18f57c53d91bcd4244`; SHA-256 `2bfed286af737701e8a967a7da65d5391b36ff36d2dcd279a0f166b3c2d6b0f8`. This records the actual prior authorization and its scope, not a subsequent signoff or release verification.

## L.45 — Listening follows the spoken word; one reader owns a reading — 2026-12-24

Operator signoff (Robin, 2026-12-24, Toronto), project chat message `cmsg_01U9z57wYkjnXgNBFGRskVVxT3Hdv2CFTRHzCtitrvzSaW`: “ok go aheasd and complete the consolidation to square 1”, given in reply to the request to approve the listening design “with audio that keeps playing when you leave the screen and following always on”.
Architecture SHA-256: `03887d240b674004443988a7c62d361885ecd283bf5610e5d867d38b08849f0e` (DOCS/ARCHITECTURE.md at amendment commit `4cd569178f9cfee8632ebc538f581aff5afa6f1c`, on master `b033d79de4b87838e26efcff38f67cc166728d6d`).
Section signed: DOCS/ARCHITECTURE.md §L.45 only (SM-LISTEN-FOLLOW-20261224), with the operator decisions recorded in L.45.7 (audio keeps playing across navigation) and L.45.8 (no follow preference; always on). No other section is attested by this entry.
Authorized by this entry: CHECKLIST tasks for L.45 and their implementation in `src/core/tts/kokoroEngine.ts`, `src/ui/SectionReader.tsx`, `src/ui/BilingualText.tsx` and focused tests. Not covered: any change to Kokoro synthesis, model acquisition, voices or the mini player. Recorded by the agent from the operator's reply. Test results and audible playback are tracked separately.

## L.41 and L.42 — PD Work Studio full-text acceptance and all-forms view — 2026-12-24

Operator instruction (Robin, 2026-12-24, Toronto), project thread message `cmsg_01U9z57wYkjnXgNBFGRskVVx2qCZB5t7ZtEHMs322XSx7P`: “just consolidate all we tlked asbout and the latest ofw aeverythin into squsare 1 so we cfan move fdworqadd”. It followed, in the same thread, a plain-language description of this change (22 complete texts no longer wrongly refused; the work list showing what each work really has) that stated it still needed the operator's yes, and the operator's earlier message `cmsg_01U9z57wYkjnXgNBFGRskVVxG4htrL2kTT8jzSwqW3HSrK`: “i dont understand the changes ok just consolidate them into sanctissimissa-square-1 so its a complete composite we're getting nowhere”. The operator did not tap the decision card or name the sections; this entry records a consolidation instruction covering the discussed changes, read by the agent as approval, not a section-by-section review.
Architecture SHA-256: `bb7e923a1e4531ff160ceb021ffd1a9da14bf3f3e465e030be0d9aba31180432` (DOCS/ARCHITECTURE.md at commit `df73ecd4c950816c1e5f75f01e393beb9ea0b929`, branch `claude/project-thread-uel12w` merged with master `b04db0646c61de2c8e25bd585c9d30b53cdd8634`).
Sections signed: DOCS/ARCHITECTURE.md §L.41 (SM-PD-STUDIO-FULLTEXT-20261224) and §L.42 (SM-PD-STUDIO-ALLFORMS-20261224) only. Both sections still carry their drafting line “Status: PROPOSED”; this entry supersedes that line without editing the hashed file. No other section is attested by this entry; in particular K.5R through L.40 remain unsigned here.
Authorized by this entry: CHECKLIST tasks PD41 and PD42 and their implementation in `tools/pd-ingestor/lib.mjs`, `tools/pd-ingestor/lib.d.mts`, `tools/pd-ingestor/server.mjs`, `tools/pd-ingestor/index.html` and `tools/pd-ingestor/README.md`. Not covered: any ingestion script, package, embedding run, catalogue, bookstore service, customer app, or the delivery form of Latin and dataset-scale works. Recorded by the agent. Measured results are tracked separately.
Explicit confirmation added 2026-12-24: at 09:34:22Z (04:34 Toronto) the operator commented the single word “yes” on the architecture map page (project message `cmsg_01U9z57wYkjnXgNBFGRskVVx7K3i2tEz9ScQvBvqmyMsiH`; artifact `1682371c-d1b5-40b6-a3c4-aff7b615e2ed`, comment thread `958b53d9-02bb-4cec-a0c3-9fcbfcbc4742`). The comment is anchored on the heading “Needs your signoff”, under which the page listed two designs: this one (PR 22, L.41 and L.42, described there as “22 complete texts that it wrongly refuses today are accepted. The work list stops saying "candidate" for everything and shows what each work really has: source, reader text, graph and vectors. Four large Latin works are marked as handled by the other pipeline.”) and PR 25 (L.43, L.44). The “yes” names neither design individually. As reported by the map thread; recorded by the agent. This entry attests L.41 and L.42 only.
Objection recorded with that confirmation: 24 seconds later, at 09:34:46Z, the operator commented on the same page, anchored on this design's description: “it retrieves the wrong content in the firstplace” (project message `cmsg_01U9z57wYkjnXgNBFGRskVVx4FNuGFs5Xcn5wom5cReN3o`; comment thread `9d7a7325-d8c5-44f8-9f95-313bc511eb8e`). L.41 and L.42 do not address what the Studio retrieves or whether an acquired source is the right work; that defect is open and is not covered by this signoff.

## L.43 and L.44 — "About" label; Ordinary Form comparison as hover callouts and context-menu entries — 2026-12-24

Operator instruction (Robin, 2026-12-24, Toronto), message `cmsg_01U9z57wYkjnXgNBFGRskVVx2qCZB5t7ZtEHMs322XSx7P`, quoted exactly: “just consolidate all we tlked asbout and the latest ofw aeverythin into squsare 1 so we cfan move fdworqadd”. It was given about forty seconds after the operator had been told, in everyday words, that the About label and comparison changes of draft PR #25 still needed an explicit yes before being built. It follows the operator's original request of the same day, message `cmsg_01U9z57wYkjnXgNBFGRskVVxK7dtKeAEkX4H4BkmpHoDSX`: “ok yesd to pr 15 and 8 changes … Mass reference: not inline beside the text only callouts on hover (desktop) and added to ther long-press context/right-click”, and the clarification `cmsg_01U9z57wYkjnXgNBFGRskVVxPL5WAe9c6Gv4YSncCuNgu3`: “i mean the OF/EF comparison. the actua lmass reference has off scoursev its owjnh left menu icon”.
Honest limit of this record: the operator did not tap the signoff card and did not name the sections; a minute earlier (`cmsg_01U9z57wYkjnXgNBFGRskVVxG4htrL2kTT8jzSwqW3HSrK`) the operator wrote “i dont understand the changes”. The agent recorded the instruction above as the go-ahead for the design as written, including the menu entry on map stations, which is the agent's reading of “added to the long-press context/right-click” and can be withdrawn by the operator.
Later the same morning, at 2026-12-24 09:34:22Z, the operator commented the single word “yes” on the architecture map page (message `cmsg_01U9z57wYkjnXgNBFGRskVVx7K3i2tEz9ScQvBvqmyMsiH`; artifact `1682371c-d1b5-40b6-a3c4-aff7b615e2ed`, comment thread `958b53d9-02bb-4cec-a0c3-9fcbfcbc4742`, comment `735a841c-9bd0-4ed5-8937-ca107807eaa4`), anchored on the heading “Needs your signoff”, under which the page listed exactly two designs: PR #25 (L.43, L.44), described there in everyday words, and PR #22 (L.41, L.42). The “yes” names neither design individually. The view behind the PR #25 entry was drawn from PR #25 head `51407c3`, whose L.43 and L.44 text is unchanged in the file hashed below.
Architecture SHA-256: `1dcf1c078044634fbc668aeefc8e8ade0f47495f080dcf15c0ba838cd494ebb9` (DOCS/ARCHITECTURE.md at merge commit `359e50db7b9e4fad031a433b5f31f7a2fa3863de`, which contains L.43, L.44 and the separately signed L.45).
Sections covered: DOCS/ARCHITECTURE.md §L.43 (SM-ABOUT-NAV-20261224) and §L.44 (SM-REF-COMPARE-20261224) only. No other section is attested by this entry.
Authorized by this entry: CHECKLIST tasks for L.43 and L.44 and their implementation in the closed file sets those sections name. Not covered: any build, version stamp or release. Rendered acceptance is tracked separately.
Post-merge note (2026-12-24): after merging master `0580378f23f82805e95ccf87dee135c585e6cb94` (which adds the separately signed L.41, L.42 and the L.45 code) into this branch, DOCS/ARCHITECTURE.md holds L.41 to L.45 in order with no line removed from either side, and its SHA-256 is `03a062b52ca0ce1f624a9082f5f690eb4b50c48132db4b0b9299070d1823b178`. This note attests no section.

## L.46 to L.52 — seven designs approved together — 2026-12-24

Operator decision (Robin, 2026-12-24 15:44:28Z, 10:44 Toronto): chose “Yes to all seven” on the decision card asking “Approve the seven proposed changes shown on the map?” (project message `cmsg_01U9z57wYkjnXgNBFGRskVVxRB5fi2YnXyRn5XLpi8TBLN`). The card said beside that option: “All seven changes are recorded as approved and get built. The corrections to the tests are merged with them.” The answer was written by the server from the card and relayed by the coordinator. An earlier card of the same day (`cmsg_01U9z57wYkjnXgNBFGRskVVxLWNTV73syPtAxA4gfQiLK6`) numbered the seven and named their sections, pull requests and the test corrections, PR #32; the approving card named none of them itself.

| Section | Reference | Draft PR | Head | DOCS/ARCHITECTURE.md SHA-256 at that head |
|---|---|---|---|---|
| L.46 | SM-ANDROID-START-20261224 | #26 | `6e3cd22` | `5ca90b693f7a7025eeadb814678d67fa7ff60f4b4dcf717a03657c8be1dfd328` |
| L.47 | SM-LISTEN-FAST-20261224 | #34 | `d68ba34` | `6b30a74ee7bb70cd5c2ecc27bf9160a0195a9be6eec1a4e2365223d87aa8cd8c` |
| L.48 | revision 2 | #28 | `9c4ee7a` | `0a6dbfaadc220f9d9dc8366ecb23d517ff2edbee040bbc6e1c737062e47492d9` |
| L.49 | SM-SHARED-MODELS-FIRST-20261224 | #31 | `f8ac346` | `f634b2c17d9fe3f81a4484a71ff4ee7585ac0f1b479388264992af1afe827d7c` |
| L.50 | SM-READER-TEXT-20261224 | #33 | `d61fdc4` | `92cef4e6e309300ec33523bb2ec4c810fe18d798ec2f949f9bdf35d1554d865f` |
| L.51 | SM-BIBLE-WHOLE-20261224 | #35 | `2184651` | `b0c2d753d8f32d1e25c751e652b697aeccf84487918067cbe0b5802b218e2af5` |
| L.52 | scanned books | #36 | `57d0d9f` | `024914983360cead6e2b3fad69b5097c24eb8597f8aba82a15a6075efe23ab13` |

The sections are placed in number order in DOCS/ARCHITECTURE.md without any change to their wording or to the rest of the file. Each still carries the status line it had when shown (“DRAFT, awaiting operator signoff” or “PROPOSED”); this entry is what those lines wait for.
Architecture SHA-256: `63edb7f9d0d90c11f8a06dbb854e6c33df8b30f8fb7f6c51eb26f95c8134a3da` (DOCS/ARCHITECTURE.md in the commit that adds this entry).
Sections covered: DOCS/ARCHITECTURE.md §L.46, §L.47, §L.48, §L.49, §L.50, §L.51 and §L.52 only. No other section is attested by this entry; in particular L.53 and L.54 are not covered.
Authorized by this entry: CHECKLIST tasks for these sections, their implementation in the file sets they name, and merging PR #32 (tests only). L.50 is built after L.51. Not covered: any store upload, publication or sale. Recorded by the agent. Measured results are tracked separately.

## L.53 — The books register tracker (revision 2) — 2026-12-24

Operator signoff (Robin, 2026-12-24, Toronto, 10:52 EST; 15:52:54Z): the operator tapped “Yes, build it” on the decision card `cmsg_01U9z57wYkjnXgNBFGRskVVx96ogbhB54YJPb7R66j5Bas` in the project thread “Turn the books spreadsheet into a tracker”. The card asked: “Build the books tracker into the admin page and both importers?” and described that option as: “I record your yes for this design, then build the tracker into the admin page, its Fetch and Stage buttons, and the pipeline script.” The card was issued after revision 2 was pushed and replaced an earlier card for revision 1, which was withdrawn unanswered. Before tapping, the operator had the working preview page of the Tracker view built from the real workbook (artifact `9b3e1ebf-ab6f-4465-86ba-74778a16ea9f`) and asked two questions in the thread, “hoiw does t integrate with pd-importer?” and “in a pipeline?”, which were answered in plain words there.
Architecture SHA-256: `4f891d8b1327b228d8629ccb142725c4dfb4e65edb5c374085dc2c90aaf248e7` (DOCS/ARCHITECTURE.md at amendment commit `abb057b`, branch `claude/project-thread-2o6fe1`, draft PR 37).
Section signed: DOCS/ARCHITECTURE.md §L.53 only (SM-BOOKS-TRACKER-20261224), L.53.0 to L.53.9 including L.53.6a. The section still carries its drafting line “Status: PROPOSED”; this entry supersedes that line without editing the hashed file. No other section is attested by this entry.
Authorized by this entry: CHECKLIST tasks for L.53 and their implementation in the closed file set the section's Metadata names (`tools/pd-ingestor/lib.mjs`, `lib.d.mts`, `server.mjs`, `index.html`, `README.md`, `scripts/library/triple_ingest.py`, the new `scripts/library/tracker_record.py`, the new record directory `services/bookstore/acquisition/tracker/`, `.gitignore`, and committing the operator's workbook at `tools/SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx`). Not covered: setting any rights status, publication decision or `rightsReviewed` flag; any hold, source choice or cleaning rule (L.48, L.52); any sale, publication, build or release. Recorded by the agent from the operator's tap. Measured results are tracked separately.

## L.53.10 — One click takes a book through every step (revision 3) — 2026-12-24

Operator signoff (Robin, 2026-12-24, Toronto, 11:00 EST; 16:00:51Z): the operator tapped “Yes, as drawn” on the decision card `cmsg_01U9z57wYkjnXgNBFGRskVVx7k7EZKGB7eTdD6nTKwcc6S` in the project thread “Turn the books spreadsheet into a tracker”. The card asked: “Add the one-click Run button and drawn steps to the tracker?” and described that option as: “I build it with the tracker. Run takes a book as far as Staged and never touches your columns, publishes or sells.” The card was issued after the text below was pushed, with the drawn preview page beside it (artifact `9b3e1ebf-ab6f-4465-86ba-74778a16ea9f`, version `1798127905-24c4`), and answers the operator's own request of 15:53:37Z quoted in the section.
Architecture SHA-256: `aebd695d0ff4d44cb0cb7707d63bebe3c949b09330b95005d84725e50a4f57b0` (DOCS/ARCHITECTURE.md at commit `9ea4828`, branch `claude/project-thread-2o6fe1`, draft PR 37).
Section signed: DOCS/ARCHITECTURE.md §L.53.10 only (SM-BOOKS-ONECLICK-20261224). L.53.0 to L.53.9 stay signed by the entry above. The section still carries its drafting line “Status: PROPOSED”; this entry supersedes that line without editing the hashed file. No other section is attested by this entry.
Authorized by this entry: CHECKLIST tasks for L.53.10 and their implementation in the files L.53 names. Not covered: setting any rights status, publication decision or `rightsReviewed` flag; any hold or source choice; any sale, publication, build or release. Recorded by the agent from the operator's tap. Measured results are tracked separately.

## L.54 — Hovering a word lights it, and the matching phrase in the other language — 2026-12-24

Operator signoff (Robin, 2026-12-24, Toronto, 10:50 EST; 15:50:41Z): on the architecture map (artifact `1682371c-d1b5-40b6-a3c4-aff7b615e2ed`) the operator ticked item 8 and pressed the page's send button. The tick is saved in the map's own records (`approvals/item8`) and names commit `654c37c` and file hash `66ab4c8f`. The press posted this comment from the operator's account at 15:50:42Z (comment thread `f1c8e61a-cbaa-4265-9c1e-2fa2d877e0f9`, project message `cmsg_01U9z57wYkjnXgNBFGRskVVxAeym9s7m3Nm5eDfNfZuodX`): “Approvals from the map. Approved whole: 8 (L.54, PR 38, file 66ab4c8f).” The wording of that comment is written by the page, not typed by the operator. This was a press on the map, not a tap on a decision card.
Approved text: DOCS/ARCHITECTURE.md at commit `654c37cd425eed3e20d2548974e4f5c81c9070e6`, SHA-256 `66ab4c8f162d9c91539b39ae93aa7adb642788cb5895dbcf26313d11904a3af0`, draft PR 38. The section is placed after L.53 without any change to its words; lines in it that say it is proposed or unsigned are superseded by this entry.
Architecture SHA-256: `8859a7bd50283a677804128dbf305f46d8293cd5c4f73976fd1bd872ee95173d` (DOCS/ARCHITECTURE.md in the commit that adds this entry; it holds L.46 to L.54).
Section covered: DOCS/ARCHITECTURE.md §L.54 only. L.53 and L.53.10 are covered by their own entries above.
Authorized by this entry: CHECKLIST tasks for L.54 and their implementation in the file set the section names, after L.51 and L.50 are built, with the 300-word sample run again on the repaired text. Not covered: any store upload, publication or sale. Recorded by the agent.

Reading note, not a signoff: L.49.4 points to “L.47.9” for keeping the voice file. In the approved Listen text that point is L.47.11. L.49's own words apply until Listen is built; after that L.47.11 governs. No approved text was edited.

Reading note, not a signoff: the counts, the sample file hash and the results table in L.50.4 were measured before the Bible repair. L.50.4 itself has the word table made again when the approved corpus changes, and that was done on corpus `0ca3a578`. The new numbers are in CHECKLIST.md under L.50, "Numbers that moved" and "evidence". The rule is the approved one and no approved text was edited.

Reading note, not a signoff: the counts of verb forms and the results table in L.54 were measured before the Bible repair. L.54.4 itself has the 300 words run again on the repaired text, and that was done: 4 of 300 phrases are wrong, within its limit of 9. L.54.2 keeps the worked-out phrases under `nodeKey|line`; because several Office sections share one `nodeKey`, the code uses the section's unique anchor in its place. The numbers and corrections are in CHECKLIST.md under L.54. The rule is the approved one and no approved text was edited.

## L.61 and L.63 — Listen never fails without words; a voice kept in the app is also copied to the shared folder — 2026-12-25

Operator signoff (Robin, 2026-12-24, Toronto, 20:26 EST; 2026-12-25 01:26:02Z): tapped “Yes to both” on the decision card `cmsg_01U9z57wYkjnXgNBFGRskVVxBE7ALa4k61X5UEBtoxTx75` in the project chat. The card asked: “Add these two Listen changes?” and described them as: “1. Listen says when it fails. After 10 seconds without sound the player says 'Sound could not start. Press play to try again.' On Linux, if the app stops, it reopens with one line saying so. The reopening is unproven until built. Picture attached above; file hash 8cc575e4. 2. On Android, a voice first kept inside the app also gets copied to the shared folder, so your other apps don't download it again. Today it isn't copied. The cost: the 326 MB are then on the phone twice, because the rule you signed never deletes the app's own copy. File hash e930f8fe (PR 69). Both get built. The launch doesn't wait for the second.” The tap and the card's text were passed on by the project's coordinator.
Approved texts: §L.61 as the file `design-L61.md`, SHA-256 `8cc575e463ff3455c68abd53c7d04001ad88a187d0fbf6ebfcbd5a10eec4440d`; §L.63 as DOCS/ARCHITECTURE.md at commit `82d1c44`, SHA-256 `e930f8fe505cf87b85d4cd92e2c95b1e09c02db01f7208368d31ba4fc732bbd2`, draft PR 69. Both are placed after L.54 without any change to their words; lines in them that say they are proposed or unsigned are superseded by this entry.
Architecture SHA-256: `0b9d66a9497bb934911e902c68a867d54c999cafa568eb4e23f2d25c432640f4` (DOCS/ARCHITECTURE.md in the commit that adds this entry; it holds L.46 to L.54, L.61 and L.63).
Sections covered: DOCS/ARCHITECTURE.md §L.61 and §L.63 only. L.55 to L.60 and L.62 are not on master and are not covered.
Authorized by this entry: CHECKLIST tasks for L.61 and L.63 and their implementation in the file sets the sections name. Not covered: any store upload, publication or sale. Recorded by the agent.

## L.68 — Release runs leave Mac out unless it is asked for — 2026-12-25

Operator signoff (Robin, 2026-12-25, Toronto, 03:16 EST; 08:16:41Z): tapped “Yes, leave Mac out” on the decision card `cmsg_01U9z57wYkjnXgNBFGRskVVx2pumARKFe37PkjatH2vEDq` in the project chat. The card asked: “Leave Mac out of release builds unless you ask for it?” and said beside it: “All the Mac settings stay in place. If you do ask for a Mac build one day and it fails, nothing is published, the same as today. Every other platform is still built together. Approves the design with file hash d03fa2cb (L.68, PR 78). The rule goes in, then the test build starts.” The tap and the card's text were passed on by the project's coordinator.
Approved text: DOCS/ARCHITECTURE.md at commit `661521e65fb7f81d7123e360a78f2104dbfa4c66`, draft PR 78. Lines in the section that say it is proposed or unsigned are superseded by this entry; no word of it was changed.
Architecture SHA-256: `d03fa2cb3e23bd4316c368c2773ecb22eb7e99e9c0d17dcdc045e6d2cfc2fd3a` (DOCS/ARCHITECTURE.md in the commit that adds this entry; it holds L.46 to L.54, L.61, L.63 and L.68).
Section covered: DOCS/ARCHITECTURE.md §L.68 only. L.55 to L.60, L.62, L.64 to L.67 and L.69 are not on master and are not covered.
Authorized by this entry: CHECKLIST tasks for L.68, their implementation in the files the section names, and one all-platforms test build from master without Mac. Not covered: any store upload, publication to the public or sale. Recorded by the agent.

## L.57, L.58, L.71, L.72 and the AppImage sound correction — the launch build — 2026-12-25

Operator signoff (Robin, 2026-12-25, Toronto, 04:24 EST; 09:24:12Z): answered in words, message `cmsg_01U9z57wYkjnXgNBFGRskVVxUeAXoVTLQtQHYdyccRA2hS` in the project chat: “a) but not using natally's falsetto voice, only the man's voice. Did your fix mean kokoro works also now in appimage or still no? if no, then remove it entierly4”. It answers the decision card `cmsg_01U9z57wYkjnXgNBFGRskVVxFg7xRa5KxesKXRE1mxFE9w` (09:22:53Z), which asked “Put these six things into the next full build, all platforms, and copy the signing key to ct112 for it?” and whose first option is “Yes to all, with the key: All six go in and one full build runs on ct112, signed with your key.” “a)” is read as that first option; the coordinator told the operator so in the chat at 09:24:43Z. The one change asked for concerns item 1 (the voice, L.70), which is not covered here and gets its own entry when its text is final. The answer was typed, not tapped.
The card named the items in plain words; the file hashes stood on the card it replaced, `cmsg_01U9z57wYkjnXgNBFGRskVVxYAJpNTp6cxm1unNB4NjRov`, and only item 1 was said to have changed. Items covered here: “2. Sound works in the AppImage.” (PR 66); “3. Android for ARM phones only. Some Intel Chromebooks may stop getting updates.” (L.71, hash fc1d3213); “4. The version goes up once, only after every platform has built, with Windows in the same run. Next is 3.36.” (L.72, hash 23d04123); “5. Plainer words when Listen asks to download.” (L.57, hash fc5c2bb0); “6. True text in About, privacy and the loading screen.” (L.58, hash 38d7a2d8).
Approved texts: §L.57 at commit `c2fa2ae` (draft PR 62); §L.58 at commit `a97c430` (draft PR 63); §L.71 at commit `1364af1` (draft PR 83); §L.72 at commit `02553ba` (draft PR 84). All four are placed after L.68 without any change to their words; lines in them that say they are proposed or unsigned are superseded by this entry.
AppImage sound: PR 66 adds no architecture text. It is a correction of a defect against signed §L.47 (the desktop application must be heard), done as a numbered correction task in CHECKLIST.md. The operator approved it as item 2.
Architecture SHA-256: `eba27abfac185448f7facd6a2e4c5735bc9dafdc5d619e71e42d093473c3ac06` (DOCS/ARCHITECTURE.md in the commit that adds this entry; it holds L.46 to L.54, L.57, L.58, L.61, L.63, L.68, L.71 and L.72).
Sections covered: DOCS/ARCHITECTURE.md §L.57, §L.58, §L.71 and §L.72 only. L.55, L.56, L.59, L.60, L.62, L.64 to L.67, L.69 and L.70 are not on master and are not covered.
Authorized by this entry: CHECKLIST tasks for these sections and for the AppImage sound, their implementation in the files the sections name, one full build of web, Android, Windows and Linux on ct112, and for that build the copy of the production signing key and its passwords from msi4090 (Admin-Manual/CREDENTIALS/PlayStore) to ct112 over the home network, kept in memory only and deleted when the build ends. Not covered: any store upload, publication to the public or sale; creating the public repository. Recorded by the agent.
