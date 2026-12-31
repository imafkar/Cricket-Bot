# Mid Wicket multi-server tournament roadmap

**Status — proposal for review.** The baseline is v3.4.0. Future version numbers indicate build order. Commands, quotas, auction rules and rating weights below are drafts. Check off a milestone only after its tests pass and its player and operator guides are published.

**Where to resume** — Start with [v3.5](#v35-foundation) and design the [v3.6 franchise records](#v36-permanent-franchises) alongside it. Pilot both in a test server before opening tournament registration. Resolve the [open decisions](#open-decisions) as each stage approaches.

| Stage | Deliverable | Status |
|---|---|---|
| [3.5](#v35-foundation) | Identity, server boundaries, permissions, capacity | Proposed |
| [3.6](#v36-permanent-franchises) | Persistent teams, squads and lineups | Proposed |
| [3.7](#v37-tournaments) | Fixtures, standings, playoffs and disputes | Proposed |
| [3.8](#v38-auctions-and-contracts) | Auctions, contracts, replacements and transfers | Proposed |
| [3.9](#v39-careers-and-rankings) | Verified cross-server careers and ratings | Proposed |
| [4.0](#v40-representative-cricket) | National squads and international tournaments | Proposed |
| [4.1](#v41-history-and-recognition) | Honours, highlights and analytics | Proposed |

**Detailed reference** — [Worked examples and edge cases](#worked-examples-and-edge-cases) includes a sample season from signup through awards, command examples, calculations, failure scenarios and a handover checklist. Use it alongside the release checklists.

## 1. Product and scope

Run **one Mid Wicket bot** with three connected experiences.

- **Play** keeps everyday matches, quick practice, duels, existing cups and local careers available without league registration.
- **Leagues** lets each community run its own domestic competitions, franchises, staff, schedules, auctions, records and trophies.
- **International** lets the main server run premier and representative events, verify partner competitions and publish global honours.

The main server acts as the governing body. Other servers can run competitions independently. Verification controls recognition outside a server. It does not give partner staff control over other leagues.

### Preserve the current game

Use the existing match engine and Design 05 graphics. Keep role rules, anti-spam, catches, defensive shots, AFK handling, substitutions, captain choices, Scout visibility, toss and start confirmation consistent with [RULES.md](RULES.md) and [COMMANDS.md](COMMANDS.md). Preserve the existing 4/8-player one-over `-cup` bracket. Add a separate tournament flow for teams.

Keep `-stats` and `-lb` on server all-time data and `-season` separate. Preserve the `-profile` alias. Never turn historical practice games into ranked games or silently reclassify old careers. See [RANKINGS.md](RANKINGS.md).

## 2. Capacity and delivery

Plan for 20–30 partner servers. A busy window has 7–8 active partners running 8–10 matches each plus 20–25 on the main server. That gives **76–105 simultaneous matches**. Test the upper end and a separate 200-match stress case.

| Proposed admission policy | Starting value |
|---|---:|
| Global match ceiling, currently per process | 200 |
| Places protected for the main server within that ceiling | 25 |
| Main server maximum | 40 |
| Verified domestic server maximum | 15 |
| Registered community maximum | 8 |
| Unverified server maximum | 5 |
| Concurrent live auctions across the bot, pending tests | 5 |

Count the main server's first 25 games against its reservation. Cap all other servers combined at 175, and always enforce the 200 total. With 175 partner games running, the main server can host 25. With 160 partner games, it can host 40. Per-server limits are ceilings, not guaranteed allocations.

- Check capacity in one place for classic starts, practice, cups, fixtures, rematches, retries, restarts, super overs and resumes. Preserve existing quick-game and timed reconnect reservations. An ordinary pause releases its slot.
- Acquire the player, channel, fixture and capacity locks together. Release on failure, cancellation and completion. Repeated confirmations must resolve to the same match. Recover saved games before admitting new fixtures.
- Tell the host which limit blocked a start and how to retry. Never penalize teams for infrastructure delays. Do not interrupt a running partner game to free an official slot.
- Keep time-sensitive turns, catches and captain prompts ahead of reports, reminders and analytics. Share request capacity fairly across servers. Merge obsolete board edits, retain permanent wicket and over cards, and retry delivery without duplicating results.
- Start with one Node.js process, SQLite on persistent storage and existing rendering workers. Benchmark a candidate host with 3 dedicated vCPUs, 4 GB RAM, 30–50 GB NVMe and 150 Mbps connectivity. Tune workers on that host. Reassess storage, network and worker count from measured demand.

**Evidence boundary** — [PERFORMANCE.md](PERFORMANCE.md) records simulated Discord tests of the existing bot. The last result took 8.22 s in the standard burst and 14.0 s in the heavy burst. These runs do not validate the proposed tournament workload, live Discord delivery or a three-vCPU host. Do not launch a second writer against the same database. Consider shared coordination and a server database only if measurements justify multiple processes.

## v3.5 Foundation

### Player identity and privacy

- [ ] Map each Discord user ID to one permanent public ID such as `MW-000127`. Keep IDs as strings. Names, avatars and nicknames can change. Never merge by display name or recycle IDs.
- [ ] Offer `-register`, a player identity view and preferences for availability, time zone, invites, reminders, DMs and global profile visibility. Keep `-profile` working as it does today.
- [ ] Link existing records by Discord ID without combining local statistics across servers. Record unknown historical eligibility explicitly. Exclude bots from registration, auctions and global awards.
- [ ] Explain public competition records before signup. Keep private availability, staff notes and other server memberships out of public embeds. Define export, correction, deletion and anonymization procedures before the pilot.

### Server onboarding and authority

1. A server admin registers the guild, sets the league name, time zone, staff roles and channels for announcements, fixtures, results, auctions and private logs.
2. Check access to each selected channel. Preview a test card and report missing permissions. Allow repair after a channel or role is deleted. Avoid sending private logs to a fallback public channel.
3. The organizer can run local events. For global recognition they apply with competition rules, staff, format and dates. Main-server reviewers approve, decline with a reason, suspend or renew recognition.
4. Freeze the competition tier and rules when entries lock. Record future changes with their effective date. A server cannot promote its own competition. Review affected results explicitly if recognition is revoked.

| Role | Scope and permitted actions |
|---|---|
| Bot owner | Platform configuration, emergency controls, capacity and diagnostics |
| Governing staff | Verify partners, approve tiers, hear escalated appeals |
| Server administrator | Configure only their guild and delegate local roles |
| Tournament director | Register teams, draw fixtures, schedule and publish rulings |
| Match official | Check lineups, supervise assigned fixtures and report incidents |
| Franchise owner or manager | Manage authorized roster, contracts and auction bids |
| Captain or vice-captain | Submit XI, save plans and make live decisions when authorized |
| Player or spectator | Manage personal choices or view permitted public records |

Recheck permissions on every command, button, modal and dropdown submission. Bind controls to the guild, competition, actor where private, and current record version. Reject stale controls with a refresh option. Log actor, time, scope, reason and before/after state for privileged changes. Require independent review of self-involved disputes.

**Exit check** — Restore a backup, migrate twice safely, compare career totals, test identical team names in two guilds, revoke a staff role mid-menu and verify every match entry path obeys all caps.

## v3.6 Permanent franchises

### Team management

- [ ] Give each franchise a stable ID, home guild, owner, managers, captain, deputy, badge, readable colours, name, abbreviation, roster, saved XI, honours and history.
- [ ] Draft commands under `-team` include `create`, `info`, `invite`, `remove`, `leave`, `owner`, `captain`, `vice`, `manager`, `squad`, `lineup`, `rotation`, `logo`, `colours`, `abbreviation`, `history` and `challenge`. Check existing aliases before reserving names.
- [ ] Require acceptance for invitations and ownership transfers. Expire old offers, prevent duplicate seats, protect the last owner and provide audited recovery if an owner leaves Discord. Archive disbanded teams while preserving results.
- [ ] Allow multiple leagues, one franchise per player per competition season and one concurrent official match per player. Show scheduling conflicts privately without revealing another guild's details.
- [ ] Use a chosen abbreviation of up to three characters. Otherwise generate initials. For a collision try unused letters from the name, for example RR then RRA for Royal Rangers. Ask for a unique choice if exhausted. Preserve manual choices, reject duplicate manual entries and snapshot branding at match start.
- [ ] Validate image format, dimensions, file size and colour contrast. Use a generated crest when no usable logo exists. Keep a text label for every team.

### Match preparation

Save eligible roles, batting order, keeper, opening bowler, phase preferences and bench. Copy the plan into a fixture so live edits do not overwrite the template. Flag unavailable players and role shortages. Revalidate equal sides and eligibility after every change and again on start confirmation. Allow the existing early toss and captain overrides. Preserve two human substitutions per side under current match rules.

**Exit check** — Play a full fixture with a changed captain, a late withdrawal, a substitution and a renamed franchise. Historical cards must keep their original names and the next fixture must load the saved plan.

## v3.7 Tournaments

### Organizer workflow

Use `-tour` to open a mobile dashboard. Walk organizers through draft, registration, roster lock, draw, league or knockout stage, playoffs, final, review and archive. Preview the rules and fixture count before publication. Clone settings into a new season without copying results, penalties or contracts.

| Setting | Starting proposal |
|---|---|
| Match | 11v11, 20 overs for flagship events, local formats within engine limits |
| Formats | Single or double round robin, groups plus knockouts, direct elimination, top-four playoffs |
| Entry | Open application or invitation, approval, waitlist and withdrawal deadline |
| Scheduling | Organizer time zone, player-local timestamps, match windows and rest periods |
| Scoring | Win 2, tie or no result 1 each, loss 0 |
| Tie-break order | Points, wins, net run rate, head-to-head where applicable, published decider |
| Knockout tie | Super over under declared rules, then replay if unresolved |

For top-four playoffs, 1 plays 2 for a place in the final. The loser plays the winner of 3 vs 4 for the second place. Record byes, seeded positions and draw history. Prevent duplicate fixtures, team overlap and double-booked channels. Validate uneven groups and odd team counts before publishing.

### Match day

1. Send deduplicated reminders, provisionally 24 hours and 30 minutes before the fixture. Captains confirm availability or request a reschedule. Record both approvals and notify affected players once.
2. Open check-in, validate registered squads and bench, resolve conflicts, then create one linked lobby in the assigned channel. Support captain handover if the captain is absent.
3. Run the standard toss, start review and game. Match staff can pause and investigate disruptions. Log roster changes, substitutes, disconnects, forfeits and abandoned games.
4. Store the result once. Update standings, player totals and the next fixture from that result. Queue graphics separately. A failed upload must never score a game twice.
5. Mark contested results provisional. Hold affected progression until a ruling. Archive the confirmed scorecard and qualification route.

### Net run rate and corrections

Compute NRR from aggregate runs and legal balls across eligible innings. Use six times runs scored divided by adjusted balls faced, minus six times runs conceded divided by adjusted balls bowled. Count an all-out innings as its full scheduled quota. A successful chase uses actual balls. Convert 17.4 overs to 106 balls. Exclude super overs, no results and unplayed forfeits. Display a dash until both denominators exist. Round only for display.

Publish check-in grace, no-show evidence, appeal window, replay, forfeit, withdrawal and points-deduction rules before entry. Distinguish a server outage from a player no-show. A correction records the original result, reason and reviewer. Rebuild affected tables, awards and rankings. Escalate any already-played dependent fixture for review.

**Exit check** — Simulate odd draws, ties, all-outs, early chases, zero-ball results, byes, no-shows, restarts and a reversed semifinal. Verify final standings independently.

## v3.8 Auctions and contracts

Use `-auction` for an optional fictional-credit auction. Allow manual squads for leagues that skip it.

- **Before bidding** — Publish player consent, role pool, reserve prices, retention limits, bid bands, squad requirements, transfer windows and eligibility. Start trials at 100 Cr per franchise and 15–20 players. No real-money transactions.
- **During bidding** — Show the current player, role, base price, high bid, leading team, purse remaining and deadline. Use one live board with short bid buttons. Start at 20 seconds and extend to at least 10 seconds remaining on a valid late bid. Use server receipt time and a deterministic order for simultaneous bids.
- **Validation** — Check bidder authority, current lot version, clock, minimum increment, balance and roster space in one transaction. Reserve enough purse and remaining eligible players to complete a legal squad. Reject stale, duplicate, self-raising and unaffordable bids privately.
- **Settlement** — Commit one winner, one debit and one contract atomically. Log every accepted bid. Move unsold players to a later round. Define a bounded right-to-match window for eligible former owners before settlement if enabled.
- **Recovery** — Persist lot, leading bid, timer and event history. Pause during outages, restore the remaining time and announce resumption. Require an audited reversal for an incorrect sale.
- **Afterwards** — Track contract duration, release, retention, loans, transfers, replacement eligibility and expiry. Require player consent and appropriate team approvals. Prevent double registration and retroactive lineup edits. Keep match substitutions separate from roster replacements.

**Exit check** — Race two bids at expiry, restart during settlement and replay the same interaction. The purse ledger must balance, each sale must have exactly one owner and no team may be left unable to complete a valid roster.

## v3.9 Careers and rankings

| View | Proposed command and scope |
|---|---|
| Local career | Existing `-stats`, `-lb` and separate `-season` |
| Global | `-gstats`, `-glb`, `-gseason` for verified competitions |
| Tournament | `-tstats`, `-tlb` for one event and edition |
| Franchise | `-fstats` for a team and its historical players |
| International | `-istats` for representative fixtures |

Reuse the existing 15 profile categories and separate MVP, batting, bowling, fielding and all-rounder rankings. Keep raw runs, balls, wickets, catches and milestones exact. Preserve signed performance, including poor games, and use recorded match context for clutch contributions. Show qualification, sample size, scope and scoring version.

**Trial rating multipliers** — International 1.00, premier 0.95, verified domestic 0.85, regional 0.75, eligible verified ranked 0.60, practice 0. Apply only to rating contributions, including negative contributions. A match gets one tier. Compare against an unweighted baseline before adoption. Local unverified games remain local.

Flag repeated opponents, suspicious forfeits, collusion patterns and duplicate results for human review. Give players a correction route. Track the reason for exclusions. Compare roles, match volume, strength of schedule, small samples and access to premier events before publishing global ranks. Run in shadow mode first.

## v4.0 Representative cricket

Players opt into a sporting affiliation without providing government ID. Publish eligibility, change windows, cooldowns, selectors, squad size, reserves and appeals before selection. Permit one affiliation per cycle. Use domestic performance, availability and role balance for shortlists. Log selections and conflicts. Run qualifiers and finals through the same tournament engine. Separate international records from club totals while counting a verified match once globally.

## v4.1 History and recognition

Archive champions, runners-up, scorecards, records, cap winners, player of the tournament, standout fielders, all-rounders and clutch performances. Publish award formulas and tie rules before play. Offer personal trophy cabinets, franchise history, Hall of Fame, optional highlights and season recaps. Keep titles and achievements cosmetic. Respect visibility choices and rebuild honours after corrections.

## Shared engineering and operations

### Records and reliability

- Use stable IDs for guilds, players, competitions, editions, teams, roster memberships, contracts, fixtures, matches, innings, results, auctions, lots, bids, disputes, awards and audit entries. Scope local reads and writes by guild and competition edition. Maintain explicit links for approved global reporting.
- Add versioned migrations, constraints and indexes for active fixtures, eligible players, pending reminders and leaderboard queries. Back up before migration and rehearse restore on a copy. Compare record counts and totals before opening writes.
- Store timestamps in UTC, display local time and test daylight-saving changes. Persist deadlines and pending jobs. Deduplicate by event and recipient. Cancel obsolete reminders after rescheduling.
- Commit match facts and pending publication jobs together. Retry failed messages with bounded backoff. Reconcile uncertain sends before reposting. Keep a staff-visible list of failed jobs and a safe retry action.
- Monitor active games by guild, queue age, interaction latency, rate limits, missed prompts, duplicate jobs, render time, RAM, CPU, disk and database contention. Keep platform diagnostics restricted. Avoid logging tokens, hidden picks or private player notes.
- Gate each new module by guild. During overload defer recaps and analytics first, pause new auctions or starts if needed and protect existing games. Rehearse disabling a module without losing a running match or completed result.

### Discord and mobile

Use existing branding and role emojis. Keep the shared keypad in its current order with zero, cap and score on the first row. Use short labels and private menus for staff actions. Keep public boards readable without colour alone. Reserve space for Discord's ALT overlay. Test long names, missing avatars, truncated menus, stale buttons, disabled DMs and narrow phones. Do not expose unplayed choices in Scout or reports.

### Verification before release

These are proposed tests. Record actual results, host details and failures separately in [TESTING.md](TESTING.md) and [PERFORMANCE.md](PERFORMANCE.md).

| Test | Acceptance criteria |
|---|---|
| Existing regression suite and fixed match replays | Same scores, legal choices, saved careers and graphic pixels for unchanged inputs |
| 10,000 seeded tournaments and 10,000 auctions | Reproducible tables, valid draws, balanced purses and no duplicate winners |
| 100,000 mixed actions | No cross-guild writes, unauthorized actions, duplicate settlements or cap bypasses |
| 1 million ranking simulations | Publish role and tier comparisons, bias findings and final weight decision |
| 105 realistic matches across nine active servers | Include reminders, profile views, standings and up to five auctions on target hardware |
| 200 synchronized matches | Compare last result, p95 latency, missing files, retries and queue recovery with the existing baseline |
| Failure drills | Recover from restart, deleted channel, permission loss, delayed delivery, database restore and duplicate events |
| Limited live pilot | Confirm mobile layout, actual Discord timings, accurate mentions and zero lost results |

### Rollout checklist

1. [ ] Capture the current suite, sample cards, career totals, capacity behavior and a restorable backup.
2. [ ] Build migrations, scope checks and admission controls. Enable foundation and franchises in one internal test guild.
3. [ ] Run a small manual-roster tournament across test guilds. Confirm isolation, standings and correction procedures.
4. [ ] Pilot with two or three partner leagues. Introduce auctions separately after recovery tests.
5. [ ] Compare shadow global rankings with local records. Approve or revise weights before public release.
6. [ ] Expand in waves toward 20–30 servers after target-host load tests. Enable representative events and honours last.
7. [ ] At every release update Discord help, commands, rules, rankings, changelog and operator recovery notes. Publish known limits and a rollback procedure.

## Open decisions

| Decide before | Outstanding questions |
|---|---|
| Foundation | Who verifies partners and hears appeals? Which guild receives reserved slots? What privacy and retention settings apply? |
| Franchise pilot | Who can own multiple clubs? When can ownership and squad changes occur? |
| Registration | Which formats qualify globally? What are grace periods, appeal deadlines, tie rules and withdrawal policies? |
| Auction pilot | What are base prices, increments, role minima, retention and right-to-match limits? |
| Rankings | What minimum samples, tier weights and historic eligibility rules survive testing? |
| Public expansion | Which measured latency and resource thresholds stop rollout? Who handles incidents and restores backups? |
| International selection | How long is an affiliation cycle and how are selectors appointed? |

Record each decision with its date, owner, rationale, test evidence and effective competition edition. Keep the published rules for completed editions accessible.

## Worked examples and edge cases

**Reading guide** — The release plan above records the direction of the project. This appendix expands the examples and adds suggested behavior where the design was still open. Names, dates, prices, IDs, screens and outcomes are illustrative. The existing guides govern live play until a release changes them.

| When working on | Start here |
|---|---|
| The player and staff experience | [A. One player across three servers](#a-one-player-across-three-servers) |
| Teams, branding and rosters | [B. Franchise setup](#b-franchise-setup) |
| A complete season | [C. Example tournament](#c-example-tournament) |
| Live controls and notifications | [D. Match day on mobile](#d-match-day-on-mobile) |
| Tables and rulings | [E. Results desk](#e-results-desk) |
| Bids and contracts | [F. Auction room](#f-auction-room) |
| Profiles and rankings | [G. Career records](#g-career-records) |
| Selection and honours | [H. International pathway](#h-international-pathway) |
| Hosting and testing | [I. Operator playbook](#i-operator-playbook) |
| Resuming work later | [J. Handover](#j-handover) |

### A. One player across three servers

Think of the main server as the home of a World Cup and a premier franchise league. Partner servers can run their own domestic competitions in the style of the BBL, PSL or SA20. Those comparisons describe scale and format. Each organizer supplies its own branding.

**Example journey**

1. Ayaan plays a casual game in North League. His existing local profile still opens without a registration prompt.
2. He uses `-register` to join organized cricket. The bot previews the public name, permanent ID, competition records and visibility choices. He accepts and receives `MW-000127`. A double tap returns that same ID.
3. In Coast League he uses a different nickname. His Discord ID links to the same player. The Coast organizer can see whether he is eligible for that event. They cannot browse his North staff notes, cooldown history or private availability.
4. He signs for Royal Rangers in North and Coastal Kings in Coast. A second North club in the same competition edition cannot sign him. A future edition can have a different contract.
5. A main-server selector can review verified performances. Playing a domestic game does not automatically select him or reserve a premier auction slot.
6. He changes his display name and leaves Coast. Preserve the original scorecards. Flag his current Coast roster place for review. Rejoining must not create a new career, reset a penalty or automatically reinstate expired staff rights.

**Suggested registration fields** — Display name, preferred role, optional secondary role, time zone, regular availability, invitation preference, reminder preference, profile visibility and agreement version. Keep preferred role separate from the captain's match assignment. Collect representative affiliation only when needed. Do not request a legal name, passport or address.

**Server controls** — Draft a private `-server setup` wizard with league details, staff roles, channels, access check, preview and confirmation. Offer settings, verification status, review history and a repair action. Inspect command aliases first. Store IDs so renaming a Discord channel does not break routing.

| Example destination | Public content | Private or restricted content |
|---|---|---|
| League announcements | Registration dates, draw and champions | Draft announcements until approved |
| Fixtures | Match ID, teams, start time, status and link | Reschedule requests and reasons |
| Match channel | Lobby, live game, permanent cards and result | Personal choices and captain controls |
| Auction room | Current lot, bids, budgets and sold list | Bid validation errors and staff pause reasons |
| Results | Confirmed table and public rulings | Evidence, appeals and reviewer notes |
| Staff log | None | Configuration edits, overrides and recovery actions |

One small server may map multiple public destinations to the same channel. Deduplicate the resulting posts. If a private log destination becomes public or inaccessible, suspend that delivery and alert authorized staff. If the bot leaves a guild, stop its jobs, preserve historical references under the retention policy and require an admin to reconnect the configuration.

**Verification example** — An organizer submits North League 2027 with eight teams and rules. A reviewer approves that edition as domestic. A practice cup in the same guild stays local. If the league later changes from human squads to bot-filled teams, suspend new global credits pending review. A published decision should state the affected edition, dates and appeal route. Keep server capacity approval separate from individual event eligibility.

**Discipline scopes** — A local moderator can restrict local participation. A tournament official can enforce that edition's rules. Platform-wide suspension requires a separate authorized review. Record expiry, reason, evidence access and appeal outcome. A staff member managing one of the affected teams must hand the case to another reviewer.

### B. Franchise setup

**Draft command walkthrough** — Buttons and commands should use the same permission checks and record versions. Where the player belongs to multiple clubs, ask for the competition and team before changing anything.

| Example | Expected behavior |
|---|---|
| `-team create Royal Rangers` | Preview name, abbreviation, colours, badge and owner. Confirm once. |
| `-team info RR` | Show home league, current captain, roster size, record and honours. |
| `-team invite @Ayaan` | Show the player the edition, proposed role, duration and response deadline. |
| `-team squad` | Separate confirmed players, bench, pending offers and unavailable players. Keep private reasons hidden. |
| `-team owner @Mira` | Require a second confirmation from the recipient. Old owner remains until acceptance. |
| `-team manager @Dev` | Specify roster, scheduling or auction rights separately. |
| `-team captain @Noor`, `-team vice @Sam` | Validate squad membership and announce the effective fixture. |
| `-team lineup`, `-team rotation` | Save XI, batting order, keeper, opener and bowling preferences. |
| `-team logo`, `-team colours`, `-team abbreviation` | Preview on both light and dark cards. Save for future fixtures. |
| `-team challenge CK` | Propose a friendly with time and format. Acceptance cannot create a verified fixture. |
| `-team remove @Dev`, `-team leave` | Show unresolved contracts, current games and required approvals before committing. |
| `-team history` | Browse completed editions, past captains, trophies and archived results. |

**Abbreviation examples**

| Input | Outcome |
|---|---|
| Sunrises Meow | SM |
| Sunrisers Royal Hyderabad | SRH |
| Royal Riders followed by Royal Rangers | RR and RRA, using another letter from Rangers |
| A captain supplies RGR | Keep RGR through a rename if still unique |
| Two captains request RGR | Keep the confirmed assignment and suggest an unused alternative to the other captain |

Normalize case and repeated spaces before comparing. For a single word, try up to three characters. Test punctuation, emoji-only names, non-Latin letters and names with identical initials. Keep original display spelling. If a manual choice conflicts with a generated abbreviation before lock, preview the regenerated alternative for the affected team. After lock, require review. Never change an old scorecard. Use the team ID for routing, even when abbreviations match in different events.

**Example squad** — A club with 16 players registers an XI of four batters, one keeper, two all-rounders and four bowlers, with five reserves. A bench of five still allows only two completed match substitutions. If the keeper withdraws before confirmation, validate the revised roles and order again. If no legal XI is available, explain the shortage and offer the captain the permitted alternatives. No silent bot filler in a human-only event.

**Two managers edit together** — Mira opens roster revision 7. Dev saves revision 8. Mira's stale save shows what changed and offers Reload. Do the same for a player accepting two offers concurrently. A pending invitation never guarantees a seat or spends auction funds.

### C. Example tournament

**North League 2027** uses eight franchises, a single round robin, 11v11 T20 games and top-four playoffs. A manual-roster pilot can run before auctions exist. For an auction edition, insert the auction between franchise approval and final squad lock.

| Draft organizer action | What the bot should preview |
|---|---|
| `-tour create` | Title, edition, organizer, tier request, channels and visibility |
| `-tour settings` | Teams, match size, overs, format, points, deadlines, tie rules and exclusions |
| `-tour register` | Entry requirements, club eligibility, roster method and waitlist |
| `-tour teams` | Applicants, approved clubs, missing captains and squad checks |
| `-tour draw` | Seed or random draw, pairings, byes, projected games and conflicts |
| `-tour fixtures` | Filter by round, team, date, live games or my fixtures |
| `-tour table` | Played, won, lost, tied, no result, points, adjustments, NRR and qualification |
| `-tour bracket` | Qualified teams, paths, completed games and pending opponents |
| `-tour results` | Scorecards, provisional decisions, corrections and final standings |
| `-tour archive` | Confirm outstanding protests are resolved and freeze final records |

**Fixture arithmetic**

- Eight teams play seven rounds of four games. Each pairing occurs once, giving 8 × 7 ÷ 2 = 28 league matches. Four playoff matches bring the total to 32. Double round robin gives 56 plus four, or 60.
- Seven teams need seven rounds of three matches and one bye each round, giving 21 league matches. A bye is not a win and creates no player appearance.
- Two groups of four produce 12 group games. If the top two in each group cross over into semifinals, the final makes 15 games. Explain which results carry over before publishing.
- A six-team direct knockout with two opening byes needs five played matches to produce a winner. Preview who receives each bye and why.

**Worked playoffs** — RR finish first, CK second, HT third and SS fourth. CK beat RR in Qualifier 1. HT beat SS in the Eliminator. RR beat HT in Qualifier 2. The final is CK vs RR. A disputed Eliminator leaves the second Qualifier waiting. A changed result must not produce a second final automatically.

**Scheduling example** — The organizer proposes Saturday at 18:00 UTC. Display the viewer's local date and time, including Sunday for a viewer in UTC+8. Save the UTC instant and the organizer's time zone. A reschedule to 20:00 invalidates the old check-in and reminders. If the fixture is created only 45 minutes ahead, skip the missed 24-hour alert. Avoid sending a burst of stale alerts after restart.

Create fixtures even when there are fewer channels than games. Allocate channels by time window with a configurable turnaround gap. If an earlier match overruns, mark the next fixture delayed and inform both captains. An available channel does not override the global slot limit. Check shared players across leagues without publishing private schedules.

**Withdrawals** — Before the draw, promote an eligible waitlisted team with explicit acceptance. After the draw, publish a revised fixture version. After play starts, apply the prepublished policy for played and remaining games consistently. Keep the original games accessible even if excluded from standings. Decide whether a replacement inherits points before registration opens.

### D. Match day on mobile

Suggested compact screens use the existing Mid Wicket mark, team colours, Design 05 controls, custom numbers and role emojis. The bracketed labels below illustrate actions. They are not additional graphics to generate per ball.

~~~text
NORTH LEAGUE   R3 · MATCH 12
RR v CK        20 overs · 11v11
RR 11/11 ready     CK 10/11 ready
Waiting for CK to confirm their XI
[Check in] [Squad] [Rules]
[Captain tools] [Fixture]
~~~

The captain control uses the existing cap icon. Put less frequent tasks such as substitutions, deputy handover, reschedule and match reports in private menus. Show role icons for batter, keeper, all-rounder and bowler, plus readable text in menu descriptions. Explain exactly what blocks Start. A completed toss stays attached to its side when the roster changes.

~~~text
LIVE    RR 124–4    14.2 / 20
Need 37 from 34 balls
[0] [cap] [Score] [Scout]
[1] [2] [3]
[4] [5] [6]

SCORECARD
[RR Bat]   [RR Bowl]
[CK Bat]   [CK Bowl]
[Analysis] [Player stats]
~~~

Treat this as a layout sketch. Keep the current control positions and legal choices when connecting fixtures. Group scorecard buttons by team even when the second team bats first. Leave unavailable innings clearly marked. Use one private navigation message per viewer so spectators do not change another person's page.

**Notification sequence**

1. Both captains can independently queue their own next player using the cap or `-next @player`. Send one advance alert. Repeating the same selection through the other control must not send another.
2. When the wicket falls or the over ends, recheck the nomination. If legal, ping the player for the actual turn. If stale, prompt the relevant captain. Becoming striker after a single also needs a turn prompt.
3. A replaced nomination cannot trigger a later turn alert. Key notifications by fixture, innings, turn, purpose and recipient so retries do not suppress a genuinely new turn.
4. Keep Scout open to spectators and both sides. Show the last six completed selections separately for batting and bowling, dismissal and wicket numbers, runs and balls, wickets, runs conceded and overs. Never publish a pending selection or confuse the bowler's chosen number with runs conceded. Reset at the innings boundary.
5. Keep wicket cards with the dismissed player's avatar or fallback, name and figures. Retain completed over cards. Reuse the existing match summary and Player of the Match presentation. Show practice or unverified status clearly.

**Example interruption** — A captain issues `-sub @Ayaan @Sam` during a catch. Sam has 60 seconds to accept. Validate his event registration, availability and eligibility again at application. Settle the catch first. If the innings continues, apply the existing slot and quota rules. A dismissal cannot be undone. If the match ends on the delivery, close the pending request without using a substitution. A second acceptance after restart cannot spend another change.

**AFK and network failures** — Preserve the existing `-break`, `-ready`, batting deferral, retirement, bowling backup and cooldown rules from [RULES.md](RULES.md). Keep match incidents separate from tournament no-shows. If a delayed bot prompt or outage caused a timeout, preserve timing evidence for staff review. Do not automatically count a platform incident as deliberate absence.

### E. Results desk

**Points example** — RR play seven games, winning four, losing one, tying one and having one no result. Their total is 4 × 2 + 1 + 1 = 10. A one-point sanction gives 9. Show the deduction and ruling separately. If a tie is decided by a super over for league points, apply the win/loss policy once. Do not also award tie points.

**Worked net run rate for RR**

| Game | RR score | Adjusted balls faced | Opponent score | Adjusted balls bowled |
|---|---|---:|---|---:|
| 1 | 180–5 in 20 | 120 | 150 all out in 17.4 | 120 |
| 2 | 121–3 in 15.2 | 92 | 120–8 in 20 | 120 |
| Total | 301 | 212 | 270 | 240 |

The first opponent actually faced 106 balls but used its full 120-ball quota for NRR because it was all out. RR's chase used 15 × 6 + 2 = 92 balls. RR's aggregate scoring rate is 301 × 6 ÷ 212 = 8.518868. Its concession rate is 270 × 6 ÷ 240 = 6.75. Display **+1.769**. Do not average two individual match NRR values or sort by rounded display values.

**Tied table** — If two teams finish on 10 points and five wins, compare full-precision NRR. If still equal, apply the published head-to-head rule. For three or more tied teams, define a mini-table or a different published decider before kickoff. Do not let database order or team names silently decide qualification.

| Incident | Treatment to specify in the rules |
|---|---|
| No-show before a ball | Check grace time and evidence. Award only authorized table points. No invented score or player figures. |
| Abandoned in progress | Preserve the partial record. Mark result pending a resume, replay or no-result ruling. |
| Forfeit after play starts | Separate table points, NRR eligibility, local ranked eligibility and global eligibility. Never manufacture remaining deliveries. |
| Corrupt or duplicated report | Quarantine the conflict, compare match ID and result revision, then replay processing once. |
| Discord post fails after completion | Result remains saved. Retry the missing publication only. |
| Protest after qualification | Freeze affected advancement, retain unrelated fixtures and request an independent ruling. |

**Correction walkthrough** — Fixture N27-R3-12 originally credits CK with a win. A finalized ruling voids that match and orders a replay. Preserve revision 1, record the reason and reviewer in revision 2, reverse the original competitive contributions, rebuild affected standings and link the replay to its predecessor. Only the accepted outcome counts. Check both clubs, individual stats, qualification thresholds, awards and public messages. Keep a visible correction note. Restrict private evidence to the review team.

### F. Auction room

**Draft sequence** — `-auction create`, player registration, eligibility review, retained players, purse reconciliation, published lot order, practice lot, live auction, unsold round, squad validation and final contracts. A practice lot must never spend the real competition purse. Let managers browse available players by preferred role, previous verified record and availability. Give every franchise the same public information.

~~~text
NORTH LEAGUE     LOT 17 / 120
Ayaan Khan       All-rounder
Base 1.00 Cr     High 4.50 Cr · RR
Next 4.75 Cr     8 seconds left
[Bid 4.75] [My squad] [Purse]
~~~

**Illustrative increments only** — Below 2 Cr add 0.10 Cr, from 2 to below 5 add 0.25 Cr and from 5 upward add 0.50 Cr. Compute the increment from the current high bid. The first bid is the base price. Publish boundary examples such as 4.75 → 5.00 → 5.50. Store values as integer hundredths of a Cr. Never allow a stale button labelled 4.75 to silently spend 5.00.

**Purse and squad examples**

- RR start with 100 Cr and charge 18 Cr for retentions. The opening purse is 82 Cr. Retained players occupy actual squad seats.
- Later RR have 12 signed players, need at least 15 and have 8 Cr left. Buying this lot would leave two required places. If the cheapest legal pair costs 0.50 Cr each, the highest affordable bid is 7 Cr.
- If they still require a keeper costing 2 Cr and another player costing 0.50 Cr after this purchase, the ceiling falls to 5.50 Cr. If the current lot fills the keeper slot, recalculate the remaining requirements before rejecting a bid.
- If 8 teams each require 15 players, 120 eligible signings are needed including retentions. With only 110 eligible players and no retentions, block launch and explain the ten-player shortfall. Check scarce roles too. A player eligible for two roles cannot count as two people.
- A team with 20 of 20 players cannot bid even with money left. A team at the minimum can pass on optional additions. Unused credits expire or carry forward only under a declared rule.

**Timing and concurrency** — For a trial 20-second lot, a bid accepted after 16 seconds moves expiry to second 26. A new bid at second 23 moves it to 33. A bid at second 2 should not shorten the original deadline. Specify the exact cutoff in the rules, for example receipt strictly before expiry. Serialize bids and closure per lot. At equal receipt times use a recorded sequence. Retry the same interaction ID without bidding twice.

**Example dispute** — CK and RR both press Bid 4.75. CK's valid bid is accepted first. RR receive a private notice showing 5.00 as the next bid. If CK lack budget, reject CK before evaluating RR. During a disconnect, freeze bidding, show the last accepted price and restore the remaining clock after reconciliation. Avoid one public post per timer tick.

**Right to match and unsold players** — If enabled, a former club may match a provisional winning bid within a published window. Recheck its quota, purse, roster and eligibility. If accepted, debit only that club. A decline or timeout settles the original winner. No valid opening bid sends the player to the unsold pool. Record any agreed reserve change before reopening. Set limits on repeated rounds and define a legal fallback if teams remain short.

**After sale**

| Event | Required record and checks |
|---|---|
| Retention | Prior contract, explicit player agreement, season, retention count, price and purse charge |
| Transfer | Releasing club, receiving club, player acceptance, effective time, roster checks and ledger entries |
| Loan | Parent club, temporary club, end date, recall rules and single playing eligibility at any instant |
| Withdrawal | Verified status, replacement deadline, price cap, role and any refund authorized by published policy |
| Replacement | Vacated roster seat, approved new contract, effective fixture and history of the original player |
| Contract expiry | Release future eligibility, preserve earned records and cancel outdated pending actions |

Reject retroactive transfers and changing an active XI by editing a contract. Keep consent, contract dates and disciplinary reviews independent. No paid boost, premium account or owner privilege may change shot legality, catch choices or ranking points.

### G. Career records

**Scope example** — Ayaan makes 40 in a North practice game, 62 in a verified North league fixture and 18 in a verified Coast fixture. Assume both competitive performances qualify. His North all-games total is 102, North ranked total 62, Coast ranked total 18 and global verified total 80. A tournament view includes only its own edition. Opening a global career from another server must not count either result again.

**Example commands** — Keep `-stats @Ayaan`, `-stats ranked`, `-stats practice`, `-lb bat`, `-lb field`, `-lb alr` and `-season 2026 bowl` local. Proposed additions include `-gstats @Ayaan`, `-glb bowl`, `-gseason 2027 field`, `-tstats N27 @Ayaan`, `-tlb N27 runs`, `-fstats RR` and `-istats @Ayaan`. Show a competition picker for ambiguous abbreviations. A tournament edition can cross January 1 without splitting its own table. Calendar-year rankings still use UTC boundaries.

**Profile inventory to preserve** — See the [portrait gallery](samples/portraits/index.html) and [current guide](COMMANDS.md). The scope heading and qualification text should reflect the selected view.

| Page | Details to retain or adapt |
|---|---|
| 1. Player overview | Avatar or initials, matches, wins, form and highlights |
| 2. Batting | Runs, innings, balls, not outs, average, strike rate, fours, sixes, boundary share, ducks and golden ducks |
| 3. Bowling | Balls, overs, conceded runs, wickets, average, strike rate, economy, 3–4 and 5+ hauls |
| 4. Fielding & keeping | Opportunities, catches, drops, conversion and keeper catches |
| 5. Clutch & recovery | Tracked pressure performances and set-batter dismissals |
| 6. Milestones & records | High score, fastest 50 and 100, best figures and hat-tricks |
| 7. Recent form | Last five results with contributions, win rate and streak |
| 8. Awards & badges | Player of the Match, MVP points and earned badges |
| 9. Rankings | Overall, batting, bowling, fielding and all-rounder places and qualification |
| 10. Match impact | Positive and negative contributions by discipline |
| 11. Career progression | Rating and position over the last ten qualifying appearances |
| 12. Head-to-head | Permitted human opponents and results |
| 13. Batting analysis | Shot choices and dismissals by number |
| 14. Bowling analysis | Bowling choices and wickets by number |
| 15. Hall of fame | Cap wins, honours and personal records |

Keep the two-dropdown leaderboard structure. Start on MVP, then offer MVP & awards, batting, bowling, fielding, pressure & breakthroughs and rankings. Preserve direct metric access such as `-lb fast50`. Keep shared places for tied values. Show a reason for an empty view and an action to change scope. Do not render unavailable historical details as zero.

**Local qualification reference** — Overall needs 10 ranked appearances. Batting and bowling each need 60 relevant balls. Fielding needs five chances. All-rounder needs 60 balls faced and 60 bowled. Average needs three dismissals, strike rate 30 balls faced and economy 30 balls bowled for the relevant leaderboards. Display progress, for example 48/60 balls faced. Decide global and short-event thresholds independently so an entire short tournament does not end without eligible leaders.

**Scoring example** — Keep raw MVP points separate from signed ratings. A match with 35 runs, two wickets and a catch yields 35 + 40 + 10 = 85 raw MVP points under the current counting formula. If a separate trial rating calculation yields +20 in a domestic match, the proposed 0.85 weight gives +17. A −10 contribution becomes −8.5. Neither changes the 35 runs or two wickets. Retain full precision until display. Compare whether discounting losses creates an incentive to stay in lower tiers.

**Eligibility pipeline** — Check the authoritative match revision, competition and edition, verification at the time of play, participant identity, ranked eligibility, practice status, forfeits, autopilot and any active dispute. Save the inclusion or exclusion reason per player and scope. Historical records without detailed pressure tracking must remain identifiable. Never infer an old keeper catch or clutch event from a summary total.

**Simulation design** — Reuse the same seeded match outcomes for weighted and unweighted comparisons. Include equal-skill players with unequal schedules, specialists and all-rounders, keepers with different chances, substitutes, new players, repeated weak opposition, high match volume, limited premier access, strong performances in losses and poor performances in wins. Measure role representation, top-ten stability, recovery after a poor game, rating spread, tier bias and correlation with simulated skill. Publish seeds, assumptions, exclusions and uncertainty. Do not describe simulated outcomes as evidence from live players.

### H. International pathway

Example route for a player is domestic registration → verified fixtures → selector shortlist → invitation → availability confirmation → final squad or reserves → qualifiers → international finals. Premier franchise selection and representative selection are separate opportunities. A domestic organizer cannot sell or guarantee an international place.

- Publish affiliation deadlines, squad sizes, reserve call-up rules, eligibility cutoffs and available fixtures. One player can represent one side in a cycle. Never infer an affiliation from a nickname, guild or location.
- Show selectors relevant batting, bowling, keeping, fielding, pressure and recent form, with sample sizes. Include availability and role coverage. Record who selected the squad and why a late replacement was permitted.
- Example conflict — A player has a domestic final and a qualifier at the same time. Notify them privately, allow the declared availability and reschedule process, then use an approved reserve if necessary. Do not automatically forfeit either team.
- Publish tournament MVP, batting and bowling caps, fielding and all-rounder honours when supported by the event rules. Define joint awards or tie-breaks in advance. Keep competition trophies separate from calendar-year awards.
- A recap might show a successful chase, a five-wicket haul or a final-over comeback. Derive it from completed deliveries. Link back to the relevant fixture. Correct or withdraw it if the underlying result changes.
- Keep archived honours tied to player and team IDs. A later rename must not move a trophy to a different franchise. Cosmetic titles, badges and trophies carry no gameplay advantage.

### I. Operator playbook

**Where to inspect first in v3.4** — These are integration points to review when implementation starts. Recheck the current branch before editing.

| Concern | Existing files or directories |
|---|---|
| Configuration and process lifecycle | `config.js`, `index.js` |
| Persistence, migrations and history | `database/db.js` |
| Commands, components and help | `commands/index.js`, `commands/buttons.js`, `commands/help.js` |
| Slots, setup and recovery | `systems/lobbies.js`, `systems/setup.js`, `systems/flow.js` |
| Match rules and decisions | `systems/actions.js`, `systems/engine.js` |
| Existing individual cup | `systems/cup.js` |
| Discord delivery and interactions | `systems/discord.js`, `systems/traffic.js`, `systems/taps.js` |
| Graphics and avatars | `utils/views.js`, `utils/render.js`, `utils/graphics.js`, `utils/portrait.js`, `utils/encode.js`, `utils/avatars.js` |
| Performance diagnostics | `commands/performance.js`, `utils/metrics.js`, `tests/performance.js` |

Keep franchise, tournament, auction and cross-server reporting logic in separate modules behind the same bot. Avoid a fork of the live match engine for every league. Defer Redis, PostgreSQL and a second bot until a measured bottleneck or operational requirement warrants a migration.

**Data integrity examples**

| Record | Constraint or replay rule |
|---|---|
| Player | One Discord ID and one permanent public ID per identity |
| Team entry | Unique team and normalized abbreviation within the competition edition |
| Membership | At most one active playing club per player per edition, with dated history |
| Fixture | One active game per fixture and one active game per channel |
| Match participation | One active official appearance per player across all guilds |
| Result | One accepted revision per match, with superseded revisions retained |
| Auction | One settlement per lot, one debit per sale and no negative purse |
| Scheduled message | Unique event, revision, purpose and destination or recipient |
| Rating entry | Unique match revision, player, scope, discipline and rule version |

Store player links, team snapshots, result facts and pending publication tasks separately. Rebuild derived totals from accepted facts. Use the same eligibility function for button and command flows. Keep database transactions short. Do not wait for Discord, an avatar or an image worker inside a transaction.

**Load scenarios**

| Scenario | Expected behavior |
|---|---|
| 7 partners × 8 plus 20 official | 76 games across eight active guilds |
| 8 partners × 10 plus 25 official | 105 games across nine active guilds, with 95 global places unused |
| 175 partner games plus 24 official | Reject another partner start, admit the 25th official game |
| 160 partner games plus 40 official | At 200, further starts wait regardless of guild |
| 15 games on one verified domestic server | A 16th is blocked by its guild limit even with global room |
| 5 live auctions and a sixth ready | Keep the sixth scheduled or queued. Do not start its countdown. |
| Restart with more saved games than available slots | Preserve overflow state, retry fairly and prevent duplicate timers |

Use enough authorized guilds to reach 200 without bypassing quotas. For example, 11 verified partners × 15 plus one verified partner × 10 plus 25 official = 200. Test ordinary matches competing for slots with scheduled games. The 25 protected slots apply within the 200 ceiling. Idle auction rooms and scheduled fixtures are not active matches.

**Benchmark checklist**

1. Record commit, CPU allocation, worker count, RAM, disk, network, database size, request budget, roster distribution, random seed and simulated versus live delivery.
2. Repeat the existing short comparison commands on isolated test data. The existing harness alone does not exercise future league modules.

~~~sh
node tests/performance.js 200 25 --matches
node tests/performance.js 200 --matches --burst --limited --mixed
~~~

3. Add a mixed scenario with 105 matches, 11v11 T20 lineups, 30 configured partners, eight simultaneously active partners, the main guild, auction bids, fixture reminders, profile reads, leaderboard reads and disputed results. Repeat with the 200-slot distribution above.
4. Synchronize tosses, wickets, innings breaks and finishes. Measure first, median, p95, p99 and last delivery separately. Record cleanup time separately from the last visible result. Count expected files by channel and match state because an unplayed innings can legitimately omit scorecards.
5. Inject late interactions, failed attachment uploads, missing avatars, rate limits, one noisy guild, database contention, a deleted channel and a restart between result commit and publication. Check player deadlines, fairness across guilds, fallback text and duplicate processing.
6. Compare with the same workload and hardware before changing host size. If 3 dedicated vCPUs miss targets, compare 4 under identical conditions. Report rendering, network and Discord queue delays separately. More CPU alone cannot clear a request backlog.

**Release blockers** — Stop expansion on cross-guild data exposure, lost results, duplicate awards, double debits, an illegal roster, cap bypasses, leaked picks or lost match recovery. Agree numeric latency, queue and memory thresholds before the pilot. The historic 8.22 s and 14.0 s burst timings are comparison points, not live service guarantees.

**Recovery order** — Pause affected new admissions, preserve active games, capture incident IDs and timestamps, reconcile saved slots and accepted results, resume urgent interactions, retry missing public cards, then restore standings updates and optional recaps. Never restore an old database over newer completed games without reconciling the intervening records. Test restoration on a separate copy first.

### J. Handover

**First implementation session**

1. Read the current guides and inspect the branch, aliases, database schema and saved match format. Record what changed since v3.4.
2. Confirm the main guild, verification authority, initial privacy policy and pilot guilds. Leave the new features disabled elsewhere.
3. Capture baseline tests, representative cards and local career totals. Prepare a restorable database copy.
4. Build the identity and guild boundaries, then test the same player, role name, team abbreviation and competition name across two guilds.
5. Add server admission policies to the shared match entry paths. Exercise the exact capacity cases above.
6. Add persistent clubs and a saved XI. Run one manual fixture through the existing match flow before implementing a full season.

**Decision log template**

| Date | Owner | Decision and reason | Edition or version | Evidence | Revisit when |
|---|---|---|---|---|---|
| Pending | Unassigned | Example — choose minimum global qualification samples | Shadow trial | Simulation and pilot report | Role or access bias appears |

**End-of-session record** — Record the last completed checklist item, changed files, schema version, enabled guilds, tests run, observed timings, unresolved failures, rollback point and the next concrete task. Keep credentials, raw personal data and private moderation material out of this document.

**Current handover** — Planning only. No future module is marked implemented, migrated, benchmarked or deployed by this roadmap update. Start at v3.5 unless a subsequent decision log supersedes it.
