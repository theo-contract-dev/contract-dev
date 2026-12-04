# Changelog

## 6.0.0 — 2026-11-28

Fixes (2026-12-04):

- `metric create "<name>" --on group:<group> --column <key|label>` makes a metric over a group's column, as the help
  said; it was refused with "Missing --call or --each". `--aggregate` takes sum, avg, min, max or count, `--split`
  contract or none, `--unit` usd or number, and the activity flags (`--where`, `--value`, `--read`, …) are refused
  there, where the server would have changed or dropped them.
- `alert show` uses the app's words: `alerted: N times` with each one Sent, Alerting or Cleared; one fired alert says
  when it opened and cleared, its evidence, and `messages sent: N` (`message 1`, `message 2`). `episodes`, `acked`,
  `escalated` and the notification count are gone.
- `channel add discord` and `channel add webhook` say those destinations can no longer be added (existing ones still
  receive); `channel add email` and an empty `channel` list point to the app's Settings → Message destinations. A
  disabled destination named in `--to` says `contract-dev channel enable <id>`, in place of a Settings switch the app
  does not have.
- Help: every `--read "t0=token0()"` is quoted (unquoted, the shell refused the line); `watch --abi` and `contract
  set-abi` say a pasted ABI is read ahead of the explorer's, which only fills in what it lacks (they said the explorer's
  wins), and `contract show` says which is used; table, group and state metrics say their earlier values are read
  back where the chain has them (they said "from now on"); the `group rule add` example uses Lido's vault factory, as
  Uniswap v3's makes over 25 pools a week and is refused.
- `report create --template` names `--users <Group>` (it said `--user`), and `--user` is refused with "Did you mean
  --users?". A bad weekday names the flag typed (`--day` or `--on`). `metric events` points to `metric --kind
  activity` (it named the refused plural).

Alerts no longer remind (2026-12-03): an alert on a condition sends once when it starts and once when it clears, with
nothing in between. `--remind` and `--no-remind` are refused, and `alert ack` / `alert unack` are gone, each with a
line saying why. `alert update <name> --when …` now changes the rule of an alert on a metric or on users too, in
place: the same alert and page, what it had open closed with nothing sent. On users it also takes `--top <N>` (`--top
all` for the whole group) and `--again-after 7d` (`none` drops it).

Every kind of alert now changes in place, so none is deleted and made again to change its rule: a table's row rule
and a group's column rule take `--when` and `--column`; a silence alert `--each` and `--for`; an overdue alert
`--each`, `--answer`, `--match` (`none` drops it) and `--for`; a failures alert `--when`, `--rows`, `--by` (`none`
drops either) and `--for`. Whatever still breaks the new rule sends nothing again. `alert show` on a failures alert
answered "Monitor not found" and now shows it, and a row or column rule that no row carries yet is listed, so it can
be changed and deleted.

Every error from the server now says the flags you typed. The server's tools are shared with the Slack assistant, so
their refusals name the tool's inputs (`againAfter`, `maxAgeSec`, "when: …", "pass by too"); the CLI now turns those
back into flags (`--again-after`, `--max-age`, `--when`, `--by`), and a tool the refusal names into its command
(`create_metric` → `contract-dev metric create`). Quoted values and plain English are left as they are.

A consistency pass over the whole CLI (2026-12-03):

- `group column delete <group> <key|label>` takes a column off a group's table, with the alert that judges it and the
  metric that rolls it up. A column could be added from the CLI and never removed.
- No command previews. `metric create --preview` was the last one and is gone; `--preview` on any command is refused
  with one line (`--preview is gone: every command saves what it makes at once, and its delete removes it`). `table
  create --preview` used to save the table without saying so.

- A flag another command takes is refused before the command runs (`Unknown flag --formula for contract-dev
  whoami`). A flag the command takes that did nothing on that line is said after it ran, on stderr: `Note: --sort had
  no effect here.` Until now both were dropped in silence.
- A missing argument is said one way on every command: `Missing the alert (name or id): …`, `Missing --on (what the
  alert is on): …`, each with the line to type. They were worded three ways ("Missing required", "Name the", "Say
  which").

- A mistyped flag is refused before the command runs, with the closest real flag (`Unknown flag --limt. Did you mean
  --limit?`). Until now most commands dropped it in silence and ran as if it had not been typed.
- A mistyped subcommand answers in one line, the same on every command, with the closest match (`Unknown command:
  contract-dev alert shwo. Did you mean "show"?`), in place of the whole help text.
- Help fits the terminal: a line wider than the window (some ran to 196 characters) is carried on under its own
  column, never past 120. Twelve help lines whose columns were a space out are aligned.
- Every list prints the same way, a header row over aligned columns: `contract`, `wallet`, `channel` and `alert
  fired` had no header, `metric` had one in capitals, and `table list` set its names to the right. `alert fired` gives
  times to the minute and says Open or Cleared.
- `holders` with a flag and no contract said "Cannot read properties of undefined"; it now says the contract is
  missing. `alert update` with no name says so, in place of "Nothing to change".
- One word for each thing in what is printed: `status` and the plan line say alerts (they said monitors), `overview`
  says group (it said segment), and the help no longer names commands that are gone.

`user` is reworded: a group of users is made in one command, and tracking is its own. Until now a workspace had "one
definition" written whole (`user define`, `user update`), a group was a quoted phrase
(`--segment "Traders={Swaps} > 0; rank Volume"`) whose numbers had to be defined first, and who is tracked was another
phrase whose lines replaced each other (`--track "Traders top 800"`). The old words are gone, not kept as other names:
each is refused with the word to use.

- `contract-dev user create <Group> --type traders|holders|other --who <Event>.<field> [--on <contract|tag:<g>>]
  [--count <Label>=<Event>] [--sum "<Label>=<Event>.<field> [token …] [show usd]"] [--column …] [--formula …]
  [--status …] [--rank <Label>] [--when "<rule>"] [--show "<Label>, …"]` makes a group whole: what kind of user it is
  of, its who lines, its numbers, what it is ranked by.
- `--type` is required and replaces `--judge`: a group says what it is of, and nothing is guessed from what it ranks
  by. `traders` are judged by how often they act, and where else its tracked users trade and what they hold are looked
  up; `holders` are judged on what each holds (the number `--rank` names), and what they hold elsewhere is looked up,
  their trades are not; `other` (voters, claimers) are judged by how often they act and nothing is looked up
  elsewhere. `user update <Group> --type …` gives one to a group made before this, which `user show` marks. With no `--when` a user is in the group once it did any of its `--who` events; the count
  that rule reads is made for an event that has none (`Swaps` for `Swap`). `--when` is for a group cut from numbers that
  are there already (`user create Whales --when "{Volume} > 1000000"`), and a rule that names a number nobody made is
  refused with the ones there are. A count and a sum are written label first (`--sum Volume=Swap.amount`, where it was
  `--sum "Swap.amount:Volume"`). `--on` narrows the group's who lines to a contract or a contract group, and its counts
  and sums with them.
- `contract-dev user update <Group> … [--remove <Label>]` changes one group and keeps the rest of it.
- `contract-dev user delete <name>…` takes out a group (a rule's or a list), a number by its label, or an event's who
  line. It replaces `user update --remove` and `users segment remove`.
- `contract-dev user import <file|0x…> --as <Group>` (it was `--segment "<name>"`).
- `contract-dev user track <Group> [--top <N>] [--by <Label>]` tracks one group and leaves the others as they are;
  `user track <0x…>…` tracks addresses themselves (kept in a group called Watchlist, which the set takes first);
  `users untrack <Group|0x…>…` stops; `user track` alone shows who is tracked, of how many the plan allows. The first
  time a group is tracked by name the command says that the set is now only what is named (until then it is the top of
  each ranked group, taking turns).
- `contract-dev user list [<Group>]`, `users summary [<Group>]`, `user list [<Group>] --holdings`: the group is named
  after the command (it was `--segment <name>`). The command says "group" where it said "segment", the server's own
  notes and refusals included.
- `contract-dev user show` prints what is made as the flags that make it, the groups one a line with their counts.
- Gone: `user define`, `users segment remove`, `--segment`, `--track`, `--priority`, `--judge`.

Changed before release (2026-11-30): `notify` is two commands, `alert` and `report`.

The app's Notifications page became two pages, Alerts and Reports, and the CLI follows it: one command for the alerts,
one for the reports, each listing its own. Until now `notify` made and listed both, `alert` alone listed what fired,
and `query monitors`, `query alerts` and `query reports` asked the same three lists again. There is one way to each
now. The old words are gone, not kept as other names: each is refused with the line to use, built from what was typed
(`notify add alert "Large swaps" --each Swap …` answers `contract-dev alert create "Large swaps" --each Swap …`).

- `contract-dev alert [--type activity|condition] [--status <status>]` lists the alerts set up (it was
  `notify --type alert`); `alert create …` makes one with the flags `notify add alert` took; `alert show | set | rename |
  pause | resume | delete | ack <name>` are what `notify` did for an alert, and `alert unack <name>` hands a
  reminding alert back.
- `contract-dev alert fired [--last <n>d | --since <date> [--until <date>]] [--open] [--limit <n>]` is what fired (it
  was `alert` alone, and `query alerts`): newest first, under a line of how many fired and how many are still open,
  and how many each alert opened. `alert show <id>`, `alert ack <id>` and `alert unack <id>` still take the id it
  prints. With `--json` it returns the totals and the rows (`total`, `open`, `byMonitor`, `alert`), no longer a
  bare list.
- `contract-dev report [--status active|paused]` lists the reports (it was `notify --type report`);
  `report create "<name>" …` makes one with the flags `notify add report` took; `report show | set | rename | pause |
  resume | delete | run <name>` are what `notify` did for a report.
- A name is looked up on its own list: `alert pause "Daily"` on a report says it is a report and which command has
  it. An alert and a report may share a name.
- Gone: `notify` (and `notification`, `notifications`), `incidents` (and `incident`), `query monitors`, `query alerts`,
  `query reports`, and the older type words `notify add update` and `notify add monitor`. `monitor …` now answers with
  the `alert` line.

Removed before release (2026-11-30):

- `report create --template daily|weekly` (then `notify add report --template`) is gone, and the server no longer hands out the two templates. A report
  has only the lines it is given (`--row`, `--table`): the ready-made ones put active wallets, reverted share and a
  generic volume (tokens moved at today's prices, not a protocol's own) in front of a team that had not chosen them.
  The flag is refused with what to write instead. A report is daily unless `--day <weekday>` makes it weekly.

Changed before release (2026-12-01):

- A group of contracts is `group:<name>` everywhere: `--on group:"Wildcat markets"`, `--row "transactions@group:Pools"`,
  `--who "Deposit.owner on group:Vaults"`, `--scope group:pools`. The app, the docs and the `group` command all said
  group; only this word said `tag:`, and some commands took both. A line with `tag:` anywhere is refused before it runs,
  with the same line in `group:`.

Changed before release (2026-11-30):

- Users are the workspace's own record alone for now: nothing is read of them outside your contracts, so there are no
  tracked users and no holdings elsewhere. `user track`, `users untrack`, `user list --holdings` and
  `alert create --money-moved` are refused with a line saying so, and the help does not list them. Every list and every
  alert is over a group's largest users. A group's type now only says how its users are judged.

- An alert over a group's users is made where every alert is, with a rule you write:
  `alert create "<name>" --on users:<Group> --when "<rule>" [--top <N>] [--again-after 7d] [--to <dest>…]`.
  The rule is judged on each of the group's largest accounts from the workspace's own record, so it holds for every
  kind of account. It names the group's columns (`{LP now}`), `{State}` and figures over a period: `count(Swap, 7d)`,
  `sum(Volume, 7d)` (a third word for the period before), `usual(Volume, 7d)` (the account's own average),
  `hoursSince(Swap)`, `daysSince(Swap)`, `usualGap()`, `ago({LP now}, 7d)`, `peak({LP now}, 30d)`.
  `--again-after` stops the same account being told of each time its figure crosses the line. `alert` lists,
  pauses and deletes it like any alert.
- `user create|update --formula` reads figures over a period: `--formula "Volume 7d=sum(Volume, 7d)"`,
  `--formula "Vs 30d peak=({LP now} / peak({LP now}, 30d) - 1) * 100; show pct"` (the figures an alert's rule reads).
  The column shows on the group's page, which now lists the group's own columns, and an alert's rule can name it.
  It is worked out when users are read, so a group cannot rank by it or be cut by it.
- An alert over users that cannot judge an account for want of history says "Not enough history".
- A group's week on a report is `report create "<name>" --users <Group>…` (`--table users:<Group>` is refused with it).
- Gone, each refused with the line to use: `user alert <Group>` (an alert on accounts "leaving" with its numbers
  built in), `user alerts`, `user alert remove`, `user brief`. No alert is made by itself any more: a group tracked
  or made gets none until one is added.

Changed before release (2026-12-01): every command is its noun, singular, as `group`, `table` and `metric create`
already were: `alert`, `report`, `metric`, `contract`, `user`, `wallet`, `channel`, `skill`. The bare noun lists
(`contract-dev alert`, `contract-dev contract`). The plural is refused with the same line in the singular
(`contract-dev alerts create …` says `contract-dev alert create …`), never kept as a second spelling. `wallet` lists the
watched wallets; `wallet <0x…>` is still any wallet's tokens. `query`'s datasets keep their words (`query events`,
`query wallets`): they name the rows that come back.

Changed before release (2026-11-30): one verb for each thing done, and one command for each thing. Every thing is made
with `create`, changed with `update` and removed with `delete`; the bare word lists. A word that went answers with the
line to say instead, built from what was typed, and sends nothing.

- `alert create` and `alert update` (they were `alert add` and `alert set`); `report create` and `report update`
  (`report add`, `report set`); `metric create` (`metric define`); `user delete` (`user remove`).
- An alert is made by `alert create` whatever it is on. New: `--on tag:<group> --column <key> --when "<formula>"`, one
  alert on every contract of a group and each that joins (it was `group monitor add`), listed as one alert by
  `contract-dev alert` and paused, resumed and deleted there (`group monitor delete` went too); `--level
  critical|warning` on an alert on a metric (it was only on `metric monitor`, which went).
- A metric is made by `metric create` whatever it reads. New: `--on tag:<group> --column <key>` rolls up a column the
  group's table already has (`metric group` did; `metric create --on tag:<group> --call` still adds the column and
  rolls it up). Gone: `track`, `track formula`, `untrack` (`metric delete`), `metric table`, `metric group`,
  `metric events` (`metric --kind activity`). With `track` went the method kinds (`calls`, `reverts`, `revert-rate`,
  `callers`; not collected since 2026-10-22) and `--calldata` (a read given as raw bytes: `metric create` takes the
  function, `--call "f(uint256) returns (uint256)"`). `--word <n>` is the value named: `--call "getReserves().reserve1"`.
- A contract: `watch`, `unwatch` and `rename` are the words; `contract` lists, `contract show` reads one and
  `contract set-abi` sets an ABI. Gone: `watch list`, `watch add|rename|remove|set-abi`, `contract add|remove|rename`.
- A wallet takes the same words: `watch wallet` starts, `wallet` lists, `rename` and `unwatch` do the rest. Gone:
  `wallet add|watch|rename|remove` and `wallet <address>`.
- An alert is made, changed, paused, renamed and deleted by the assistant's own three tools, `create_alert`,
  `update_alert` and `delete_alert`, whatever it is on: each flag is the tool's input of the same name, and what a kind
  of alert does not take is refused by the server in one place for both. What an alert is on is always `--on`: gone
  are `--on-value` (`--on metric:"<metric>"`), `--metric` (the same), `--on-row` (`--on table:"<table>" --happens
  finished`), `--on-member` (`--on group:<group> --happens left`), `--on-event` (`--each`) and `--scope` (`--on`);
  `alert update` takes `--happens`, `--max-age`/`--no-max-age` and `--remind`/`--no-remind` beside `--when`,
  `--message` and `--to`. `--no-warn` and `--no-digest` (for alerts made before 2026-11-08) are gone.
- `query data` (the quiet second word for `query table`) is refused; `find` prints Alerts where it printed Monitors.
- Underneath, the CLI calls the tools by their new names where they changed: `list_fired_alerts` (what fired),
  `create_metric`, `query_table` (the table under `table`), `create_table` (a row per event under `each`, what the
  table shows under `question`), `create_alert` for the group-column form. The server still answers the old names.

## 5.0.0 — 2026-11-17

`users define --column` reads a holding kept per thing (2026-11-28). A contract that keeps what a user holds per thing
inside it (a share of each price range, a balance per market or token id, read as `balanceOf(owner, id)`) has no one
view to ask per user. `--column "<Label>=each <Event>.<field>; read <name>=<call> with user(), id(); …; value <expr>"`
reads once for each thing the user's events name and adds the values up:
`--column "LP now=each Transfer.id; read bal=balanceOf(address,uint256) with user(), id(); read t=tokenOf(uint256) with id(); fixed t; value usd(bal, t)"`.
The event needs a `--who` line, which says whose each event is; `user()` is the user and `id()` the thing, the way a
table's read takes its row's id; the clauses are a sum over event data's (`read`, `fixed`, `field`, `value`). Each
thing is read at the head of the chain, so the figure is what the user holds today for every thing the workspace's
history shows it receiving, where a sum of deposits less withdrawals reaches only as far back as that history.

A segment's users are judged in one of two ways, and `users --activity` takes that way's states (2026-11-28). Users
that do something (traders, voters) are judged each against its own usual pace between actions, not a set number of
days: `Active`, `Slowing` (silent for twice its usual gap), `Quiet` (three times), `Returned`. Users that hold something
(LPs, lenders, lockers, holders) are judged on what they hold: `Holding`, `Added`, `Shrinking` (half its highest of the
last 30 days, or less), `Left`. Which way is told from the segment: one that ranks by a holding (a column read from a
view, or one sum less another), or whose rule reads one, is judged by what its users hold; any other by what they do.
`users define --segment` takes `; judge position <Column>` or `; judge activity` to say it outright:
`--segment "LPs={Deposits} > 0; rank Deposited; judge position Supplied"`. `New`, `Active` and `Dormant` still work
everywhere (under a segment, Active is a user still with it and Dormant one that is gone).

A table of things shows the columns its command names and nothing else. `--found-label "<word>"` now adds the column
saying when each row was found, under that header; with none the table has no such column (until 2026-11-25 every table
showed one, its header read from the opening event's name). `--found-label ""` on update takes it out. The tables made
before the change keep the header they showed.

`table create` and `table update` take `--sort` on a table of things: how it opens. `--sort "Balance"` orders its rows by
that column, largest first (`"Balance asc"` for smallest first); `--sort newest` or `--sort oldest` goes by when its
rows were found. With none it opens newest first; `--sort ""` on update goes back to that. A token's holders by balance:
`table create "Holders" --on <token> --each Transfer --id to --column "Balance=balanceOf(id()); token <token>" --sort "Balance"`.

A row of a table of things has a page of its own only when the table asks for one: `--row-page` on `table create` or
`table update` (`--no-row-page` takes it away), or `--detail`, which names columns for the page and so asks for it. Until
2026-11-25 every table's rows opened one. The tables made before the change keep theirs.

A table of things shows its `--column`, `--count` and `--sum` columns in the order the command names them (they came
all counts, then all sums, then all reads, and the page then listed them in no fixed order). Formula and status columns
follow.

`query metric`, `query metrics`, `query table`, `query transactions`, `query transfers`, `query alerts` and `metric show`
take `--since <date> [--until <date>]`: a window in the past, in UTC dates or times, a date alone as `--until` running
through that whole day (`--since 2026-11-16 --until 2026-11-16` is 16 Nov). A `--where` over records reads `time()`
and the other record words, and `date("2026-11-16T12:00Z")` is that time in seconds.

`table create` and `table update` take `--row-name "<template>"`: what a row is called, over the table's own columns in
braces (`--row-name "{Token 0} / {Token 1}"` names a pool by its pair). The name stands in the table in place of the
id; a column holding a token prints its symbol. `--row-name ""` on update goes back to the id.

A row of a table of things opens its own page (`/tables/<table>/<row>`): the table's columns, what each column split
with `by` breaks into, the latest firing of each watched event, and its id. `table create` and `table update` take
`--detail "<Column>, <Column>…"`: the columns shown on that page and not in the table (`--detail "Hook, Token 0, Token
1, Registered"`). Every column is made the same way; this only says where it shows. On update it replaces the list,
and `--detail ""` puts every column back in the table. (On a table of events `--detail` keeps its meaning: the columns
a row opens onto.)

Reads, windows and history on a table of things:
- `--column "<Label>=<view>(<args>); on {Column}"` reads on an address the row itself holds (each pool's own hook), and
  `; on id()` on the row's id where that is an address (a factory's pools, each its own contract); `; on 0x…` still
  reads one contract for every row. `table update` takes `--column` too.
- `--count` and `--sum` take `last <window>` (`24h`, `7d`, `30d`): a window back from now in place of the whole
  history. `from table:"<table>"` adds up a table of events' rows per row of this one:
  `--sum 'feeusd:Fees 7d from table:"Swaps" last 7d'`, `--count 'Swaps 7d from table:"Swaps" last 7d'`. The link is
  the field the events table says holds this table's rows (`where "id in Pools"`), or `on <field>`. Each keeps a
  metric of the table's own, off the Metrics page, deleted with the column.
- Every number column keeps its value per row and day. A row's page charts them; `ago({Deposits}, 7d)` in a formula
  reads an earlier one; `table show <table> --row <id|name> --last 30d [--series]` reads them back (where each column
  stood at the start and end, the change, its low and high). A windowed column has its whole past; a read, an event
  total and a formula have days from when the table started keeping them.
- A row's page lists the row's own rows from each table of events that points at its table (a pool's swaps).

`metric define --on table:"<table>"` on a table over events adds up the rows the table keeps when `--value` names one
of its columns (or none: a count): `metric define "Swap fees" --on table:"Swaps" --value feeusd --split id`. No event
is read, priced or stored again, and the metric's records are the table's rows. A formula or a `--where` of its own
still reads the events.

`table update` takes `--count` and `--sum`, adding event columns to a table that has rows already (they read its
history again). `by` may join fields with commas (`by tickLower,tickUpper`): one part per set of values, a price range.
A formula reads a split column's parts with `each({Column}, <formula>)`, `amount` the part's total and the split's
fields by name, and `sum()` adds them: `sum(each({Holdings}, usd(amount, token)))` is what is held, in dollars now. A
`from` may name a contract the workspace keeps in the background for its definitions (Uniswap's PoolManager), and a
formula's `last(Swap.sqrtPriceX96)` reads an event stated `--event "Swap.id from <contract>"`.

Breaking: `metric`, `notify add alert` and `alerts` speak the same words as `table` and `query`. `metric define` and
`metric update` take `--on` and `--each`; `metric group` is `--on tag:<group>`, `metric table` `--on table:"<table>"`; a
metric's history is `--last <n>d` (`--last 2w` is 14 days, an hour refused), `metric show` and `metric export` read
`--last` (a state metric 24h, 7d, 30d or 90d; an activity metric whole days) or `--since launch`, `alerts --last <n>d`,
`monitor`'s sightings `--last 24h|7d|30d`, and `notify add alert` takes `--on tag:<group>` and `--each <Event>`
(`--silence --each`, `--overdue --each`). Refused with the word to use: `--group`, `--contract`, `--event`, `--table`,
`--history`, `--days`, `--range` (`--group is gone: say --on tag:<group> (contract-dev metric help).`), the inline clauses
too (`event`, `history`). `watch --group`, `factory --watch --group` and `group rule add --factory --event --field` keep
their words: they put contracts into a group and name the factory's event, not a scope.

Breaking: how far back is `--last <duration>` on every question and table, a number and h, d or w (`--last 1h`,
`--last 7d`, `--last 30d`, `--last 2w`). `--days` is refused: `--days is gone: say --last <n>d`. Events read the events
tool's windows exactly (1h, 24h, 7d, 30d, 90d, 365d; the which-fired summary 24h, 7d, 30d, 90d), and a length they lack
is refused with the ones they have, never rounded. Transactions, transfers, wallets, a table's rows, a metric's records and
alerts count in whole days: `--last 2w` is 14 days, an hour is refused. `--last` and `--since` together are refused.
`table create … --last 30d` reaches back 30 days over the rows it keeps. The `--last "<expr>"` measure shorthand is gone
with it: a group's last value is `--measure <name>="last(<expr>)"`.

Breaking: `table` speaks one grammar, and the flags of the two older ways to make a table are refused, each with the
word that replaced it. There is "a table"; the words "item table" and "live table" are gone from the help and the
output.

| Gone | Say instead |
|---|---|
| `--opens <Event>` | `--each <Event> --id <field>` (the event that announces a row, and its field that names it) |
| `--from events --event <Event>` | `--each <Event>` |
| `--from "<table>"` | `--on table:"<table>"` |
| `--from transactions\|transfers\|wallets\|contracts\|…` | gone: asked with `contract-dev query`, not kept as a table |
| `--group <group>` | `--on tag:<group>` |
| `--contract <ref>` | `--on <contract>` |

`table list` and `table show` take `--on` the same way (`table list --on tag:<group>`, `table show <table> --on
<contract>`). What the words ask for decides how the table is kept: with `--id` (or a read column, a formula, a finish
rule, a `--count` or `--sum` per row) one row per thing, read live over its life; alone, one row per event, asked again
while it is open. `--each` is refused beside `--on table:`.

Breaking: a table is made from events, or built on a table that is. The lists the platform keeps by itself
(transactions, transfers, wallets, contracts, metrics, monitors, alerts, reports) are no longer a way to make one:
`--rows` (4.x's `--from transfers`) is refused, and the server refuses a kept answer over them. They are still asked
with `contract-dev query transactions|transfers|wallets|…`. Tables made from them before still open. A transaction
row's method is the router's on a routed call, which a table presented as the contract's own.

New on `--count` and `--sum`, after `Event[.field][:Label]`, each once, in any order:
- `from <contract>`: the event is emitted by another watched contract (its name or 0x address) and matched to the row
  with the same id: `--count "Bribed:Incentives on poolId from Voter incentives"`. A name that holds a clause word
  goes in quotes (`from "Fee on transfer"`). `--event "<Event>.<field> from <contract>"` does the same for an event a
  rule names.
- `by <field>`: the column is split by one of the event's fields; the row opens onto its parts.
- `token <field>`: the token may be one of the event's own fields (`token token`); the column is then split by that
  token, each part in its own token, and totals in dollars.

Also: `whoami` says "tables" where it said "item tables"; a kept table's line reads "Table under Tables …".

`query` is the one question command, in the same words as `table create`: what it answers once, `table create` with
the same words keeps. `events` and `history` are folded into `query events`, and both are refused with the `query
events` line built from what was typed (`contract-dev events steth --event Swap --window 7d` → `contract-dev query
events --on steth --each Swap --days 7`).

| Gone | Say instead |
|---|---|
| `contract-dev events <contract>` | `query events --on <contract>` (which events fired) |
| `contract-dev events <contract> --event <E> …` | `query events --on <contract> --each <E> --days <n> …` (the events tool) |
| `contract-dev history <contract> --event <E> …` | `query events --on <contract> --each <E> --since launch\|<date> …` (the history tool) |
| `--group <group>` on `query` | `--on tag:<group>` |
| `--contract <ref>` on `query` | `--on <contract or wallet>` |
| `--event <E>` | `--each <E>` |
| `--window` / `--range` on events | `--days 1\|7\|30\|90\|365`; `all` or `1y` → `--since launch` |

With `--days`, `query events` takes the old `events` words (`--read`, `--fixed`, `--where`, `--show`, `--sort`,
`--asc`, `--by`, one `--sum|--avg|--min|--max|--count`, `--limit`, `--address 0x… --chain <id>` for a contract
nobody watches). With `--since`, it takes the old `history` words (`--until`, `--by day|week|month|wallet`, `--who`,
`--value`, `--read`, `--tz`, `--wallet`, `--limit`, `--once`) and refuses the window's (`--where`, `--sort`, `--show`,
a measure). Not carried: the `1h` window (`--days 1` is the shortest) and named `--measure` on events (the events
tool adds up one measure). `query --on table:"<t>"` is refused with `query table "<t>"`; `query --save` stays
refused (`table create`).

New: `users`, who uses the protocol. One definition per workspace in the table's words plus two: `--who
"<Event>.<field>"` (the event's field that is the user; at least one, and a workspace has no users until it is defined) and `--segment
"<Name>=<rule>"` (a named rule a user is in while it holds). `users define` saves it whole with `--count`, `--sum`,
`--column "<Label>=<view>(user())…"` (a position read now), `--formula`, `--status` and `--value`; `users update`
changes one clause; `users` lists the rows with the query's clauses (`--segment`, `--where`, `--sort`, `--by`);
`users show` prints the definition, `users show <0x…>` one user; `users import <file> --segment "<name>"` puts a
list in by hand. The rows are on the Users page.

New on `users --holdings`: idle money by chain and by token (wallets alone), the three largest holders of each idle
token and of each other protocol, and the new and gone-quiet priority users with their groups, last activity and
figures. A user's money here that cannot be put in dollars prints `unknown`, never a dash. `users summary` marks a
biggest action that has another of the same user's in its transaction (a reposition). Every users answer says what
New, Active and Dormant mean and how far back its sums reach.

New: questions about the users. `users summary ["<group>"]` prints every group at once: its users, its new ones, the
number it ranks by added up across the group, the share its ten largest hold, its largest users and its biggest single
actions of the last 7 days. `users --activity New|Active|Dormant` narrows a segment again (the dormant LPs).
`users show <0x…> --event <Event> [--order recent|oldest|largest|smallest] [--page <n>]` lists one event of a user's
actions, by time or by the amount each carried; a swap priced per event now prints its dollars. `users --holdings`
adds where the money is (with you, in other protocols, idle in wallets, owed), the priority users one by one and who
is new or gone quiet. Fixed: `--total` on `users` added up only the rows printed (a group's total came back as its
top user's); it, `--where`, `--sort` and `--by` now read every user of the segment, and the first line says how many
a `--where` kept.

New: the priority set. `users define|update --priority "<Group>[ top <N>][ by <Column>]"` names the users the
workspace looks at in depth (their holdings everywhere read daily, the Users page's first tab), a set number by plan:
one line per group (a segment, New, Active or Dormant, or a list imported by hand), the whole group or its top N by
the segment's rank or a named column, the lines filling the set in the order written. `--priority none` clears it;
with none declared the set is the top of each ranked segment. `users show` prints who is in it, of how many the plan
allows, and which line was cut.

New: sums over event data. `--sum "<Label>=each <Event>; read …; fixed …; value <expr>"` adds up a figure worked out
per event, in `metric define`'s words (a swap priced in its own pool's tokens), and `--sum "<Label>=from table:<name>;
value <field>"` adds up a field a table already keeps. The same words reuse the same data. `field <name>=<expr>`
names a step the value uses, so an event with no token amount (a deposit in liquidity units) can be priced.

New: the overview's board. The app's first page shows what the workspace pins to it, and the pins are made here.
`overview` lists the board: figures, graphs and tables, each in the order it is drawn. `metric pin "<metric>"` puts a
metric on it as a figure (its value, its day's change and a small trend) and `metric pin "<metric>" --graph` as a
graph over the day; one metric may be both. `table pin "<table>" [--rows <n>] [--sort "<column>"] [--asc]
[--columns "<A>, <B>…"]` pins a table's top rows, ranked by `--sort` (largest first; else the table's own order) and
showing the columns named (else its first few); `users pin ["<segment>"]` does the same for the users. `metric unpin`,
`table unpin` and `users unpin` take a pin off and change nothing else. A pin joins the end of its kind; `--first` and
`--after "<name>"` place it. A graph or a table takes the board's whole width; `--half` on two next to each other (graphs come before
tables) puts them side by side, and `--full` puts one back. Pinning something already pinned changes that pin. The board holds 6 figures, 6 graphs
and 4 tables, and one more is refused until another is unpinned. `--pin` on `metric define` (`--pin graph`,
`--pin both`) and on `table create` pins what the command makes. With nothing pinned the overview shows the watched
contracts and their transactions; with pins, the board takes the left of the page and the transactions run down the
right. (`metric pin` was documented before and did nothing since 5.0.0; it is back, on the new board.)

New: a row id of several fields. `table create --id owner,rangeId` makes a table whose rows no one field names: a
liquidity position is its owner and its range together (up to three fields of the opening event). Every event that
reaches such a row says where each field sits, in the id's order joined with a plus: `--event "Staked.owner+rangeId"`,
and `on to+id` at the end of `--count` or `--sum`. Two columns may read one event by different fields
(`--sum "Transfer.amount:Received on to+id"` and `--sum "Transfer.amount:Sent on from+id"`). A read takes the fields by
name (`--column "Shares=balanceOf(:owner, :rangeId)"`); left out, each argument takes the one field that fits it. The
zero address in a field of the id names no row (a mint's sender, a burn's receiver). `table show --row` takes the
fields with a colon between them (`--row 0x…:123`), and a row's answer carries each in full under `idFields`. A
column over a window (`last 7d`) is not kept on such a table.

New in formulas: `per(a, b)`, a rate. It is `a / b`, 0 when both are 0 (nothing in, nothing out) and no value when
only `b` is 0; a plain `/` by zero has no value either way, so a ratio written with `/` is blank on every empty row
(`--formula "Fees per $ emitted=per({Fees 7d}, {Vote allocation} * price(0x…))"`).

## 4.4.0 — 2026-11-08

One command for everything the workspace sends. `report …` and `monitor …` (and `reports`, `monitors`) are retired:
each answers with the `notify` line to use (`report create` → `notify add report` or `notify add alert`, `report
update` / `monitor set` → `notify set`, `report list` → `notify --type report`, and so on). `notify help` now carries
every report flag itself.

Two alerts on a condition the CLI could not make before:
- `notify add alert "<name>" --on <contract> --overdue --event <Open> --answer <Close>… [--match <field>]… --for 3d`:
  something opened and not answered in time (a withdrawal requested and not claimed), each open paired with its own
  answer on the fields they share; without `--match` any answer closes the oldest open.
- `notify add alert "<name>" --on table:"<table>" --column "<label>" --when "value < 1.1"`: a row threshold, the rule on
  every open row of a state table, on a read column. Where it sends is set once on the rule (`--to`, and `notify set
  <name> --to <dest>…` or `--to none` later) and every row's alert follows it, rows that open later included; it no
  longer pages every destination. `notify` lists it as one line however many rows carry it (Alerting while any row
  is); `show` lists the rows, `pause`, `resume` and `delete` act on them all.

Past a plan's limit (more rows, contracts or metrics than the plan allows), the refusal now ends with where to go
next: upgrade in Settings, or contact the team for more than the plan allows.

Metrics:
- `metric show` on a group or table total, or an activity metric, takes `--range 24h` and `--range all` as well as `7d`,
  `30d` and `90d` (`24h` and `all` used to fail with "--days takes a number").
- `metric pause`, `resume`, `decimals` and `export` on a metric that is added up (a group or table total, an activity
  metric) say they are for a state metric on one contract or wallet, instead of "is an state metric … not sampled" or
  "No tracked metric matches".
- A state metric is described as read every minute, not every block, in the help, the README and the skill.

Gone:
- `metric pin` and `metric unpin`, and the `(pinned)` mark in `metrics`: the overview no longer shows pinned
  metrics.
- `--digest` on an alert on something happening. It sends once per block, a block's matches in one message; figures
  every so often are a report with `--every`. `--no-digest` still takes an older digest off.
- An alert on a condition from an event firing (`--event` without `--silence`, `--failures` or `--overdue`): an event
  firing is an alert on something happening, `--event <Name> --message "…"`.
- Alerts on a function call (`--method`, `--on-call`) and silence on a method or on any call (`--silence --method`,
  `--silence` alone), while calls are not collected: they are refused and say to follow the event the method emits.
  `--silence` takes `--event`.

Fixed: `table create … --each <Event> --id <field> --column "Owed=accountDebt(id())"` makes the read column it says
(it was dropped without a word): the view by name, `id()` where the row id goes, `{Label}` for a cell of the row,
then `.output`, `; on 0x…`, `; token <token>`, `; show usd`, `; decimals <n>`.

Also fixed:
- `--top <n>` on `query` and `table create` keeps the n largest (the groups by their first measure with `--by`, the
  rows by `--sort` without); it was taken and dropped without a word, so `--by wallet --top 10` printed 25 groups. The
  help's "Whales" example groups `--by wallet` (`signer` is not a column of a row).
- `table create --each <Event>` with `--status`, a plain `--column <name>`, or `--sum`/`--count` beside `--by` stays
  an activity table; each of them made a state table of the events, silently. A state table is `--id`, `--finished`,
  `--formula`, a read column (`--column "Owed=accountDebt(id())"`), or `--count`/`--sum` without `--by`.

## 4.3.0 — 2026-11-07

One grammar for a metric, of two kinds. `metric define "<name>" --on <what> --call "<read>"…` makes a STATE metric
(how things stand, read every block: a balance, a supply, a formula over several reads; on a group every member read
and added up, `--split contract` keeps each) and `--each <Event>`… an ACTIVITY metric (what happened, from events).
`--on` is a contract or wallet by name or address, `tag:<group>`, `table:"<name>"` (a state table's column added up,
or a table over events counted) or `workspace`. A state metric works on any address; an activity metric watches an
address given as one and says so. `metrics` lists both kinds as one (`--kind`, `--hidden`); `metric show`, `rename`,
`pin` and `delete` take either by name or id. The older spellings (`track`, `track formula`, `metric events`,
`metric table`, `metric group`) still work and say the new one.

The same words inline, anywhere a metric is named: a report row `--row metric:"<name>"` takes any metric, and
`--row "metric:<name>=on steth; call totalSupply()"` defines one for the report, off the Metrics page and deleted
with it; an alert's `--on metric:"<name>"` or `--on "metric:<name>=…"` the same. A report's `--table
"<name>=on tag:pools; each Swap; where … | top 5"` makes a live table for the report, off /tables, deleted with it.

Tables take the same words: `table create "<name>" --on <what> --each <Event>` (with `--id`, `--column`,
`--finished`: a STATE table, one row per thing; alone: an ACTIVITY table, one row per event), `--rows
transfers|transactions|wallets`, `--on table:"<other>"` to build on one. The older `--group`, `--contract`,
`--opens`, `--event` and `--from` still work.

`alert add …` and `alert list` are `notify add alert` and `notify list --type alert`; `alerts` alone is still what
opened. In `notify add alert`, a method called on the contract is `--method <name>` (`--call` is a read now, as a
metric takes one). In `report create`, the weekday is `--day` (`--on <weekday>` still taken).

## 4.2.0 — 2026-10-31

### Added
- `notify`: every notification in the app's two types, a **report** (figures on a schedule) and an **alert** (a
  message when something happens, once per block, or when a condition is met, with the all-clear when it clears;
  `--remind` re-sends it hourly until acknowledged). `notify` lists them
  with the app's statuses (Active or Paused; an active monitor also Alerting or No data); `notify add report|alert`
  makes one; `show`, `set`, `rename`, `pause`, `resume`, `delete`, `send` and `ack` take any of them by name.
  An update sends once per block, the block's matches in one message (no `--digest`).
- `--row "<kind>@<scope>"`: a report's default line (transactions, volume, wallets, an event's count) covers its own
  scope, tag:<group> or a contract, so one report holds the workspace's and a group's side by side.
- `--hidden` on `track`, `track formula` and `metric define`: a value made only for a report or a monitor, kept off
  the Metrics page. Deleting a report (or dropping its row) deletes such a hidden value when nothing else reads it.
  A monitor has one line (no `--warn`), and an event firing is an update, not a monitor. `report` and `monitor` still
  work; an each-time report now prints as an update.
- After a command has printed, the CLI reports it to the workspace's server (`POST /api/telemetry/cli`): the command
  line with secrets taken out, whether it worked, the error shown, how long it took and every request it made with
  its status and time. The command centre's Activity page lists them, so a command that failed or dragged is seen
  without anyone writing in. Sent after the output with a short deadline, never for `login`, `logout`, `help` or
  `version`, never for a command that worked without asking the server, and not at all with `CONTRACT_DEV_NO_TELEMETRY=1`.

## 4.1.0 — 2026-10-30

### Changed
- `factory … --watch --limit <n>` watches the newest n children not yet watched and says how many more exist: a setup's
  default on a factory with thousands of children (the newest ten), the rest named by the person.
- `table create --from events` is one call: the server keeps the rows and makes the table together, and a question it
  refuses leaves nothing behind (a failed column once left the rows under the name). A table may share a name with a
  metric. `describe <address> --chain <id>` answers for any address, watched or not: its ABI, events and functions.
- The skill is two files: `SKILL.md`, what every agent reads (how to work, a one-line index of the commands, the setup
  flow, the rules and the routing table), and `reference.md` beside it, opened when needed (every command's syntax and
  examples, the worked examples, the rules for making monitors, metrics, reports and tables, the packs by kind).
  Well under half the size an agent read before every task (41 KB, was 102). `skills install` writes the server's guide into both.
- A setup is a plan the person confirms, then the data (contracts, groups, tracked values, metrics, tables, the brief),
  ending "Indexing started."; alerts and reports are asked for later.
- Requests wait up to 60 s (was 30), and a tool or query up to three minutes (was one): a view read at every step of a
  90-day series, or a 7-day hourly one, finishes in one call.
- `history` reads the plan's history of a watched contract (90 days on Team) from the store; its help no longer says a
  contract's whole life.
- Every read answer begins with its coverage line: `Covers <from> → <to>` when whole over a window, `Partial …` or
  `Indexing …` with the reason and when to ask again, nothing when whole with no window. A contract nobody watches is
  refused by `events` and `history` with the offer to watch it; nothing is read live for it.

## 4.0.0 — 2026-10-26

### Removed — snapshots under Queries (2026-10-28)
- There is one kind of kept answer: a live table under Tables, made by `contract-dev table create`. Snapshots (an
  answer kept as it was, drawn as a chart or a table under Queries) are gone: `--save`, `--title` and `--draw` on
  `query`, `--save` on `events` and `--save`, `--title`, `--of` on `history` now say so and point at `table create`;
  `contract-dev queries` is gone for good. A snapshot made before this keeps its rows but its page no longer opens.

### Added — the workspace's brief on its protocol (2026-10-28)
- `contract-dev workspace` now prints, after the workspace and its plan, the workspace's brief on its protocol (what it
  is, each group's role, its mechanism, its tokens, what the metrics mean) and what it holds. It is the first command of
  a session: every answer is given in the protocol's terms.
- `contract-dev workspace brief "<text>" | --file <path> [--append]` writes the brief: whole at the end of a setup, or a
  paragraph added under it. No text prints it. It says who wrote it and names what it does not cover: contracts watched
  since it was written whole that it names nowhere and that sit in no group it knows, and groups it does not know.
- `watch`, `watch wallet` and `group rule add` take `--about "<role>"`: one or two sentences on what was added, read from
  its source, put under the brief after the names (or the group's). An agent's watch (Claude Code's mark in the
  environment, or no terminal on stdout) is refused without `--about` or an explicit `--no-about`, which a setup uses
  since it ends by writing the whole brief. A person typing at a terminal is asked nothing.

### Changed — one noun: tables (2026-10-27)
- `contract-dev data` is gone (`data define`, `data list`, `data query`). Rows the workspace keeps are tables: a live table
  straight from events keeps its rows underneath (`table create "<name>" --from events …`), and a second table over the
  same rows is built on the first by name, `table create "<name>" --from "<table>"` with the query's flags: the first
  table's own `--where` carries in, and a table that folds its rows (`--by`, `--measure`, `--breakdown`) cannot be built on.
- `contract-dev query table "<name>"` asks any table: a live table (the rows it reads), an item table's rows (`--among`),
  or a metric's records (`--days`). `query data` is no longer a noun.

### Added — a table's columns, categories and lines (2026-10-27)

- `table create --from events` and `query table|data|metric` take `--column <name>` (repeat it): a listing shows only
  the columns named, in that order. Made with none, a live table shows its `--field` columns alone. No more Time, Day,
  Chain, Contract, Event and Wallet on every event table, and a parameter a formula reads is no longer a column by itself.
- A field worked out with `amount(raw, token)` prints in whole tokens with the token's symbol; its header reads as words
  (`amountIn` → Amount in). Tx is a link to the chain's explorer.
- `--status "<Label>: <Opt>=<rule>; <Opt>"` on any query sets a category drawn as a pill on each row, usable by name in
  the clauses; a table has no pills unless one is set. The same syntax as an item table's.
- `--detail <name>` (repeat it) names the columns each row opens onto, one line per item of a list field: a batch swap's
  swaps under the batch. A field that is one value on one event and a list on another is one list field, the single
  value a list of one, so single and batch swaps sit in one table.
- `table show` and `query` on a table still indexing print that it is, and none of the rows so far.

### Added — table descriptions (2026-10-27)
- Every table takes `--description "<sentence>"`: a sentence or two saying what it shows, beside it on the Tables page
  and at the top of its page. On `table create` for all three kinds (`--from events`, `--from <data>`, `--opens`), and on
  `table update <table>` for live tables and item tables alike (`--description ""` removes it). `table update` on a
  live table also renames it with `--name`. `table list` and `table show` print it.

### Changed — the chain is said, never assumed
- `watch <address>` (one address or several, with or without `--group`) and `block <n>` need `--chain`: an address
  is on every chain, so Ethereum is no longer assumed. Leaving it out says so before anything is sent.
- `address`, `source --out`, `track <address>` and `monitor exclude|include` read the chain the workspace watches the
  address on, and ask for `--chain` when it is watched on no chain or on several (they read Ethereum before).
  `track <name>` reads the named contract's own chain.
- `tx <hash>` without `--chain` looks on every chain the CLI names: Ethereum, Arbitrum, Avalanche, Sepolia, Base,
  Optimism, Polygon, BNB and Monad. `--chain` takes each of those names.
- `wallet <0x…>` lists the wallet's transactions (`--txs` still works); its token balances went with holdings.
  `--approvals` is as before.

### Changed — tables are live, queries are snapshots
- `contract-dev table create "<name>" --from <data>` with `query`'s own flags makes a LIVE TABLE under Tables, asked
  again while it is open: `--from "<data name>"` (event data, a metric's records, a table's rows) or `--from
  transactions`, `transfers`, `wallets`, `contracts`, `metrics`, `monitors`, `alerts`, `reports`. `--opens <Event>`
  still makes a table of things that open and close inside contracts. `table list`, `table show` and `table delete`
  cover both kinds.
- `--keep` on `query`, `events` and `history` is gone (it says what to use instead): `--save` saves a SNAPSHOT under
  Queries, the answer as it was. Live tables are over data the workspace keeps, so `events` and `history` save
  snapshots only.
- `contract-dev queries` lists the snapshots alone; `queries keep` and `queries unkeep` are gone (a snapshot stays a
  snapshot: make a live table from the same question, or with Make live table on its page).
- After a save the CLI says which it made: `Snapshot under Queries, drawn as a table · …` or `Live table under Tables · …`.
- 2026-10-27: `contract-dev queries` is off for now (the command and its help line; Queries is off the app's drawer too).
  `--save` still keeps a snapshot, reachable by the link it prints. The agent skill no longer tells agents to save snapshots.
- 2026-10-27: a live table straight from events is one step: `contract-dev table create "<name>" --from events --group <g>
  --event <E> [--field "<name>=<expr>[ on <Event>]"]… [--pair "<Event> on <field>"]… [--keep <param>…] [--days <n>]` with the
  query's flags. The events are kept as rows underneath (off the Metrics page, named after the table, deleted with it) and the
  question is asked of them. `data define` then `table create --from "<data>"` is no longer needed for a table; `data define`
  stays for rows several tables share.
- 2026-10-27: `table show` on a live table says its window (`last 30 days`) and when its rows are still filling, and prints the
  question's own columns first (the dollar column a `--where` is on, not the ninth column); `table list` labels the item tables'
  counts under the live tables; a question over data still reading its history prints "No rows yet" instead of "0 rows matched".
  The help's integrators example now carries every DZap swap and bridge event and prices the native coin's placeholder.

### Added
- `contract-dev metric pin <name>` / `metric unpin <name>`: the metric in the overview's header, after Contracts and
  Activity, with its figure and the day's shape (hourly bars for a sum or count, a spark for a level). Five at most,
  in the order pinned; a tracked value by id or label, or an event, table or group metric by name. `metrics` marks
  the pinned ones.
- `metric define|update|table|group --description "<sentence>"`: one sentence saying what the metric measures, shown
  at the top of its page.
- `metric define|update --line "<an index>"`: what one line of the split is, as the person would say it, shown at
  the top of the metric's page as "Each line  An index". Required with `--split <name>`; the field's name would say
  nothing to a reader.
- `metric define|update --field "<name>=<expr> on <Event>"`: a field for one of the counted events alone, the same
  name given once per event when the events name a thing differently (`--field "amt=amount on BridgeStarted"
  --field "amt=amountIn on CctpBridgeTransferStarted"`), in place of `if(amount == null, amountIn, amount)`.

- `query … --by <column> --breakdown <column>`: each group split again, its parts listed under it, largest first,
  with a column counting them. `query metric "Swap volume" --by wallet --sum "{Value}" --breakdown chain` is
  each wallet's total and how many chains, then its total on each; live tables open each row onto its parts, and
  `queries csv` writes one line per part. Metric records gain a Chain column.

- `query … --by <column> --measure <name>="<fn>(<expr>) [where <rule>]"` (repeatable): several named values per group, each
  a column (count, sum, avg, min, max, distinct, first, last), each counting or adding only the rows its `where` keeps: an
  integrator table with swaps, bridges and volume side by side from one dataset. `--distinct`, `--first`, `--last` as single
  measures; `--having "<rule>"` keeps groups by their values; `--sort` with `--by` ranks the groups by any measure.
- `contract-dev data list|define|query`: the rows the workspace keeps, by name. `data define` keeps event data (each event a row
  with its fields, no number in mind; its own figure is a count); `query data "<name>"` asks any event data (a metric's records
  included) or table a question. Table rows gain a Chain column.

### Fixed
- `query` and `queries show` print dollar columns as dollars (`$436.8K`), their totals too, as the app does.
- `query metric help` (and `query <dataset> --help`) prints the help instead of looking for a metric called "help".
- `monitor add help` (and `-h`, `--help`) prints the help instead of trying to add a monitor.
- `find` lists event, table and group metrics beside the tracked values, each with the group or contract it covers.

## 3.0.0 — 2026-10-23

### Removed — the stagenet commands
- `stagenets`, `stagenet use|create|reset|delete`, `push-contracts` (and its old `import-contracts` spelling),
  `generate-wallet`, `balance`, `erc20-balance`, `state`, `impersonate`, `follow`, `unfollow` and
  `function-override` are gone with the stagenet product, as are the `--stagenet` and `--rpc-url` flags and the
  `CONTRACT_DEV_STAGENET` / `CONTRACT_DEV_RPC_URL` variables. `--workspace` works as before, and so does
  `track <address> erc20-balance`.
- `status` no longer prints a Stagenets line or returns `stagenets` in its `--json`.

### Removed — TVL and holdings
- `contract-dev tvl` (and its `value` spelling) is gone with the platform's TVL and holdings, as are
  `who --holdings` (now refused with the way to read one balance: `read <token> balanceOf <address>`), the
  `tvl` kind of `track`, and the `tvlUsd` report row.
- `status`, `describe`, `find` and `contracts show` no longer print a TVL or a value held, and `contracts list` and
  `wallets list` print chain, address and name. `status --json` no longer returns `tvlUsd`.
- `holders <contract>` stays, as its own command (`holders help`).

## 2.0.0 — 2026-10-19

### Added — `query`, one command over every dataset
- `contract-dev query contracts|table|metric|monitors|alerts|reports|transactions|transfers|wallets` asks one dataset
  a question in the table language: `--where`, `--show <name>="<expr>"`, `--sort`, `--by` with `--sum`, `--avg`,
  `--min`, `--max` or `--count`, `--total`, `--limit`. `query contracts --read cov="coverageLiquidity() in asset()"`
  reads a figure on every contract now. `transactions`, `transfers` and `wallets` take `--group` or `--contract`,
  `--days`, `--signer`, and fold a `--by` over a stored column in the database, exact over the whole window.

### Added — watched wallets
- `contract-dev watch wallet <address> [--chain <id>] [--name <label>] [--group <name>]` watches an address with no
  code beside your contracts; `wallets list|add|rename|remove` manages them. A wallet's activity answers to
  `query transactions|transfers|wallets --contract <name>` like a contract's. A group holds contracts or wallets,
  never both; `watch` refuses a wallet and `watch wallet` a contract, naming the other.

### Added
- `table delete <table>`: the table, its rows, their tracked values and its monitors.
- `group monitor delete <group> <id|name>…`: a group monitor and the monitor it put on every member.
- `unwatch` takes several contracts at once, by name or address.

### Renamed
- `incidents` is `alerts` (`alerts show|ack|unack`); `incidents` still works.
- `metric item` is `metric table`; `metric item` still works.
- `table show --item <id>` is `table show --row <id>`. `--item` is refused.

### Removed — the dashboard commands, for `query`
- `activity`, `activity query`: `contract-dev query transactions [--group <g> | --contract <c>] --by day --count`;
  `query wallets` for wallets.
- `methods`: `contract-dev query transactions --contract <c> --by method --count` (`--failed` for reverts).
- `flows`, `counterparty`: `contract-dev query transfers --contract <c> [--in | --out] --by counterparty --sum
  "{USD}"`, `--counterparty <0x>` for one counterparty, `--by token` for tokens.
- `users`: `contract-dev query wallets --contract <c> --days 7` (new or returning, first and last seen, dollars in
  and out).
- `compare`: `contract-dev query transactions|transfers|wallets --group <g> --by contract` with `--count` or `--sum`.
- `contracts stats`: `contract-dev query contracts`.
- `dependencies`, with no replacement command; `contract-dev source <contract>` has the code it calls out from.
- `who --activity`: `contract-dev query transactions --signer <address>`. `who --holdings` stays.
- `tx --trace`, `tx --state`. `tx <hash>` keeps the outcome, decoded call, fees, transfers and logs.

### Removed — previews
- `monitor compile`: `monitor add --on <contract> --event <Name>` builds and saves the monitor in one step;
  `--silence` stays.
- `report preview` (and `report preview --each`): create the report and `report run` it.
- `--preview` on `group rule add`, `group name-pattern`, `group column add`, `group monitor add`, `table create`,
  `table update`, `metric define`, `metric table`, `metric group`, `metric monitor` and `track formula`.

### Changed — group columns are snapshots, like a table's
- A group column is a reading on each member, refreshed every minute, and becomes a tracked value (every block,
  with history) only while a group monitor reads it; the plan's row cap on item tables now bounds only the rows a row
  monitor tracks, so a snapshot column covers every open row. `table delete <table>` removes a table.

### Changed — a table formula's calls in its token
- A `--formula` that states `token <t>` scales its own calls by that token's decimals (a `balanceOf` in the market's
  asset) unless a call states `decimals <n>`, and its column totals and dollars add up like a read's. `table update
  --formula` takes calls the way `table create` does (a changed call is read again; one dropped goes).

## 1.9.0 — 2026-10-17

### Removed — built-ins
- `history --token "<field>=<token>"`: `--value "<formula>"` with `--read "<name>=<call>"` (read once per
  contract) sizes each firing in the language of `events`, `usd(normalizedAmount, a)` with `--read "a=asset()"`, each
  firing at its own day's price.
- `largest`: `contract-dev events <contract> --event <Name> --sort "<formula>"` ranks events by any formula
  (`max(usd(abs(amount0), t0), usd(abs(amount1), t1))` for a swap's bigger side), the tokens named in it.
- `market`: a lending market's or vault's rates, utilisation, supplied and borrowed come from its own functions,
  `contract-dev source <contract>` to see how it computes them, then `contract-dev read`.
- `positions`: a contract's positions in lending markets and vaults are read from those protocols' own functions
  with `contract-dev read`; `who --holdings` lists token holdings only.
- `compare --by swaps|swapVolumeUsd|feesUsd|events`: event figures per contract are `contract-dev events --group <g>
  --event <Name> --by contract` with `--sum "<formula>"` or `--count`. `compare` keeps transactions, activeWallets,
  volumeInUsd, volumeOutUsd, tvlUsd and revertedShare.
- `activity query --measure events` (and its `--event`, `--by event`): `contract-dev events --event <Name> --by
  contract --by day --count`. `activity query` keeps transactions and wallets.
- Each event `events` lists now says who made it: the wallet (the smart account when the transaction carried one),
  the signer it came via when that differs, their names, and a searcher bot (Ethereum). A group by `sender` (or by a
  parameter holding an address) carries the name.
- `describe` shows each event field's token as checked against the contract's own transactions (`amount0 in USDC
  (token0(), checked on 8 of 8 transactions)`), for the token to name in a formula or `--token`. Nothing is filled in
  from it.
- The alert flags: every alert is one `--when` formula, `--warn` its warning tier.
  `monitor add <value>`: `--below <n>` is `--when "value < <n>"`, `--above <n>` is `--when "value > <n>"`,
  `--below-metric <m>` is `--when "value < {<m>}"`, `--above-metric <m>` is `--when "value > {<m>}"`, `--warn <n>` is
  `--warn "value < <n>"`, `--warn-pct 5` is `--warn "value < {<m>} * 1.05"`; `monitor set <id> --below <n>` is
  `monitor set <id> --when "value < <n>"`.
  `monitor add --on … --event …`: `--where "<field> at least <n>"` is `--when "<field> >= <n>"`, `--token
  "<field>=<token>"` with it is `--when "amount(<field>, <token>) >= <n>"`, `--usd-above <n>` is `--when
  "usd(abs(<field>), <token>) > <n>"`.
  `group monitor add`: `--below <n>` is `--when "value < <n>"`, `--above-column <c>` is `--when "value > {<Column>}"`,
  `--warn-pct 10` beside `--below 1000000` is `--warn "value < 1100000"`.
  `metric monitor`: `--window 1h --above <n>` is `--when "total(1h) > <n>"`, `--rises 10` is `--when "total(1h) >
  before(1h) * 1.1"`, `--falls 50` is `--when "total(1h) < before(1h) * 0.5"`, `--usual 3 --baseline-days 7` is
  `--when "total(1h) > 3 * usual(1h, 7d)"`, `--above <n>` on an item or group metric is `--when "value > <n>"`.

### Added — history in alert formulas
- `ago(<duration>)` on a tracked value: `monitor add <value> --when "value < ago(24h) * 0.8"` (down more than 20% on a
  day ago), a minute to 90 days back; no verdict until the value has been tracked that long. `previous`, its reading
  before, stays.
- `total(<window>)`, `before(<window>)` and `usual(<window>, <days>d)` on an event metric: `metric monitor <metric>
  --when "total(1h) > before(1h) * 1.1"` (up more than 10% on the hour before), `--when "total(1h) > 3 * usual(1h,
  7d)"` (over three times its usual hour across a week); a window is 5 minutes to 7 days.
- `monitor set <id|name> --when "<formula>"` changes a tracked value's rule in the same formulas, keeping its value,
  destinations and history; `--warn "<formula>"` sets its warning tier, `--no-warn` drops it.
- An alert command refuses a flag it does not take, naming the ones it does.

### Added — reports on their own terms
- `report create --every 10m|1h|6h …`: a table every N minutes on the UTC clock, with `--window 24h|7d|30d|90d`,
  `--snapshot` (the figures alone, no change column) and `--only-when "<expr>"` (sent only when a condition over
  the rows by label holds: `{Breached markets} > 0`; a run it fails is kept as skipped). A row may read its own
  window: `--row "transactions | 7d nocompare"`.
- `report update <id|name> …`: the parts that change (`--name`, `--row`/`--add-row`/`--remove-row`, `--every`,
  `--window`, `--snapshot | --compare`, `--only-when | --always`, `--at`, `--on`, `--tz`, `--scope`, `--to`); on an
  each-time report `--when`, `--message`, `--digest | --no-digest`, `--on`.
- Each-time reports listen for more than an event metric's records: `--on-event "Swap"` (an event on the scope's
  contracts; the report keeps an event metric of its own for it, off the lists, deleted with it; `--value` says
  what a record is worth), `--on-call "transfer(address,uint256)"` (a method called, with `--scope`), `--on-value
  "<tracked value>"` (a reading, with `{prev}`), `--on-row "<table>[:opened|finished|both]"`, `--on-member
  "<group>[:joined|left|both]"`, `--on-monitor "any|<monitor>[:fired|recovered|both]"` (information about
  monitoring; never a monitor made for the report). `--when` is a condition over what happened, `--message` a
  template over it (`{name(contract)} {what} {group}`), `--digest 30m|1h|1d` bundles the matches into one message.
- A webhook destination gets every run as JSON (`report.table`, `report.message`), signed like an alert.
- A `formula` row: the read grammar inside a report. `--row "formula:<Label>=<expr>; call <name>=<call>…; token <t>;
  show usd"` resolves the calls on every contract in the scope (a view, `balance(self)`, `slot(self, <key>)`), works
  out the expression, reads it at the end of the window and at its start for the change, and sums across the scope;
  dollars through a stated token. Nothing has to be tracked first.

## 1.8.0 — 2026-10-16

### Added — one read grammar
- Every computed value, wherever it lives, is now CALLS plus an EXPRESSION: `track formula`, a group's formula
  column, a table's formula with its own calls, an event metric's reads. A call is a view (`totalAssets()`,
  `getFee(address) with 0x…`), a coin balance (`balance(self)`, `balance(0x…)`), or one storage word
  (`slot(self, 7)`; `slot(self, keccak(<key>, 3))` for a mapping entry). A view that returns an array answers a
  list: `owners[1]`, `owners[indexOf(owners, x)]`, `len()`, `sum()`, `contains()`, at most 256 elements.
- `group column add <group> --label … --call "<name>=<call>"… --formula "<expr>" [--type bool]`: a formula column,
  the calls resolved on every member and the expression over them and the group's other columns (`{Held} -
  {Required}`), one calculated value per member, so roll-ups (`metric group`) and per-member monitors work on it;
  a yes/no column (`--formula "{Held} < {Required}"`) is counted by a count roll-up.
- `table create|update … --formula "<Label>=<expr>; call <name>=<call>; …"`: a table formula with reads of its own
  on each row (`id()` is the row's id), kept as hidden columns.
- `track formula … --call "eth=balance(self)" --call "cap=slot(self, 7)"`, and dollars through a stated token:
  `--value "usd(held, 0xa0b8…) - usd(debt, 0xa0b8…)"` (sampled every block, priced at the current price).
- `metric define … --read "eth=balance(emitter())" --read "owed=slot(emitter(), keccak(sender(), 3))"`: coin
  balances and storage words read exactly as of the event's transaction, like any read.

## 1.7.0 — 2026-10-13

### Added — event metrics
- `metric define "<name>" --event <Event> [--read …] [--field …] [--value …]`: a number added up from events,
  each event a record with the views it needs read as of its own transaction (exactly: the block's earlier
  writes are laid over the previous block). Tried on the newest 24 hours of events first; `--preview` stops
  there. Ethereum, Avalanche and Sepolia, up to 89 days of history.
- `metric show <name>` reads one (its total, the largest contracts, a series, the records behind it),
  `metric events` lists them, `metric update` replaces parts of a definition, `metric delete` removes one.
- `metric monitor <metric>`: an alert on an event metric, a condition on each new record or a window rule
  (above, below, rises, falls, or a multiple of its usual window), in total or per contract.
- `track formula <contract>`: a calculated value, several views at one block and an expression over them.
- `metric item "<name>" --table …`: a number over an item table's rows, recorded each minute from now.

### Added — one guide for every agent
- The skill now carries the platform's guide (which command answers which question, how to answer, the
  starter pack), the same one the Slack and Telegram assistant reads. `skills install` writes the server's
  current copy into the skill (between `contract-dev:guide` markers), and the CLI checks for a newer one once
  a day, so a tool the platform adds reaches a coding agent without a new CLI. The packaged copy is the
  fallback offline or on an older server.
- `largest <Event>` (the biggest events and who made them), `who <address|ENS|name>` (with `--activity`,
  `--holdings`), `market` (lending markets and vaults: rates, utilisation, supplied, borrowed) and
  `read <contract> <function>` (any view call, now or `--at` a past time).
- `compare --by swaps|swapVolumeUsd|feesUsd` for pools, and `--window 1h` on compare and activity query.

### Added — the agent skill, installed by the CLI
- `skills install [--project] [--force]` copies the skill that ships in the package to
  `~/.claude/skills/contract-dev` (Claude Code; Cursor and GitHub Copilot read it too) and
  `~/.agents/skills/contract-dev` (Codex, Cursor, Gemini CLI, GitHub Copilot); `--project` writes
  both at the repository root instead, to be committed. Each copy carries a marker with the CLI
  version that wrote it; a folder without one (a copy or link made by hand) is never overwritten
  without `--force`, and a link to the package's own skill is left in place.
- `skills status` and `skills uninstall` (npm runs no script on uninstall, so this is the clean-up).
- `login` ends by offering the skill once (`--skill` installs without asking, `--no-skill` skips;
  a "no" is remembered in `~/.contract.dev/preferences.json`). With no terminal it prints the
  command instead.
- After an upgrade, the next command refreshes every copy it installed to the new version, with a
  line on stderr (stdout and `--json` are untouched).
- The skill's header is now valid YAML (its description held an unquoted colon) and says when to use
  it: setting up a protocol, groups, factories, tables, metrics, alerts and reports, and questions
  about activity on watched contracts.

### Added — item tables and full history
- Nothing is assumed to be a token amount any more. A table column, a group column or a roll-up is in a token only when it states one: `token <token>` (its 0x address, `self`, or a view each contract answers with it, like `asset()`); its decimals then scale it, and `show usd` puts it in dollars at the current price. `--sum "WithdrawalQueued.normalizedAmount:Requested token asset()"`, `--formula "Outstanding={Requested} - {Paid}; token asset(); show usd"`, `table update <table> --token "Requested=asset() show usd"` (empty after `=` clears it), `group column add … --token "asset()" --show usd`, `metric group … --token …`. Without a token a number is shown as the chain holds it; `decimals <n>` still scales a plain number. Formulas and rules can also price a token themselves: `price()`, `usd()`, `amount()`.
- Monitors and tracked values too: a monitor's `--where` value or `--usd-above` line is in a token only through `--token "<field>=<token>"` (the token's 0x address, `self`, or a view like `token0()`), never through a field's name, and stablecoins are no longer counted as exactly a dollar. A tracked function call is never assumed to be a token amount, `balanceOf` included: `--decimals`, or `erc20-balance`.
- `largest` and `history` too: `--token "<field>=<token>"` (repeat it; `<Event>.<field>=<token>` keeps one to an event) says what sizes each event, in place of `--field` and the old rules that sized a swap on its stablecoin side or an amount by its field's name. An event ranks on its largest stated field in USD, so a swap states both sides. `history` counts by the transaction's signer unless `--who` names an address field.
- `factory` and `group rule add --factory` need `--event <Name> --field <arg>`: the event that announces a new contract and its address argument that is the new contract. They no longer pick one from the ABI's names, and `factory` no longer names the contracts it lists (`--watch` leaves naming to the group's `name-pattern`).
- `table list | show <table> | create "<name>" | update <table>`: the things inside contracts (withdrawal rounds,
  loans, requests), one row per id over their whole life. `show` gives openings and closings per period, how long
  rows stay open, column totals and the biggest rows; `--item <id>` one row with its own events. `create` builds a
  table from event names in the contracts' ABIs (`--opens`, `--closes`, `--count Event`, `--sum Event.field`);
  `--hidden` keeps it off the Tables page (removed 7 days after it was last read). `update --show | --hide | --name`.
- `history [<contract>] --event <Name>…`: every firing since launch (or `--since`, `--window`): counts by event and
  contract, a timeline by day, week or month (`--tz`), sizes per token with quartiles and USD buckets, top and
  repeat wallets, the weekday and hour shape, the newest and largest firings. A read too long for one answer is
  continued automatically (up to three calls; `--once` stops after one).

Needs the app deploy that adds the group tools (`describe_group`, `create_watch_rule`, `set_name_pattern`,
`add_table_column`, `add_group_monitor`), `factory_contracts` and `watch_contracts` to `/api/mainnet/tools`;
`table` and `history` need the one that adds `list_tables`, `describe_table`, `create_table`, `update_table` and
`event_history`.

### Removed
- `track <address> gas-p95`: the kind is no longer offered (the app's picker dropped it the same
  day, and the API refuses new rows of it). Metrics of that kind that already exist keep sampling
  and still show and rename as before.
- `track <token> total-supply` and `track <token> balance-of --holder`: both are a function call on
  the token, so they are `track <token> function --function "totalSupply() returns (uint256)"` and
  `… --function "balanceOf(address) returns (uint256)" --args <holder>`. The app's picker dropped
  them the same day. Existing metrics of either shape keep sampling.

### Changed
- The method kinds (`calls`, `reverts`, `revert-rate`, `callers`) are monitor inputs, not metrics:
  `metrics` no longer lists them (nor does the app's Metrics page), while `monitor add`, `metrics
  show` and `metrics rename` still find them by label or id. Needs the app deploy of the same day.

### Added
- Groups, through those tools:
  - `group show <group>` — the group at a glance: its rules and when each last synced, the columns of its table
    (key, read, unit, decimals), its monitors with their line and states, and its members with every column's
    value in the column's unit.
  - `group rule add <group> --factory <address> [--event <Name>] [--field <arg>] | --registry <address>
    --function "getAllMarkets()" [--chain] [--name-pattern "…"] [--preview]` — a rule that keeps the group filled:
    every contract the factory deploys or the registry lists is watched and tagged, now and later. Prints what
    it reads, the contracts it found, and the sync's tally; `--preview` shows the same and saves nothing.
  - `group name-pattern <group> "<pattern>" [--preview]` · `--clear` — name every member from its own reads
    (`"{token0().symbol()} pool"`); prints how many were named and a sample.
  - `group column add <group> --label "…" --read "totalAssets()" [--args a,b] [--word] [--decimals] [--decimals-from]
    [--unit usd|int|pct|duration|rate|raw] [--attribute] [--type] [--key] [--preview]` — a column on the group's table,
    one read on every member, tracked; prints the first readings so a wrong read shows before it is saved.
  - `group monitor add <group> --name "…" --column <key|label> (--above <n> | --below <n> | --above-column <key> |
    --below-column <key>) [--warn-pct <n>] [--preview]` — one monitor on every member, judged on a column; prints
    its sentence and how many contracts it covers.
- `factory <address> [--chain] [--event <Name>] [--field <arg>] [--limit]` — the contracts a factory deployed: what
  was read and whether it was a guess (the other events with an address argument are listed, so `--event --field`
  can correct it), how many, how many are watched, how far the history was read, the newest with their names and
  dates. `--watch --group <name>` then watches the ones not yet watched, tagged into the group, with the names the
  answer already knows; more than 25 needs `--yes`.
- `watch <address> <address>… [--group <name>] [--yes]` — several at once, or one straight into a group, through the
  `watch_contracts` tool: prints watched, already watched, skipped (wallets) and failed, each skipped or failed
  address on its own line. More than 25 needs `--yes`. One address without `--group` is as it was.

### Changed
- `report create` no longer needs `--to`: without a destination the report is created with none, runs on schedule,
  and its table shows on the report's page in the app until one is linked there. The command says so.

## 1.6.0 — 2026-10-13

Needs the app deploy that adds `/api/mainnet/tools` (the catalogue) and `/api/mainnet/tools/<name>` (run one):
the platform's tools, the same functions a chat agent calls, behind the API key like everything else.

### Added
- Questions, answered through those tools, so a person at the terminal and an agent read the same figures:
  - `find <query>` — what a name points at: watched contracts (by name, address or a kind word: pools, vaults,
    tokens), groups, tracked metrics, monitors, reports and destinations, one table per section.
  - `describe <contract> [--chain]` — what a contract is: kinds, standards, groups, TVL, owner, implementation,
    token; its events with their fields; its write functions (the first 20); what it calls over 7 days and the
    price feeds it reads.
  - `compare [--group <name> | --contract <ref> | --chain <id>] [--by <measure>] [--event <Name>] [--window] [--limit]`
    — the contracts in a scope ranked by transactions, activeWallets, volumeInUsd, volumeOutUsd, tvlUsd,
    revertedShare or an event's count, each against the window before; dollars, shares and counts print in
    their own unit, and a window the plan clamped says so.
  - `activity query --measure events|transactions|wallets [--event <Name>]… [scope] [--by contract,day,event]
    [--window] [--tz <zone>]` — grouped counts; by contract and day they print as a pivot (a column per day, a
    total), otherwise as a plain table. The rest of `activity` is unchanged.
- Monitors from a sentence. `monitor compile --on <contract> --event <Name> [--where "<field> <op> <value>"]…
  [--to <dest>]… [--name "…"]` prints the sentence the monitor will use, the conditions as the server read them,
  a 7-day backtest (how often it would have fired, the newest firings with sender and arguments), the notes, and
  the `monitor add` line that saves it. `--silence [--method <name> | --event <Name>] [--for 90m|24h|3d]`
  compiles a silence monitor (seen N times in 7 days, last when). `monitor add` with the same flags creates it;
  the threshold form (`monitor add <metric> --below …`) is as it was. `--to` is optional here: without one the
  monitor records alerts on its page and pages nobody.
- `tool list` · `tool show <name>` · `tool run <name> [--input '<json>' | --input @file.json]` — the tools by name,
  for scripts and agents: `run` always prints the result as JSON and a refusal exits 1 with the server's sentence
  (`--json` wraps it as `{"error", "code"}`).
- `skills/contract-dev/SKILL.md`, shipped in the package: a skill file for Claude Code, Cursor and similar agents —
  how to check the login, the find → read → act pattern, a command index by question, the vocabularies, the limits.

## 1.5.0 — 2026-10-13

Needs the app deploy that adds `/api/mainnet/reports` (list, create, show, edit, delete, run, runs, preview).

### Added
- `report` — a table of your metrics, sent on a schedule to the workspace's destinations:
  - `report list` (also `reports`) — every report: scope, cadence and time, destinations, next send on this
    machine's clock, last run.
  - `report create [--template daily|weekly] [--name "…"] [--scope workspace|tag:<group>|<contract>] [--row <kind>[:<param>]]…
    --to <dest>… [--at <hour>] [--on <weekday>] [--tz <zone>]` — from the app's template or row by row
    (`eventCount:Swap`, `trackedMetric:<id or label>`); `--to` resolves as `monitor add --to` does; `--on` makes
    a report weekly; the zone defaults to this machine's.
  - `report preview` — the same flags; prints the table a draft would send, computed now and saved nowhere.
  - `report show <id|name>` — settings, the latest table as sent, the run history with each delivery and its error.
  - `report run <id|name>` — Send now. `report pause` / `resume` / `delete <id|name>`.
- A flag given twice keeps every value (`--row a --row b`); elsewhere a repeated flag still takes the last.

## 1.4.0 — 2026-10-05

Needs the app as deployed on 2026-10-05: an API key on `/api/mainnet/contract/transfer-volume`,
`contract/token-parties`, `console/positions/detail`, `oracles/feed` and `invariants/<id>/sightings`.

### Added
- `events [<contract>]` — the Events tab: every event fired in the window, how often and in how many transactions,
  against the previous window, and the events a contract's ABI declares that never fired.
- `contracts show` covers the whole Overview tab: value held and its 24h change, the activity sparkline, a token's
  own transfer volume, where the ABI comes from, the contract's monitors and their states, its tracked metrics.
- `dependencies` opens with the price feeds the contract reads, as the Dependencies tab does: each Chainlink
  feed's value, how long since it updated against the heartbeat it promises, Fresh / Late / Not assessed, the
  stalest price any read in the window saw, and the reads. `address` on a feed's proxy, SVR proxy or aggregator
  prints the address page's panel: the reading, its age, the verdict, the published terms, the feed's addresses.
- `flows <token>` adds the token's own movements, holder to holder, as the home map shows them for a token: its
  top senders and receivers over the last 24h, with mints, burns and self-transfers left out.
- `positions <contract> <vault|market> [--range]` opens one position in full, the Positions tab's drill-down: a
  vault holding's value, shares, share price, withdrawable amount and vault size, or a lending account's health,
  collateral and debt; the series behind them as lines; the timeline of deposits, withdrawals, supplies, borrows,
  repays and liquidations with their transactions; where the history begins.
- `monitor show` on a silence monitor reads its sightings — the calls or emissions it counts — and says how
  many, how long it has been quiet, the longest gap, and every quiet stretch longer than its window with the
  sightings on either side. `monitor sightings <id|name> [--range 24h|7d|30d] [--limit]` lists them.

### Changed
- The package is `@contract-dev/cli` and the command is `contract-dev` (were both `contract.dev`). The dotted
  command never ran on Windows: PowerShell and cmd treat `.dev` as a file extension, find the POSIX shim npm
  writes next to the `.cmd` wrapper, and open it as a document. Install with `npm install -g @contract-dev/cli`
  or run `npx @contract-dev/cli <command>`. The `contract.dev` package is deprecated and gets no further releases.

- `metrics show` and `metrics export` say which window the server served when the plan narrowed it
  (Free reaches 90 days at a point a day since the 2026-10-06 app deploy; `all` stays paid).

### Fixed
- `status` and `monitors` read monitor states the way the app does. The server says `ok` / `breached` / `warming`;
  1.2.0 and 1.3.0 counted those as nothing, so a workspace with an open alert showed 0 healthy · 0 alerting.

## 1.3.0 — 2026-10-01

Needs the app deploy that lets a staff key name a workspace (`lib/apiAuth`, `lib/workspaceOverride`)
and lets an API key read the dashboard's data routes (every `/api/mainnet/*` route answers a key, with a
per-key limit of 120 requests a minute).

### Added
- Everything the dashboard shows, from the terminal. `<contract>` is an address or a watched contract's name:
  - `activity [<contract>] [--calls|--events|--transfers] [--failed] [--reads|--all] [--direct|--routed]` — the Activity tab.
  - `methods [<contract>]`, `methods <contract> <method> [--paths]` — calls per method; one method in full; the paths into it.
  - `flows [<contract>] [--in|--out] [--token]`, `counterparty <address>` — value in and out, by token and counterparty.
  - `users [<contract>] [--routes|--wallets]` — active wallets, how they arrive, the busiest.
  - `tvl [<contract>]`, `positions <contract>`, `holders <contract>` — value held and what it is made of.
  - `contracts show <contract>`, `contracts stats`, `dependencies <contract>`.
  - `tx <hash> [--trace] [--state]`, `address <0x…>`, `block <n>`, `wallet <0x…> [--approvals|--txs]`, `source <contract> [--out]`.
  - `--range 24h|7d|30d|90d` and `--chain` throughout; `--json` gives the full payload the dashboard renders.
- `--workspace <id|slug>` on any command, and `CONTRACT_DEV_WORKSPACE`: act on a named workspace instead of
  the one the credentials are bound to. The server honours it for contract.dev staff (a root admin on any
  workspace, hand-over staff on a workspace they belong to) and refuses any other key, so nothing changes for
  everyone else: the key still decides the workspace, and `workspace use` still logs in again.

## 1.2.0 — 2026-09-29

Needs the app deploy that adds `/api/cli/alert-channels/*`, `/api/cli/logout`, bearer auth on
`/api/stagenets` and `/api/mainnet/vitals`, and the `apiKeyId` in `/api/cli/whoami`.

### Added
- `status` — the workspace at a glance: contracts, TVL, 24h transactions, metrics, monitors, open alerts, stagenets.
- `--json` on every command, `--version`.
- `metrics export <id|label> [--range] [--format csv|json]` — a metric's history.
- `monitor exclude|include <default> <address> [--chain]` — leave a contract out of a default monitor.
- `channels test|enable|disable|remove <id|label>`.
- `stagenet create <name> --chain <id|name>`, `stagenet delete <ref> --yes`, `stagenet reset [--every 6h|12h|1d|off] [--show]`.
- `state resync <address>` — drop every local override on a mainnet contract.
- `watch --abi <file>` — an ABI for a contract without verified source.
- `--chain` accepts names (ethereum, arbitrum, avalanche, sepolia, …); `watch list` shows TVL.
- Noun aliases: `contracts list|add|rename|remove`, `metrics track|untrack`, `incident`, `channel`.
- Every command answers `help`.

### Changed
- Credentials are bound to one workspace; `workspace use` runs the login again for another one.
  The workspace header and `CONTRACT_DEV_WORKSPACE` are gone.
- `logout` revokes the key on the server before deleting the local file.
- `incidents` and `incidents show` print a default monitor's reading (sentence, numbers, transactions).
- `monitor show` on a default monitor lists the contracts it covers and their state.
- Requests time out after 30 s (stagenet RPC: 120 s); reads retry once.
- `watch` prefers the app's own name for an address; `--name` still wins.
- Default monitors resolve by slug (`revert-spike`) as well as by name.
- Help text and README point at the current docs and the Monitoring → Destinations location.

## 1.1.0 — 2026-09-18
- Metrics, monitors, incidents, channels and rename commands.
