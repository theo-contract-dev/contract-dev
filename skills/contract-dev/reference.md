# contract.dev from the CLI: the reference

Every command's syntax, flags and examples (the first half), then the guide's worked examples, the rules for
making alerts, metrics, reports and tables, and the packs by kind (the second half, written by `contract-dev
skills install` from the server: the same guide the Slack and Telegram assistant reads). `SKILL.md` beside this
file is what every agent reads first; this is what it opens when it needs a command or a definition.

## Commands by question

**What is in this workspace?**
- `contract-dev workspace` — the workspace, its plan, its brief on the protocol and what it holds (first, every session);
  `contract-dev workspace brief "<text>" | --file <path> [--append]` writes the brief
- `contract-dev status` — contracts, transactions, alerts at a glance
- `contract-dev find <query>` — contracts, groups, metrics, alerts, reports, destinations by name
- `contract-dev contract list [--chain <id>]` — the watched contracts
- `contract-dev describe <contract>` — kinds, standards, groups, owner, implementation, token;
  its events with their fields and types, its write functions. Fast: it reads the ABI, not activity.
- `contract-dev query events --on <contract>` — the events that have fired, event by event, with the declared-but-silent
  ones apart; `contract-dev source <contract>` — the verified source (where an event is emitted, which token a
  field counts in)

**What is on the overview?** (the app's first page: a board of pins; 6 figures, 6 graphs, 4 tables)
- `contract-dev overview` — every pin, by kind, in the order it is drawn, with how many more each kind holds
- `contract-dev metric pin "<metric>" [--graph]` — a metric as a figure (its value, its day's change, a small trend), or
  with `--graph` as a graph over the day; one metric may be both, a command each
- `contract-dev table pin "<table>" [--rows <1-10>] [--sort "<column>"] [--asc] [--columns "<A>, <B>…"]` — a table's top
  rows (5 unless said), ranked by `--sort`, largest first (without it, the table's own order), showing the columns named
  (without them, its first few). `table pin "Pools" --sort "Volume 7d" --columns "Name, Volume 7d, Fees 7d, Liquidity"`
- `contract-dev user pin ["<group>"]` — the users' top rows, one group or all of them, with the same flags
- `--half` on `metric pin --graph`, `table pin` or `user pin` — a graph or table takes the board's whole width; two half
  ones next to each other (graphs come before tables) share a row, and a half one with no half neighbour still takes the
  row. `--full` puts it back. Figures take no width
- `--first`, or `--after "<name of a pin of the same kind>"`, on any pin places it; a pin otherwise joins the end.
  Pinning something already pinned changes that pin
- `contract-dev metric unpin "<metric>" [--graph|--figure]` · `contract-dev table unpin "<table>"` ·
  `contract-dev user unpin ["<group>"]` — off the board; the metric, the table and the users stay as they are
- `--pin` on `contract-dev metric create` (`--pin graph`, `--pin both`) and on `contract-dev table create` pins what
  the command makes

**Who uses the protocol?** (the Users page; one definition per workspace)
- `contract-dev user show` — everything made: who counts as a user (the `--who` lines; a workspace has none until a group
  is made), the numbers, the groups with their counts, when the rows were last worked out. Each line is
  printed as the flag that makes it, so it can be pasted back
- `contract-dev user [list] [<Group>] [--activity <state>] [--kind wallet|contract|exchange] [--where …] [--sort …] [--by … --measure …] [--total "{Column}"] [--limit <n>]` —
  the users, one row each: a group that ranks its users lists them largest first by its own number, else most recently
  seen. User, Kind, First activity, Last activity, Transactions, Failed, In, Out, Contracts, the group's numbers.
  `--activity` narrows a group to its users in one state (`user list LPs --activity Left`). The first line says how many
  users the group holds and how many a `--where` kept; `--where`, `--sort`, `--by` and `--total` work over every user of
  the group, not the rows printed.
  `user list Whales --sort "{Supplied}" --limit 20` · `user --by Stage --measure "users=count" --measure "held=sum({Supplied})"` ·
  `user list Traders --total "{Volume}"` · `user list Traders --where '{First activity} >= date("2026-11-17")'`
- `contract-dev user summary ["<group>"]` — every group at once (or the one named, with ten of each): its users, its new ones
  in the last 24 hours, the number it ranks by added up across the group, the share of it its ten largest hold, its largest
  users, and its biggest single actions of the last 7 days sized by the same number, each as it was when it happened; the
  `Same transaction` column names the same user's other action in that transaction (a withdrawal with a deposit of like size
  beside it moved a position and took nothing out). Each group's figures are in its own unit (dollars are marked); they are
  not added across groups.
- `contract-dev user show <0x address> [--event <Event>] [--order recent|oldest|largest|smallest] [--page <n>]` — one user:
  every column, each by contract, how many of each action it has here, and its latest twenty-five with their amounts.
  `--event Swap` lists that event alone, fifty a page; `--order largest` (or `smallest`) ranks them by the amount each
  carried and needs `--event`: `user show 0x1234… --event Deposited --order largest`
- `contract-dev user create <Group> --type traders|holders|other …` — a group of users, whole, in one command: what kind
  of user it is of, who is in it, what is measured of them, what they are ranked by.
  `contract-dev user create Traders --type traders --who Swap.sender --on group:Pools
  --sum "Volume=abs(Swap.amount0) token 0x… show usd" --rank Volume` ·
  `contract-dev user create LPs --type holders --who Deposit.owner --who Withdraw.owner --sum "Deposited=Deposit.assets token asset() show usd"
  --column "Supplied=convertToAssets(balanceOf(user())); on group:Vaults; token asset(); show usd" --rank Supplied`.
  `--type` is required, and nothing is guessed from the group's numbers: `traders` (they do something: judged
  each against its own usual pace, Active · Slowing · Quiet · Returned), `holders` (judged on what each holds, the
  number `--rank` names, Holding · Added · Shrinking · Left), `other` (voters, claimers: judged by pace).
  `--who <Event>.<field>`: the event's address field that is the user, one line per event, read from the source (the
  account that owns the position; `<Event>.signer()` is the account that sent the transaction). The event is every
  watched contract's by that name; `--on <contract|group:<g>>` narrows the group's who lines to one contract or contract
  group, and its counts and sums with them. With no `--when`, a user is in the group once it did any of its who events:
  a count is made for each that has none (`Swaps` for `Swap`).
  `--count <Label>=<Event>` · `--sum "<Label>=<Event>.<field> [on <field>] [token <t>] [show usd] [decimals <n>]"` ·
  `--column "<Label>=<view>(<args>)[.<output>][; on <contract|group:<g>>][; token <t>][; show usd][; decimals <n>]"`
  (`user()` is the user; an argument may be another view on the same contract; `on` one named contract reads every
  user there) · `--formula "<Label>=<expr>[; show usd|pct|count]"` · `--status "<Label>: <Opt>=<rule>; <Opt>"` ·
  `--rank <Label>` (largest first by it) · `--show "<Label>, <Label>"` (what its page shows; with none, the numbers made
  with it) · `--value <Label>`.
  `--when "<rule>"` is only for a group cut from numbers that are there already:
  `contract-dev user create Whales --type holders --when "{Supplied} > 1000000" --rank Supplied`. A rule that names a number nobody made
  is refused with the ones there are.
  A `--sum` over a signed field wraps it as `abs(<Event>.<field>)` to add each event by its size (`--sum "Volume=abs(Swap.amount0) token 0x… show usd"`).
  A holding kept per thing inside a contract (a share of each price range, a balance per market or token id) is a `--column` read per thing: `--column "<Label>=each <Event>.<field>; read <name>=<call>[.output][ on <target>][ with <args>]; fixed <names>; [field <name>=<expr>;]… value <expr>[; show usd]"`, as in `--column "LP now=each Transfer.id; read bal=balanceOf(address,uint256) with user(), id(); read t=tokenOf(uint256) with id(); fixed t; value usd(bal, t)"`. The things are the values that field takes in the events that name the user (the event needs a `--who` line); each is read now on the contract that emitted it, `user()` the user and `id()` the thing, and the values are added up per user.
  A figure worked out per event is a sum over event data, in `metric create`'s words: `--sum "Volume=each Swap; read c0=poolById(bytes32).out0.key.currency0 on 0x… with id; fixed c0; value usd(abs(amount0), c0)"`, or from a table that already keeps it: `--sum "Volume=from table:Swaps; value usd"`. `field <name>=<expr>` names a step the value then uses.
- `contract-dev user update <Group> [the same flags] [--remove <Label>]…` — change one group, keep the rest of it: add a
  number (`user update Traders --sum Fees=Swap.fee`), change its rank (`--rank Fees`; `--rank none` takes it off), its
  type (`--type holders`) or its rule, take one of its numbers out. A `--who` added to a group with no rule of its own widens it to that event too
- `contract-dev user delete <name>…` — take out a group (a rule's or a list), a number by its label, or an event's
  `--who` line by the event's name. New, Active and Dormant stay
- `contract-dev user import <file|0x…>… --as <Group> [--replace]` — a group made by hand (a file in any layout, or the
  addresses themselves): each becomes a user, whether or not it has used a watched contract
- `contract-dev user refresh` — work the rows out again now.
- Nothing is read of users outside the workspace's own contracts at present, so there are no tracked users: every list
  and every alert is over a group's own users. `user track`, `user untrack`, `user list --holdings` and
  `alert create --money-moved` are refused with a line saying so.
- An alert over a group's users is an alert like any other, made with `alert create`:
  `contract-dev alert create "<name>" --on users:<Group> --when "<rule>" [--top <N>] [--again-after 7d] [--to <dest>…]`.
  The rule is judged every 10 minutes on every account of the group (`--top <N>` only its N largest, 250,000 at most;
  a group of holders by the most each held in the last 30 days), from the workspace's own record; each account alerts
  and clears on its own, and only what changes from when it is made is sent. A rule names the group's columns in
  braces (`{LP now}`), `{State}` (`Quiet`, `Left`, `Shrinking`, …) and figures over a period: `count(Swap, 7d)` ·
  `sum(Volume, 7d)` · a third word ends the period that far back (`sum(Volume, 7d, 7d)` is the week before) ·
  `usual(Swap, 7d)`, `usual(Volume, 7d)` (the account's own average per 7 days over the history kept before) ·
  `hoursSince(Swap)`, `daysSince(Swap)` (no event: its last action in the group) · `usualGap()` (hours) ·
  `ago({LP now}, 7d)` · `peak({LP now}, 30d)`. Periods are `1h` to `90d`. `--again-after 7d`: once an alert was sent
  for an account, none for it again for that long. A figure with too little history is unknown and the rule holds for no one it is unknown
  for; the command prints how many accounts could be judged. `alert`, `alert show|update|pause|resume|delete "<name>"`
  keep it. There is no ready-made alert and none is made by itself.
- A column over a period is a formula that reads a figure: `contract-dev user update Traders --formula "Volume 7d=sum(Volume, 7d)"`,
  `--formula "Swaps 7d=count(Swap, 7d)"`, `--formula "Vs 30d peak=({LP now} / peak({LP now}, 30d) - 1) * 100; show pct"`
  (the same figures an alert's rule reads). Add it to the group's page with `--show`. It is worked out when users are
  read: the group's page shows and sorts by it and an alert's rule names it (`{Volume 7d} < 1000`), but `--rank`,
  `--when`, and `user list --sort|--total` cannot use it.
- A group's week on a report: `contract-dev report create "<name>" --users <Group>… --day monday [--at 9] [--to <dest>…]`
  (each group counts among the report's 3 tables). `user alert`, `user alerts` and `user brief` are refused with
  these lines.
- Event counts and sums reach back the workspace's history; a `--column` is the chain now, read for the most recently
  seen users first.

**Anything the platform keeps, as a table** (`query` answers once; `table create` with the same words keeps it)
- `contract-dev query contracts [--on group:<g>] [--kind pool|vault|token]` — the watched contracts, with a group's own columns:
  Name, Kind, Chain (by name: `--by chain`, `--where '{Chain} == "Arbitrum"'`), Groups, and Watched for, a duration
  (`--where "{Watched for} < 1d"`: what was added today)
- `contract-dev query contracts --read cov="coverageLiquidity() in asset()" --read held="totalAssets() in asset()" --read gap="held - cov"` —
  a figure read on every contract now (priced in the stated token), or an expression over earlier reads
- `contract-dev query transactions --on group:"<g>" --last 30d --by day --count` · `query transactions --signer 0x… --last 90d` (what one address did here) · `query transfers --on Treasury --out --last 30d` (a watched wallet's outflows) ·
  `query transfers --out --by counterparty --sum "{USD}"` · `query wallets --last 7d --where '{Status} == "new"'` — the activity ledger: what the
  chain emitted about the watched contracts over the plan's window (transactions, transfers, wallets with active and new counts)
- `contract-dev query table "<name>" [--among active|done|all]` (each row's `age` is a duration: `--where "age > 7d"`) · `query metric "<name>" [--last <n>d]`
  (`query metric "Swap volume" --where "{Value} > 10000"`)
- `--since <date> [--until <date>]` on `query metric|metrics|table|transactions|transfers`, `alert fired` and `metric show`: days in the past,
  UTC, a date alone as `--until` running through that whole day (`query metric Swaps --since 2026-11-16 --until 2026-11-16 --by day --count`
  is 16 Nov; `--since 2026-10-01 --until 2026-10-15` is 1 to 15 Oct) · inside it `--where 'time() >= date("2026-11-16T12:00Z")'`
- `contract-dev table create "<name>" --on <contract|group:<group>> --each <Event> [--each …]
  [--field "<name>=<expr>[ on <Event>]"]… [--read "<name>=<call>"]… [--pair "<Event> on <field>"]… [--keep <param>[,…]] [--last <n>d]
  [--column <name>]… [--detail <name>]… [--status "<Label>: <Opt>=<rule>; <Opt>"]… --description "<sentence>"` with the query's flags below (`--where`, `--by`, `--measure`, `--breakdown`,
  `--sort`…) — a row per event, one step. The events are kept as rows underneath (off the Metrics page, named
  after the table, gone with it), each with its `--field` figures (`usd(raw, token)` in dollars on the event's day,
  `amount(raw, token)` in whole tokens scaled by the token's decimals, a `--read` as of its transaction, a paired event's field as
  `Event.field`); a field once per event with `on` when the events name the same thing differently.
  A table that lists its rows (no `--by`) shows only the columns you name with `--column`, in that order, and nothing else: each
  a `--field`, or the row's own `time`, `day`, `tx`, `chain`, `contract`, `event` or `wallet` (the wallet that signed it). Name
  none and it shows its `--field` columns alone; a parameter a formula reads is never a column by itself, and an event
  parameter wanted as a column is a field of its own name first (`--field borrower=borrower --column borrower`). Choose them for what the
  table is for (a swaps table: time, tx, the tokens in and out, the amounts in and out, the dollars, a fee where the event has
  one). Field names are the column headers in words (`amountIn` reads "Amount in"); an `amount()` column prints its token's
  symbol after each figure, so use `amount()` for token amounts, never the raw base units.
  An event whose parts are lists (a batch swap: `swapInfo.fromToken`, `swapInfo.fromAmount`… one entry per swap) is one row
  that opens onto its parts: `--detail` names the columns of those lines (one line per part; a single swap is one line), and
  the row itself shows `--column`s that are whole (its time, tx, the dollars as `sum(usd(…))` on the batch event and
  `usd(…)` on the single). A field that is one value on one event and a list on another is one list field, so single and
  batch events sit in one table; a shared field over such a parameter needs no `on`.
  `--status "Type: Batch={Event} == \"DZapBatchTokenSwapped\"; Single"` sets a category drawn as a pill on each row (its
  options in order, each with its rule, the last without one the rest; usable by name in the clauses and as a `--column`).
  Only when the person wants rows categorised: a table has no pills otherwise.
  `--where` is the question's, over the rows in the table language, never a filter on what is kept, except
  `--where "<field> in <Table>"`: an INDEXED field whose values are a table's row ids keeps only those events. On a contract
  the workspace does not watch (`--on <0x…> --chain <id>`) that is all that is read of it, kept for this table alone and off the
  Contracts page: a contract the whole chain shares, read for the protocol's part, e.g.
  `contract-dev table create "Swaps" --on 0x8366a39CC670B4001A1121B8F6A443A643e40951 --chain 4663 --each Swap --where "id in Pools" --field "router=sender" …`
  (Uniswap v4's PoolManager, only the pools in the Pools table; a pool added to the table later joins by itself). Without the
  `--where`, every event of that kind on it is kept, and one busier than the plan keeps is refused. `--last`: how far back the rows
  reach (the plan's history unless said). A table's own rows are off every list (`table list`, `metric`): `table show "<name>"`
  reads them once every row is in; while the table is still indexing it says so and shows none.
- `contract-dev table create "<name>" --on table:"<table>"` with the query's flags — a second table built on the first's rows (its own
  `--where` carries in; a table that folds its rows cannot be built on: build on what it reads). A table is made from
  events or built on one that is: transactions, transfers, wallets and contracts are asked (`contract-dev query …`), not kept.
  `contract-dev query table "<name>"` asks any table a question once. `contract-dev table list|show|delete` cover every table.
  `contract-dev table create "Volume by day" --on table:"Swaps" --last 30d --by day --sum "dollars" --description "…"`
- The integrators table, ranked by volume, every swap and bridge event in one table with a `--measure` per column (DZap's swaps are DZapTokenSwapped
  and DZapBatchTokenSwapped, a struct array summed; its bridges BridgeStarted and CctpBridgeTransferStarted; a swap carries its
  integrator, a bridge's is on the paired DZapBridgeStarted; `0xEeee…EEeE`, the native coin, prices as it is):
  `table create "Top integrators" --on group:"DZap Routers" --each DZapTokenSwapped --each DZapBatchTokenSwapped
  --each BridgeStarted --each CctpBridgeTransferStarted --pair "DZapBridgeStarted on transactionId"
  --field "vol=usd(swapInfo.fromAmount, swapInfo.fromToken) on DZapTokenSwapped"
  --field "vol=sum(usd(swapInfo.fromAmount, swapInfo.fromToken)) on DZapBatchTokenSwapped"
  --field "vol=usd(amount, from) on BridgeStarted" --field "vol=usd(amountIn, from) on CctpBridgeTransferStarted"
  --field "integrator=integrator on DZapTokenSwapped" --field "integrator=integrator on DZapBatchTokenSwapped"
  --field "integrator=DZapBridgeStarted.integrator on BridgeStarted" --field "integrator=DZapBridgeStarted.integrator on CctpBridgeTransferStarted"
  --by integrator --measure swaps='count where {Event} == "DZapTokenSwapped" or {Event} == "DZapBatchTokenSwapped"'
  --measure bridges='count where {Event} == "BridgeStarted" or {Event} == "CctpBridgeTransferStarted"' --measure volume="sum(vol)"
  --sort volume --breakdown chain --description "…"` (without `--sort`, groups rank by their first measure: here the swap count).
  "Every swap, newest first", single and batch in one table, each batch opening onto its swaps:
  `table create "Swaps, 30 days" --on group:"DZap Routers" --each DZapTokenSwapped --each DZapBatchTokenSwapped --last 30d
  --field "fromToken=swapInfo.fromToken" --field "toToken=swapInfo.toToken"
  --field "amountIn=amount(swapInfo.fromAmount, swapInfo.fromToken)" --field "amountOut=amount(swapInfo.returnToAmount, swapInfo.toToken)"
  --field "swapDollars=first(usd(swapInfo.fromAmount, swapInfo.fromToken), usd(swapInfo.returnToAmount, swapInfo.toToken))"
  --field "dollars=first(usd(swapInfo.fromAmount, swapInfo.fromToken), usd(swapInfo.returnToAmount, swapInfo.toToken)) on DZapTokenSwapped" --field "dollars=sum(first(usd(swapInfo.fromAmount, swapInfo.fromToken), usd(swapInfo.returnToAmount, swapInfo.toToken))) on DZapBatchTokenSwapped"
  --status 'Type: Batch={Event} == "DZapBatchTokenSwapped"; Single'
  --column time --column chain --column tx --column Type --column dollars
  --detail fromToken --detail amountIn --detail toToken --detail amountOut --detail swapDollars --sort time --description "…"`;
  "every swap over $10k" is that table with `--where "dollars > 10000"`;
  "daily bridge volume by chain" the bridge events with `--by day,chain --measure volume="sum(vol)"`. (`contract-dev query metrics
  --metric "<name>"… --split <param>` still lays separate metrics split the same way side by side.)
- Clauses, the same for all: `--where "{Held} < {Required}"` · `--show headroom="{Held} - {Required}"` (repeatable; usable in
  the clauses after it) · `--sort "<expr>" [--asc]` · `--by <a,b> --sum|--avg|--min|--max|--distinct|--first "<expr>" | --count` (a group's last value: `--measure <name>="last(<expr>)"`) ·
  `--measure <name>="<fn>(<expr>) [where <rule>]"` (with `--by`, repeatable: several named values per group; fn count, sum, avg, min,
  max, distinct, first, last; `--measure chains="distinct(chain)"`, `--measure last_seen="max({Time})"`) · `--having "volume > 10000"`
  (keeps groups by their values) · `--sort <measure>` with `--by` ranks the groups · `--total <a,b>` ·
  `--limit <n>` · `--breakdown <column>` (with `--by`: each group split again, its parts under it and counted: the top wallets
  across chains is `query metric "<volume>" --by wallet --sum "{Value}" --breakdown chain`, each wallet's total and how
  many chains, then its total on each). Columns by label in braces or by key; a status column holds its option name; durations read 24h, 7d.
  A duration column is held in seconds and prints compactly (`42s`, `3h`, `12d`), so compare it with a duration, never a count.
  `contract-dev query contracts --on group:"Wildcat markets" --show headroom="{Held} - {Required}" --where "headroom < 0" --sort headroom --asc`
- `contract-dev query contracts --on group:Vaults --read sp="convertToAssets(1000000000000000000)" --series 30d --every 1d` — a value
  read at every step over a window, one row per time per contract (share price over a month); `--read bal7="balanceOf(0x…) in asset() at 7d"`
  reads one figure as it was then, so `--show apr="(bal - bal7) / bal7 * 52"` is a week's APR with no metric kept.

**What happened?**
- `contract-dev query events --on <contract>` · `holders <contract>`
- `contract-dev tx <hash>` · `address <0x…> --chain <id>` · `block <n> --chain <id>` · `wallet <0x…> [--chain <id>]` (its transactions; `--approvals`) · `source <contract>`
- `contract-dev query events --on <contract|group:<g>|workspace> --each <Name> [--each …] [--last 1h|24h|7d|30d|90d|365d] [--read "t0=token0()" --fixed t0] [--where "<expr>"]
  [--sort "<expr>" [--asc]] [--show "<name>=<expr>"] [--by contract|day|week|sender|<name>] [--sum|--avg|--min|--max "<expr>" | --count] [--limit <n>]`
  — any question over recent events (7 days unless `--last` says), in the formula language of `metric create`: a filter, the biggest by any measure, a
  breakdown per contract, day or sender. Tokens are named in the formula, `usd(abs(amount0), t0)`: a 0x address or a view the
  contract answers with one (`token0()`, `asset()`). Each listed event says who made it. Volume per pool:
  `query events --on group:<g> --each Swap --read "t0=token0()" --fixed t0 --by contract --sum "usd(abs(amount0), t0)" --last 7d`.
  A contract nobody watches: `--address 0x… --chain <id>` in place of `--on`, narrowed by an indexed `--where` or `--last 7d`.
- `contract-dev who <address|ENS|name>` — who it is
- `contract-dev read <contract> <function> [<arg>…] [--decimals 18] [--at <date>]` — call a view function, now or in the past
- `contract-dev query events --on <contract|group:<g>> --each <Name>… --since launch|<YYYY-MM-DD> [--until <date>] [--by day|week|month|wallet]
  [--who <field>] [--read "a=asset()"] [--value "usd(assets, a)"] [--tz <zone>] [--wallet 0x…] [--limit <n>] [--once]` — every
  firing over the plan's history (90 days on Team, 7 on Free), from the store: counts by period, top and repeat wallets,
  when, the newest and largest; with `--value`, what each firing is worth (a formula as `--last` takes one, its reads read
  once per contract), its spread and each wallet's total. Whom it counts is the transaction's signer unless `--who` names
  an address field (a Wildcat lender is `account`). `--last` answers a recent window with `--where`, `--sort`, `--show` and
  a measure; `--since` folds the whole history by period, wallet and size, and refuses those.

**Tables (things inside contracts: withdrawal rounds, loans, requests, proposals — one row per id, over its whole life)**
- `contract-dev table list` · `table show <table> [--by week] [--among done]` · `table show <table> --row <id>`
  — findings and endings per period, rows per status, how long rows take, the biggest active rows, one row with its
  statuses and events.
- `contract-dev table create "<name>" --on <contract|group:<g>> --each <Event> --id <field> [--count "<Label>=<Event> [on <field>] [from <contract>] [by <field>]"] [--sum "<Label>=<Event>.<field> [on <field>] [from <contract>] [by <field>] [token <token> [show usd]]"] [--event "<Event>.<field> [from <contract>]"]
  [--formula "<Label>=<expr>[; call <name>=<call>]…[; token <token>; show usd]"] [--status "<Label>: <Opt>=<rule>; <Opt>=<rule>; <Opt>"] [--finished "<rule>"] [--hidden]`
  — one row per thing the event announces (`--id`: its field that names the row; several joined by commas when no one
  field does, `--id owner,rangeId`, each event then saying where they sit with a plus, `--event "Staked.owner+rangeId"`,
  `on to+id`, and a read taking them by name, `balanceOf(:owner, :rangeId)`), its whole history read. `from <contract>`
  counts or sums an event another watched contract emits (its name or 0x address), matched on the row's id: `--count
  "Bribed:Incentives on poolId from Voter incentives"`. `by <field>` splits the column by one of the event's fields and the
  row opens onto its parts. `token <token>` may be one of the event's own fields (`token token`): the column is then split
  by that token and totals in dollars. Rules are expressions over the row: columns as
  `{Label}`, events by name with `seen(E)`, `at(E)`, `latest(E)`, `inList()`, `now()`, `found()`, `timeIn({Status})`,
  `and` / `or` / `not`, comparisons, arithmetic, durations like `24h`. A status column tries its options in order, first
  match wins, an option with no rule is Otherwise. `--finished` ends a row (it stops being read, keeps its values; an
  event can bring it back). `--closes <Event>` is the shorthand for a pinned Stage with one option Closed, finished once
  it is. `--formula "Trader=first(Opened.trader)"` keeps an address (or a fixed bytes) field as it was emitted, and a
  call takes the row's own cells and the formula's other calls as arguments, as many as the view takes:
  `call c=getOpenTrade(address,uint16,uint8).collateral on 0x… with {Trader}, {Pair}, {Index}` (see `table help`).
  Name only what the protocol has (Scheduled → Ready → Executed | Cancelled); no status is fine. `--hidden` when
  it is only to answer a question. `table update <table> [--status …] [--formula …] [--finished "<rule>"]` adds status or
  formula columns, replaces their rules by label (every row is judged again), or sets the finish rule later.
- Every table takes `--description "<sentence>"` on create (what its rows are and what it shows, in the
  person's terms); `table update <table> --description "…"` sets or changes one later, `--description ""` removes it.

**Numbers over time**
- `contract-dev metric` · `metric show <id|name> --last 30d` · `metric export <id|name>` — the metrics and their history
- ONE WAY TO DEFINE A METRIC: `contract-dev metric create "<name>" --on <what> …`. `--on` is a contract or wallet (name or
  0x address), `group:<group>`, `table:"<name>"` or `workspace`. Then `--call "<read>"`… makes a STATE metric (how things stand,
  read every minute, its earlier values read back where the chain has them; a `--hidden` one on one contract or wallet
  starts now: `"totalSupply()"`, `"balanceOf(self) on 0xToken"`, `"balance(self)"`, several reads with
  `--value` as the expression over their names; on a group every member is read and they add up, `--split contract` keeps
  each) and `--each <Event>`… makes an ACTIVITY metric (what happened, folded from events per window, with `--value`,
  `--where`, `--read`, `--field`, `--aggregate`, `--split`, `--unit` as below). On `table:"<name>"`, `--column` adds a
  state table's column up across its rows; with no column a table over events has its rows counted (or `--value` summed)
  under the table's own where. On `group:<group>`, `--column <key|label>` rolls up a column the group's table already has
  (`metric create "Vault assets" --on group:vaults --column assets`; its flags below). The kind is never
  typed. A state metric works on any address; an activity metric needs the
  address watched, and the command watches an address given as one itself and says so. `contract-dev metric` lists both
  kinds as one (`--kind state|activity`, `--hidden`). `--hidden` keeps a metric off the Metrics page: one made for a
  report or an alert, deleted with it; the same words inline make one on the spot: `--row "metric:<name>=on steth; call
  totalSupply()"`, `--on "metric:<name>=…"` on an alert. The older spellings (`metric define`, `track`, `track formula`,
  `untrack`, `metric events`, `metric table`, `metric group`, `metric monitor`) went in 6.0.0: each answers with the line to say.
- `contract-dev tool run get_metrics --input '{"scope":{"kind":"group","group":"pools"},"rows":[{"kind":"transactions"},{"kind":"volumeInUsd"}]}'`
  — a report-shaped table, computed now
- `contract-dev metric create "<name>" --on group:<g> --each <Event> [--read "<name>=<call>[.<output>] [on <target>] [with <args>]"]…
  [--field "<name>=<expr>"]… [--value "<expr>"] [--where "<rule>"] [--aggregate sum|count|avg|min|max|latest]
  [--split contract|none|<name>] [--line "<an index>"] [--last <n>d]
  [--keep <param>,…|all] [--pair "<Event> [on <field>]"]… --description "<one sentence>"`
  — an event metric: each event a record, its `value` added up per hour, one series per contract by default. A count of
  events is `--aggregate count` with no `--value`. `--where "<field> in <Table>"` keeps only the events whose INDEXED field is one of
  a table's row ids; with `--on <0x…> --chain <id>` on a contract the workspace does not watch, only those are kept of it, for
  this metric alone: `contract-dev metric create "Swap volume" --on 0x8366a39CC670B4001A1121B8F6A443A643e40951 --chain 4663 --each Swap
  --where "id in Pools" --read "c0=poolById(bytes32).out0.key.currency0 on <registry> with id" --fixed c0 … --split id --line "a pool"`
  (`--fixed` on a read keyed by the event, here the pool id, reads it once per id, not once per swap). A field once per event with `on` when the events name the same thing
  differently: `--field "amt=amount on BridgeStarted" --field "amt=amountIn on CctpBridgeTransferStarted"`; a field with no
  `on` is for every event. `--description` heads the metric's page (a metric on a table or a group takes it too;
  `metric update <name> --description "…"` sets it later). `--split <name>` takes `--line`, what one line of the split is
  (`--split index --line "an index"`, `--split DZapBridgeStarted.integrator --line "an integrator"`, `--split sender
  --line "a wallet"`; a split by contract may take one too: `--line "a router"`). `--keep` puts parameters the formulas
  never read on every record (so `query metric` can show, filter or group by them); `--pair` adds another event of the
  SAME transaction, its fields read as `Event.field` (`--each BridgeStarted --pair "DZapBridgeStarted on transactionId"
  --split DZapBridgeStarted.integrator`: bridge dollars per integrator, the amount on one event and the integrator on
  the other). Pairs match by position in the transaction; when it has one paired event and several main ones, every main
  event gets that one (a rebalance round's single `CumulativeRebalanceCompleted` beside each `GardenRedistributed`). A
  read calls a view as of the start of the event's own transaction, exactly; one that reads no storage is read once.
  `--unit` is `usd`, `count` or `number` (a percentage is `number` with the value scaled, `--value "u * 100"`, and % in the
  name). A view of the emitting contract (`baseToken()`, `token0()`, `asset()`) is never written inside `--value` or
  `--field`: it is a named `--read` (`--read "base=baseToken()" --value "usd(basePaidOut, base)"`).
  Expressions use the event's parameters by name (a struct's member as `swapInfo.fromAmount`, a string as text, a struct
  array's member as a list: `sum(usd(swapInfo.fromAmount, swapInfo.fromToken))`), the reads, earlier fields, `emitter()`, `sender()`, `time()`,
  `amount(raw, token)`, `usd(raw, token)` (the token's price on the event's day), `if()`, `min()`, `max()`; arithmetic
  is exact. Uniswap v3 swap fees in dollars: `--each Swap --read "fee=fee()" --read "t0=token0()" --read "t1=token1()"
  --field "in0=if(amount0 > 0, amount0, 0)" --field "in1=if(amount1 > 0, amount1, 0)" --value "usd(in0 * fee / 1000000, t0)
  + usd(in1 * fee / 1000000, t1)"`. It saves at once and reads its history in the background; `contract-dev metric show`
  reads it back with its records. Every chain the workspace watches; up to a year back (the plan's history: 7 days on
  Free). `--aggregate latest` reads a level: each split's newest value carried forward until its next event, the splits
  added up (an index's AUM from the per-Garden value each rebalance round emits).
- `contract-dev metric show <name> [--last 7d | --since launch] [--records 10] [--newest]` (`--last` 1d to 365d, within the plan's history) — its total, the largest contracts, a series,
  and the records behind it (the transaction, parameters, reads and fields of each), which is how a figure is explained;
  `--json` prints the definition whole. `metric --kind activity` lists them; `metric update <name> …` replaces parts of the
  definition (the history is read again), while `metric update <name> --description "…"` or `--line "…"` alone changes
  the words and keeps every record; `metric delete <name>` removes an activity metric, or a state metric by its name or id (its history and the alerts that read it go with it).
- `contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>" [--per total|each] [--level critical|warning] [--to <dest>]` — an alert
  on a metric, one formula. On an event metric each new record that meets a rule is an alert on something happening
  (`alert create "<name>" --on metric:"<metric>" --message "…" --when "value > 1000"`: `value` is always the
  record's own number, and an event parameter itself called value is `Transfer.value`); a condition is the metric over a
  window of 5 minutes to 7 days: `total(1h) > 50000` against a line, `total(1h) > before(1h) * 1.1` up more than 10% on
  the hour before (`total(24h) < before(24h) * 0.5`: down by half on the day before), `total(1h) > 3 * usual(1h, 7d)`
  over three times its usual hour across a week. `--per` goes only on a window rule (`total(…)`) of a split metric (event
  metrics split by contract unless defined with `--split none`), or on a table or group metric's level: `--per each` judges
  every contract on its own and `--per total` the metric as a whole, and one of them is required there. A record rule on
  an event metric (`value > 1000`) never takes `--per`: each record already pages on its own, and `--per` is refused.
  Every part comes from the person; a missing one is refused.
- `contract-dev metric create "<name>" --on table:"<table>" --column "<label>" [--among active]` — a number over a table's rows (a state
  table's rows (the total outstanding across open withdrawal rounds), recorded each minute, its earlier values read back where the table can say them (a row count, a read column; an event, formula or status column starts now), in dollars when the
  column counts in a token; alerted on with `alert create "<name>" --on metric:"<metric>" --when "value > <n>" --per total --to <dest>` (on a
  table or group metric `value` is its level now, so `--per` applies when it is split; on an event metric `value` is each
  record, with no `--per`).
- `contract-dev metric create "<name>" --on group:<group> --column <key|label> [--aggregate sum|avg|min|max|count] [--split
  contract|none] [--unit usd|number] [--token <t>]` — a column the group's table already has, one figure over its members
  (`--split contract` keeps each member's line), recorded each minute with its earlier values read back where the chain
  has them; in dollars when the column states its token or `--token` names it. Other aggregates, units and the activity
  flags (`--where`, `--value`, `--read`, …) are refused here; a new read on every member is `--call`.
- ONE READ GRAMMAR everywhere (a metric's `--call`, a group's formula column, a table's `--formula … ; call …`, a metric's
  `--read`): CALLS, each named, each a view (`totalAssets()`, `getFee(address) with 0x…`), a coin balance
  (`balance(self)`, `balance(0x…)`), or one storage word (`slot(self, 7)`; `slot(self, keccak(<key>, 3))` for a mapping
  entry); then an EXPRESSION over the calls' names and the host's other columns: arithmetic (`^` with any exponent; a number
  may be written `1e18` or `2.5e6`, so 18 decimals is `/ 1e18`), min/max/abs/round/sqrt/ln/exp/if, `per(a, b)` for a rate (a / b; 0 when both are 0, no value when only b is 0),
  comparisons for a yes/no, `usd(x, <token>)` and `amount(x, <token>)` through a stated token only (its 0x address, or a
  call that answers one), `keccak(…)`, and lists when a view returns an array (`owners[1]`,
  `owners[indexOf(owners, x)]`, `len()`, `sum()`, `contains()`; at most 256 elements, more and the read fails). A view that
  returns `bytes32` (an id, a hash, a role) answers its `0x` hex as text, not a number: compare it
  (`INDEX_TYPE() == 0x6f69…`) or show it in a text column such as `query contracts --read`. A target
  is `self`, a 0x address, or a view the contract answers with one (`asset()`, `token0()`); an argument is a literal,
  `self`, `id()` on a table row, a column, or an earlier call. Nothing is guessed: state the token or get the plain number.
  `usd()` and `amount()` take a BASE-UNIT amount (an event field, a call read without `decimals`); a call read with
  `decimals` is already in token units, so its dollars are the call times `price(<token>)` (`sh * rate * price(0x…)`),
  and `usd()` over it is refused.
- `contract-dev metric create "<name>" --on <contract> --call "pooled=getTotalPooledEther() decimals 18"
  --call "shares=getTotalShares() decimals 18" --value "pooled / shares"` — a value worked out from several views at one
  block, then charted, reported and alerted on like any state metric; it reads the value now before saving. In a
  calculated value (a metric of several `--call`s, a group's formula column, a report's formula row) `ago(<call>, 7d)` is that call as
  it answered that long before the value's block (1m to 365d, a duration as written): a staking token's trailing yield is
  `--call "rate=stEthPerToken() decimals 18" --value "(rate - ago(rate, 7d)) / ago(rate, 7d) * 365 / 7 * 100"`, which a
  leveraged position's net yield needs beside its lending rates. Tables and event metrics have no earlier block to read.

**Alerts and reports** (a command each, picked by what the person says: an **alert** sends a message when something
happens, once per block, or when a condition is met, once when it starts and the all-clear when it clears, nothing
in between; a **report** sends figures on a schedule)
- `contract-dev alert [--type activity|condition] [--status alerting|…]` — every alert set up: type, name, when it sends,
  status (Active or Paused; an active alert on a condition may also be Alerting, its condition met, or No data, no fresh
  reading to judge) · `alert show <name>` (settings, where it sends, and each time it alerted, newest first: Sent,
  Alerting, or Cleared and when)
- `contract-dev alert fired [--last 30d | --since <date> [--until <date>]] [--open] [--limit <n>]` — what fired, newest
  first, under how many fired, how many are alerting now and how many times each alert alerted · `alert show <id>` (one of them
  in full: when it opened and cleared, the evidence and the messages sent)
- `alert update <name> …` (changes it in place, the same alert and page: `--when` the rule, `--to` where it sends;
  an activity alert `--message`, `--happens`; a contract's value `--max-age`; users `--top <N>|all` and `--again-after
  7d|none`; a table's rows or a group's column `--column`; a silence alert `--each`, `--for`; an overdue alert `--each`,
  `--answer`, `--match <field>|none`, `--for`; a failures alert `--rows`, `--by` (`none` drops either), `--for`) ·
  `alert rename <name> "<new>"` · `alert pause|resume <name>` · `alert delete <name>…`
- `contract-dev report [--status active|paused]` — every report: name, when it sends, status · `report show <name>`
  (settings, where it sends, and its runs) · `report update <name> …` (its flags as it was made, and `--add-row`,
  `--remove-row`, `--no-tables`, `--always`) · `report rename|pause|resume|delete <name>` · `report run <name>` (now)
- `contract-dev channel` — where they can go: ids, labels (`#alerts`), kinds (`telegram`); `--to` takes any of them,
  repeated or comma-separated. Optional: one made with none is kept, and what it would send shows in the app.
- `contract-dev channel add telegram` / `channel add slack [--channel <name>]` — connect one (the person
  opens a Telegram link or approves Slack once in a browser; the command waits for it). Email is added in the app,
  under Settings → Message destinations. Discord and webhook destinations can no longer be added; existing ones still
  receive, and are listed, tested and removed here.
- `contract-dev channel test|disable|enable|remove <id|label>` — a disabled destination named in `--to` is refused
  until `channel enable <id>` turns it back on (the app has no switch for it).

*Reports*
- `contract-dev report create "<name>" --row <kind>[:<param>]… [--table …] --columns <w>[,<w>…] [--scope <scope>] [--day <weekday>] [--at <hour>] [--tz <zone>] [--to <dest>]`
  — a report has only the lines it is given: each `--row` is one figure, `--add-row` appends one; there is no
  ready-made report (`--template` is gone). Daily unless `--day` names a weekday. `--columns` is
  required with rows and prints only what was named (`--columns 24h` for the day; `--columns 24h,7d,30d` for the day, the week
  and the month); `--compare` adds the change against the window before.
  A default line takes its own scope after @ (`--row "transactions@group:pools"`, `--row "volumeInUsd@<contract>"`),
  so one report holds the workspace's transactions and one group's; a metric line reads its own metric;
  `--table "<table> | sort <col> | top <n> | days <n>"` sends a table under them (at most 3).
- `contract-dev report create "<name>" --every 1m|10m|1h|6h --row <kind>[:<param>]… --columns <w>[,<w>…] [--compare]
  [--only-when "<expr>"] [--scope <scope>] [--to <dest>]` — "every 10 minutes, the current buffer": a table every N
  minutes on the UTC clock, any interval from `1m` to `7d` (`1m`, `7m`, `90m`, `4h`, `1d`); `--only-when` sends only when a
  condition over the rows by label holds (`{Breached markets} > 0`; a run it fails is kept as skipped). `--columns`
  names the windows every row prints, in order (`--columns 1h` for the last hour; `1m` at the least); required with rows.
  `--compare` adds the change against the window before after the first; a row stands without it with `--row "transactions | nocompare"`.
- A webhook destination (one added before they could no longer be) gets every run as JSON (`report.table` with the rows,
  `report.message` with the text).

*Alerts when something happens* (once per block; never Alerting, nothing to clear)
- `contract-dev alert create "<name>" --on <contract> | --on group:<group> --each <Event> [--value "<expr>"] [--read "name=call()"]…
  [--where "<condition>"] [--when "<condition>"] --message "<text>" [--to <dest>]` — "let me know whenever / every time …": a message for each emission that meets
  `--when`, from now on, never for the history, once per block: a block's matches go in one message, a lone match on its
  own (no hourly or daily summaries). `--value` is what a record is worth, in the token the
  source names for the field (`usd(assets, asset())`, `amount(assets, asset())`, or
  `usd(amount, reserve)` when the event names its token: each priced on its own day). A view of the emitting contract the
  value needs is a `--read`, named, the way `metric create` takes one, never written inline: a swap is
  `--read "t0=token0()" --read "t1=token1()" --value "max(usd(abs(amount0), t0), usd(abs(amount1), t1))"`. `--when` compares the value (`value >= 10000`) and the
  event's parameters by name (`to == 0x…`; a parameter itself called value takes its event in front, `Transfer.value > …`); the update keeps an event metric of its own, off the lists,
  deleted with it. One update per event: every upgrade, every pause are two. The message is text with {expressions} over the record (see the guide below).
- What else it can be on, with `--message`: `--on metric:"<metric>"` (each new record of an activity metric, `--when
  "value >= 10000"`; each move of a state metric: `{value}`, `{prev}`, `{label}`), `--on table:"<table>"` with `--happens
  opened|finished|both` (a row of a table: its columns by `{Label}`, `{id}`, `{what}`), `--on group:<group>` with no
  `--each` and `--happens joined|left|both` (`{name(contract)}`, `{what}`, `{group}`). There is no alert on another
  alert: each alert has its own destinations.
  It sends from now, never for the history.

*Alerts when a condition is met* (one `--when` formula, in the language of metrics and tables; one line, no warning
tier; once when it starts, the all-clear when it clears)
- `contract-dev alert create "<name>" --on metric:"<state metric>" --when "value < 25000" [--to <dest>] [--max-age <sec>]`
  — a state metric against a line, another value (`value > {Other value} * 1.05`), its previous reading
  (`value < previous * 0.99`) or itself a while ago (`value < ago(24h) * 0.8`, up to 90 days).
- `contract-dev alert create "<name>" --on <contract> --silence --each <Event> [--for 24h] [--to <dest>]`
  — a contract gone quiet for `--for`; it looks back its window from its first check, so one already quiet that long
  alerts at once.
- `contract-dev alert create "<name>" --on <contract> --failures [--rows "<where>"] [--by <column>] [--for 1h] [--when "<rule>"]`
  — calls failing: a rule over `failed`, `total` and `share` each minute (`failed >= 5 and share > 0.5` unless said).
- `contract-dev alert create "<name>" --on <contract> --overdue --each <Open> --answer <Close>… [--match <field>]… --for 3d`
  — something opened and not answered in time: a withdrawal requested and not claimed within 3 days. `--match requestId`
  (or `requestId=_requestId` when the answer names it differently) pairs each open with its own answer; without it any
  answer closes the oldest open. Only what opens after it is made counts.
- `contract-dev alert create "<name>" --on table:"<table>" --column "<label>" --when "value < 1.1" [--to <dest>]`
  — a row threshold: the rule on every open row of a state table, on a read column (a view called on each row); each row
  alerts and clears on its own and sends where the rule does (`alert update <name> --to …`, or `--to none`). The plan caps
  the open rows one table may have under it.
- No alert on a function call, and no silence on a method or on any call: calls are not collected. Follow the event the
  method emits.
- `contract-dev alert create "<name>" --on group:<group> --column <c> --when "value < 1000000"`
  — a group column on every member, and each that joins; `value > {Other column}` against another column
- `contract-dev alert create "<name>" --on metric:"<metric>" --when "total(1h) > 50000"` — a window over an event metric (see Numbers above)
- `notify …` (the one command for both from 4.4.0 until 6.0.0), `monitor …`, `incidents`, `query monitors|alerts|reports`,
  `group monitor` and `metric monitor` are gone, as are the verbs `add` and `set` (now `create` and `update`): each
  answers with the `alert` or `report` line to use.

**Groups (a protocol's contracts together: compared, reported, alerted on, kept complete)**
- `contract-dev group show <group>` — its contracts with their table values, the rules that fill it, its name
  pattern, its columns and the alerts on them.
- `contract-dev watch <address>=<Name>… --chain <id> --group <name> --about "<role>"` — watch several contracts into a
  group (a group is made on first use), each with its name: `0xae7a…fE84=stETH "0x889e…F9B1=Withdrawal Queue"` (quote
  one whose name has spaces). A bare address takes the explorer's name, often none for a proxy, so give names you
  hold. Each address is checked as it is watched: what is not a contract is skipped and listed.
- **Every watch says what it adds**: `--about "<one or two sentences on its role>"` on `watch`, `watch wallet` and
  `group rule add`, read from its source (`contract-dev source <contract>`), never from its name. It goes under the
  workspace's brief, after the names (or the group). Without `--about` an agent's watch is refused; `--no-about` is
  for a setup, which ends by writing the whole brief.
- `contract-dev contract set-abi <address> --chain <id> --abi <file>` (or `--abi <file>` on `watch`) — an ABI by hand: a
  JSON array or a Foundry / Hardhat artifact. It is read ahead of the explorer's, which adds only what it lacks, so it
  serves a contract with no verified source and one the explorer names wrongly (a diamond verified with no events);
  `--clear` removes it.
- `contract-dev factory <address> --chain <id> --event <Name> --field <arg> [--watch --group <name>]` — what a
  factory deployed, newest first, and with `--watch` each one watched into the group. A small factory is read
  whole; a big one (thousands of pools) is read back from now for about 20 seconds and says how far back it got,
  so its total is a lower bound.
- `contract-dev group add <group> <address|name>… [--chain <id>]` — watched contracts into a group, made if new; a
  contract can be in several groups (the protocol's, and one per chain or per kind beside it). `contract-dev group
  remove <group> <ref>…` takes them out, still watched, dropping only what the group gave them (its columns' readings,
  its alerts); a contract a rule added comes back on the rule's next pass.
- `contract-dev group rule add <group> --factory <address> --event <Name> --field <arg> --chain <id>` or
  `--registry <address> --function "getAllMarkets()"` — keep the group complete: what the factory deploys or the
  registry lists later joins by itself. `--name-pattern "{token0().symbol()}/{token1().symbol()} pool"` names
  what it finds.
- `contract-dev group column delete <group> <key|label>` — takes a column off the group's table; an alert that judges it
  and a metric that rolls it up go with it.
- `contract-dev group column add <group> --label "Headroom" --call "assets=totalAssets()" --call "reserve=coverageLiquidity()"
  --formula "assets - reserve" --token "asset()" [--show usd]` — a FORMULA column: calls resolved on every member (a view,
  `balance(self)`, `slot(self, <key>)`), an expression over them and the group's other columns (`{Held} - {Required}`),
  one calculated value per member; `--formula "{Held} < {Required}"` is a yes/no column, which a count roll-up counts.
- `contract-dev group column add <group> --label "Total assets" --read "totalAssets()" --token "asset()" [--show usd]`
  — a column read on every contract of the group, refreshed every minute (an alert on it makes it a
  state metric per contract, kept with history). `--token` states which token the
  reading is an amount of (an address, self, or a view each contract answers, like asset()); nothing is assumed, and
  without it the reading is the plain number.
- `contract-dev alert create "High utilisation" --on group:<group> --column utilisation --when "value > 95"` — one
  alert on every contract of the group, judged on a column; `alert delete "High utilisation"` removes it from all.
- `contract-dev group name-pattern <group> "<pattern>"` — how the group names its contracts from their own reads.

### Commands for the starter pack

- **Tracked numbers**, the protocol's headline values, each one command:
  `contract-dev metric create "<Name>" --on <contract> --call "<view>() decimals 18"` (a token's supply is
  `--call "totalSupply()"`; a treasury's balance of it is `--on <treasury> --call "balanceOf(self) on <token>"`). A function
  call is never assumed to be a token amount, balanceOf included: give `decimals` in the read to scale it, or `--token`.
  A value worked out from several views at one block is one state metric with several calls:
  `contract-dev metric create "<Name>" --on <contract> --call "pooled=getTotalPooledEther() decimals 18"
  --call "shares=getTotalShares() decimals 18" --value "pooled / shares"`.
- **A signature metric from events** (what the protocol earns or what flows through it):
  `contract-dev metric create "<Name>" --on group:"<Protocol> <kind>" | <contract> --each <Event> [--read "<name>=<view>()"]…
  [--field "<name>=<expr>"]… --value "<expr>" --unit usd --description "<sentence>"` — `contract-dev metric create help` shows the
  expression language and a Uniswap v3 swap-fees example; an amount in native ETH is priced with
  `usd(amount, 0x0000000000000000000000000000000000000000)`. It saves at once; its history is indexed in the background.
- **Tables, two or three, chosen for what people look at.** Rows first, the busiest event with its dollars:
  `contract-dev table create "Swaps" --on group:"<Protocol> pools" --each Swap --read "t0=token0()" --read "t1=token1()"
  --field "dollars=max(usd(abs(amount0), t0), usd(abs(amount1), t1))" --field "in0=amount(abs(amount0), t0)" --field "in1=amount(abs(amount1), t1)"
  --column time --column contract --column tx --column wallet --column dollars --sort time --description "<sentence>"`
  (a lending market's liquidations with who was liquidated, a vault's deposits and withdrawals, the same way; every
  amount priced in the token the source names for its field). Then a ranking built on that table, never made alone:
  `contract-dev table create "Top traders" --on table:"Swaps" --by wallet --measure volume="sum(dollars)" --measure swaps=count
  --sort volume --last 30d --description "<sentence>"`; where the source gates who may act (solvers, keepers, relayers),
  the same ranking of those actors (`--on table:"Settlements" --by solver --measure batches=count`). Where the protocol's money moves with no event of its own (a
  treasury), no table: its outflows are asked when wanted (`contract-dev query transfers --on Treasury --out --by
  counterparty --sum "{USD}" --last 30d`) and alerted on.
- **A table of things**, where the protocol has things that open and close (withdrawal rounds or requests, loans,
  proposals), with its amounts, what is still owed, where each row is and whether it needs attention:
  `contract-dev table create "<Rows>" --on group:"<Protocol> <kind>" | <contract> --each <Event> --id <field> --sum "<Label>=<Event>.<field> on <idField> token <token>"
  --formula "Outstanding=max({Requested} - {Paid}, 0); token <token>; show usd"
  --status "Stage: <Opt>=seen(<Event>); <Opt>=latest(<Event>); <Default>"
  [--status "Health: Overdue={Stage} == \"Expired\" and timeIn({Stage}) > 24h; Healthy"] [--finished "<rule>"] --description "<sentence>"`
  — `contract-dev table create help` has the rule language and a full Wildcat example. Each event's field that holds
  the row id is stated when more than one could (`on expiry` on a column, `--event WithdrawalBatchExpired.expiry` for an
  event a rule names, `--closes-on` for `--closes`): nothing is matched by name. State every amount's token:
  `token asset()` where each contract answers asset() with it, or the token's address where it does not
  (Lido's withdrawal queue counts stETH: `--sum "Requested=WithdrawalRequested.amountOfStETH token
  0xae7ab96520de3a18e5e111b5eaab095312d7fe84"`); without one an amount is shown as the chain holds it. A formula's own
  calls count in the formula's token (`--formula "Balance=bal; call bal=balanceOf(address) with id(); token asset(); show usd"`
  is a lender's balance in the market's asset) unless a call states `decimals <n>`. Then its open total:
  `contract-dev metric create "<Name>" --on table:"<Rows>" --column "<Label>" --among active`.
- **The team's own wallets** (the plan's third question), by what each is: a plain account `contract-dev watch wallet
  <address> --chain <id> --name "Deployer"`; a Safe, timelock or any address with code (`watch wallet` refuses it)
  `contract-dev watch <address>="Governor" --chain <id> --no-about`, loose; each named by its role (Treasury, Governor,
  Pause guardian, Deployer). The default is the addresses the source and its views name as owner, governor, admin or
  treasury (`contract-dev read <contract> governor --chain <id>`, once per chain the contract is watched on; the same
  address everywhere is one line, a different one is a watch per chain).
- **The control-change alerts**, the one thing a setup makes that sends, no `--to`: one per control event the core contracts
  declare (`contract-dev describe` lists them): `contract-dev alert create "Upgraded" --on group:"<Protocol> markets"
  --each Upgraded --message "{name(emitter())}: {event()}, new implementation {implementation}"`, or `--on <contract>`
  for a loose one; Upgraded, AdminChanged, BeaconUpgraded, OwnershipTransferred, Paused, Unpaused, PauseAction, the
  protocol's own (SetGovernor, SetPauseGuardian), and the membership events of whoever the source lets act (an
  operator or solver list's Added/Removed, RoleGranted/RoleRevoked). Never a guessed event, never a threshold alert
  or a report.
- **Last, the brief on the protocol:** `contract-dev workspace brief --file <path>` — a page of plain words from
  what this setup read and nothing from memory (see step 5 above), ending with a `## Definitions` section, one line
  per term (`Volume = sum of usd(sellAmount, sellToken) over GPv2Settlement.Trade, per chain`), the emitting function
  read in full first (`contract-dev source <contract> --function settle`) so the line says what a field already holds
  (a fee inside an amount, an owner that can be a contract placing orders for people). Later watches add
  their own line with `--about`; `contract-dev workspace brief "<text>" --append` adds anything else, a newly
  settled definition included.

<!-- contract-dev:reference:start version=2026-12-04.4 -->
<!-- Written by `contract-dev skill install` from the server: the same guide the Slack and Telegram assistant reads. Edit it in the server's lib/agent/guide.ts, not here. -->

## Worked examples

The figures in them are made up; yours come from the tools.

- "How much did we make in fees last week?" → `contract-dev workspace` (the brief: fees are the Protocol fee revenue metric, the escrow's Credited event) → `contract-dev query metric "<name>"` on it, days 7, by day → "**$11.3k** in protocol fees, last 7 days (Protocol fee revenue: `Credited` on the fee escrow, each credit priced in its own token on its day). Read up to 25 Sep; later days are still being read."
- "Which tokens are hot?" → `contract-dev query events --on <what> --each <Event> --last <duration>` over the hook's fee-collected event by contract with the sum of dollars, days 7 → a five-row table (pool · fees · swaps), then "Fees paid to the hook, last 7 days; the top two are two thirds of it."
- "Biggest swap this month and who did it?" → `contract-dev query events --on <what> --each <Event> --last <duration>` on the pools, Swap, sorted by max(usd(abs(amount0), t0), usd(abs(amount1), t1)) with t0 = token0() and t1 = token1(), days 30 → "**$412k** WETH→PONS on PONS/WETH 0.3% on 14 Oct, by 0x9bb8…32ec (a Safe; signer 0x2a…). Last 30 days." A mint and burn of liquidity in one transaction is not a swap, however much it moved.
- "Is anything paused?" → `contract-dev query contracts` on the group with the read paused = paused() (and the protocol's own state views the source names) → "Nothing paused: 7 of 7 markets answer paused() = false as of 12:40 UTC; the factory's isStopped() is false too. Not checked: the oracle (it has no pause view)."
- "Who are our biggest LPs, and how concentrated are they?" → `contract-dev user show` (the groups: LPs rank by LP net, in dollars) → `contract-dev user summary ["<group>"]` for LPs → "**1,912** LPs; the ten largest hold **81%** of what LPs have net deposited. Top three by LP net: 0x5369…2f1a $74.5k (33%), 0x6cc5…1c51 $33.5k (15%), 0x9a1e…77b0 $21.0k (9%). LP net = deposited less withdrawn over the 90 days kept: an LP who came in before that and left since reads below zero."
- "How are active wallets doing?" → `contract-dev query wallets --on <what> --last <n>d` days 7 → "**1,284** active wallets, last 7 days, against 1,102 the 7 before (+17%); 412 of them new. Active = distinct signers."
- "How does the withdrawal queue work?" → `contract-dev source` on the queue without a function (its about, what it inherits, writeFunctions), then requestWithdrawals, finalize and claimWithdrawal read whole → plain words: a request locks the token and mints a claim; the oracle report finalizes requests up to a rate; a claim pays out at the lower of the request's rate and the finalization rate. "Read from the queue contract; the oracle's submit path was not read."
- The figure is still being read → "Still indexing: Buybacks has read to 27 Aug, nothing of the last 30 days yet. Ask again in about 12 minutes." No figure, not even a partial one.

## Setting things up

- What the workspace sends is a REPORT or an ALERT, two things with a page each (Reports, Alerts), and the person's words pick which. A report runs on a schedule ("every morning", "each hour") and builds a table of figures. An alert sends a message on one of two triggers: WHEN SOMETHING HAPPENS ("every time", "whenever", "let me know when X is done", an event firing: `contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group)), once per block; or WHEN A CONDITION IS MET ("alert me if the balance drops below", "if it goes quiet", "if swaps start failing": `contract-dev alert create`), once when it starts and the all-clear when it clears. Every type works without a destination: its runs and alerts show in the app, and go out to Slack, Telegram or email once a destination is set. An event firing is always an alert on something happening: it has no condition to clear. An alert on a condition has one line, when; there is no warning tier, so never pass warn. Nothing reminds and nothing is acknowledged: an alert sends once when it starts and once when it clears, and asked for reminders, say so. The rule of any alert is changed in place with `contract-dev alert update <alert>`, never by deleting it and making it again: the same alert and page. when replaces the rule (on a value, a metric, users, a table's rows, a group's column, failures); on users also top (0 for the whole group) and againAfter (none to drop it); on a table's rows or a group's column also column; on a silence alert each and windowSec; on an overdue alert each, answer, match and windowSec; on a failures alert rows, by and windowSec. What still holds under the new rule says nothing again.
- Every condition's rule is one formula, when, in the language of metrics and tables; there is no other way to write one. A value read from a contract (`contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>"`): value < 25000, value > {Other value} * 1.05, value < previous * 0.99 (never falls 1% in a step), value < ago(24h) * 0.8 (down more than 20% on a day ago; ago() up to 90 days). A group column (`contract-dev alert create "<name>" --on group:<group> --column <key> --when "<formula>"`): value < 1000000, value > {Other column}. A metric over a window (`contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>"`): total(1h) > 5000000 (a line), total(1h) > before(1h) * 1.1 (up more than 10% on the hour before; total(24h) < before(24h) * 0.5 is down by half), total(1h) > 3 * usual(1h, 7d) (three times a normal hour over the last week); value > 50000 on an item or group metric. Nothing is read from a field's name.
- An alert on an event (`contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group) on the contract or group:<group>, with each and value) is worth what its value says, in the token the contract's source names for the field, never guessed from its name: "a deposit over 50,000 USDC" is value amount(assets, asset()) with when value > 50000; "a withdrawal worth more than $1M" is value usd(assets, asset()) with when value > 1000000 (a swap: value max(usd(abs(amount0), t0), usd(abs(amount1), t1)) with the reads t0 = token0() and t1 = token1() given in reads the way a metric takes them, never written inline as token0(); a lending pool's Withdraw names its reserve, usd(amount, reserve)). Each event is priced at its own day's price, in any token. when may also compare the event's parameters by name (to == 0xA), and an event metric the workspace already has can be followed instead (`contract-dev metric show` lists them). It saves at once and sends from then on, never for the history; how often it would have sent is a question for the events query with the same condition. One that turns out noisy or wrong is removed.
- "Let me know whenever", "every time", "tell me when" something happens is an alert on something happening (`contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group)), never one on a condition. What it listens for is said by what it is on: an event on a contract or a group's contracts (on the contract or group:<group>, each "Swap", value usd(amount0, token0()): the alert keeps an event metric of its own, off the lists), a value read from a contract moving (on metric:"<metric>", with {value} and {prev}), a row of a table opening or finishing (on table:"<table>", happens: opened, finished or both), or a contract joining or leaving a group (on group:<group> with no event, happens: joined, left or both). There is no alert on a function call: calls are not collected, so follow the event the method emits. There is no alert on another alert: each alert has its own destinations. An event metric the workspace already has can be followed directly (on metric:"<metric>" with when). Give when only when the person says which ones ("over $10K": value >= 10000), and a message in the person's words over what happened. It sends once per block: a block's matches in one message, a lone match on its own; there are no hourly or daily summaries ("every hour, the swaps" is a report with cadence interval). It saves at once and sends on every new match from then on, never for the history; how many it would have sent is only for when the person asks, and only an event metric can say. Call it an alert; one on a condition is for "alert me if", something that holds and clears.
- "Every 10 minutes, the current buffer", "each hour, the open total": a report with cadence interval (`contract-dev report create`: everyMinutes, rows; onlyWhen to send only when a condition over the rows holds, like {Breached markets} > 0); everyMinutes is any whole number of minutes from 1 ("every minute") to a week. A report prints only what was asked for: its columns are named on every `contract-dev report create` (columns: ["24h"] for the day's figures, nothing more unless the person names more; the call is refused without them), and the change column only when asked. The columns are windows they choose, in order (columns: ["24h", "7d", "30d"] for the day beside the week and the month; any duration from 1m: "1m", "15m", "6h", "2w", "1y"); every row prints each; compare true adds the change against the window before after the first ("with the change", "vs yesterday"); a column past the plan's history is refused. A row of kind formula carries the read grammar (calls as `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` takes them and an expression; a token for dollars) on every contract in the scope, summed, so a value need not be tracked to be reported; in it, ago(call, window) is each column's own window, so "what the treasury's positions earned" is one row, shares * (rate - ago(rate, window)), that reads a week back in the 7d column and a month in the 30d one, its change column the window before. A report asked for without an hour runs at 09:00 in the person's timezone when the conversation gives it, else the timezone this workspace's reports run on, else UTC, and the reply says which: the hour is never the one thing a reply asks about. "To Slack" with one Slack destination is that one; with several, ask which in the same message as what you will make, naming the one you would pick, and make it on a yes. A webhook destination gets every report as JSON.
- A table in a report: "send me the top 10 wallets by volume every morning", "the 5 biggest swaps of the day in the daily report", "every Monday, our enclaves" is a report with tables (`contract-dev report create`, or `contract-dev report update <report>` to add them to one that exists): each names a table of the workspace (`contract-dev table list`) and how each run asks it again: sort (a column, measure or expression, largest first; asc for smallest), limit (the rows sent, 10 when left out, 25 at most), days (how far back a table of events reaches: 1 for a daily report's day, 7 for a weekly one), where (on top of the table's own), columns. "Top wallets" is a table folded by wallet, "biggest swaps" a table of swaps sorted by their amount: when none fits, make the table first, then the report on it. A report may be tables alone, with no rows; at most 3 tables. The figures (rows) are single numbers per window and never list things: anything per chain, per pool, per wallet or per row is a table.
- A DAILY OR WEEKLY REPORT ("send us a daily briefing", "a Monday summary", "a weekly report for the growth team") has no ready-made form: it is the protocol's key figures and facts, each line chosen from the workspace's brief (`contract-dev workspace`) and its own metrics and tables, and nothing else. Read the brief for what the protocol calls its volume, its fees, its liquidity and its users and where each is answered from, then build the report with `contract-dev report create` from these, leaving out whichever the protocol does not have: (1) the key figures as rows, each a metric of the workspace by its name: the brief's volume metric, its fees or revenue metric, its liquidity or TVL (a state metric, an activity metric or a formula), with the window the cadence reads (24h on a daily report, 7d on a weekly one) and compare on, so each line says what changed against the window before; (2) liquidity in and out as the metrics over the deposit and withdrawal events the brief names (an event's count where no metric adds the amounts up); (3) the largest things that happened as a table, sorted and cut: the biggest swaps, deposits or withdrawals of the window (the table of that event, sort by its amount, limit 5, days 1 or 7), the most active pools or markets (the brief's pools table sorted by its volume column); (4) new wallets as the newWallets row, on the group of contracts the users act on; (5) the users that matter, a section a group the brief names (`contract-dev report create "<name>" --users <Group>… --day monday [--at 9] [--to <dest>]`): the new users and how many came back, which of the group's largest accounts are gone (a whale that stopped trading, an LP that took everything out) or at risk (slowing against its own pace, half its position taken out), and who is new and already large. That section reads the group as it stands over the last week, so it belongs on a weekly report; on a daily one an alert on the group (`contract-dev alert create "<name>" --on users:<Group> --when "<rule>" [--top <N>] [--again-after 7d] [--to <dest>…]`), where the person asks for one, says each account as it happens. Never put in a line nobody asked for and the brief does not name: not active wallets, not the reverted share, and not the built-in volume in and volume out rows (tokens moved at today's prices, which is not a protocol's own volume) when the brief names a volume metric. Each of those is a row to add when the person asks for it by name. Before saving, say each line it will carry and where the line comes from, so the person can strike or add lines, and ask where it sends and when (9:00 in their zone unless said; Monday for a weekly one). A report says WHAT changed, never why: no sentence of cause, no "driven by", in the report or in the reply about it.
- Each built-in line of a report (transactions, reverted share, volume, active or new wallets, an event's count, a formula) covers its own scope: `--row "transactions@group:Pools"`, the whole workspace when left out. So "transactions across the workspace and for the pools" is two lines of one report, not two reports. A metric line reads its own metric and takes no scope.
- A figure a report needs that the workspace does not have yet (a balance, a function's result, a count of swaps) is made for the report and kept off the Metrics page: `--hidden` on `contract-dev metric create`, or the metric defined inline: `--row "metric:<name>=on <what>; call <read>"`, `--on "metric:<name>=…"` on an alert, then the report's row reads it. It goes with the report when nothing else uses it. Only what the person asked to track or chart is listed; one the workspace already has is reused as it is.
- An alert's message names who acted as the protocol does. A swap's trader is the signer, {name(sender())}: the pool's own sender and recipient are routers. A supply, deposit, borrow, repay, withdrawal or liquidation usually names its account in the event: which parameter it is, you read from the contract's source (where the event is emitted), never from its name alone, and say which you used; the signer only when the person asks who sent it, or when the source does not settle it. A figure the person asks about ("how much", "which asset") is the amount in its token, its symbol and its dollars: {amount(assets, t)} {symbol(t)} ({usd(assets, t)}), t a read like asset() or the token the event names; a usd() figure prints as dollars by itself.
- Uniswap-style swaps (v2 and v3 pools): amount0 and amount1 are signed, positive into the pool, so amount0 > 0 means the trader paid token0 (sold it): say which way ({if(amount0 > 0, "sold", "bought")} {symbol(t0)}). The fee is charged on the token paid in: fee = fee() read once, fee_usd = if(amount0 > 0, usd(amount0 * fee / 1000000, t0), usd(amount1 * fee / 1000000, t1)). A Curve-style exchange names its coins by index: coins(sold_id) and coins(bought_id) as reads, the amounts tokens_sold and tokens_bought. The chain's own coin (ETH staked with Lido, an ETH transfer) is the token 0x0000000000000000000000000000000000000000: 18 decimals, priced as its wrapped token. Uniswap v4 is the other way round: the PoolManager's Swap names the pool by id, and its amount0 and amount1 are the SWAPPER's own change, negative = paid in (amount0 < 0 sold token0), the fee in pips on the side paid in; the pool's tokens come from the id (the protocol's registry, or the PoolManager's Initialize).
- In the reply, quote only what the tools returned: the count, the window, the examples as they read, the largest figures. No figure the tools did not give, and no claim about where the conversation is happening beyond what this conversation says.
- Several events (every upgrade, every pause) are one alert each (`contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group)). "Any of our pools" or "every market" is one alert on the group: on group:<group>, not a contract.
- Never guess a threshold the person asked for and did not give: ask, offering a round one from the protocol's size as the default.
- An event metric is defined exactly as the person asks: which events, what each one adds and in which unit, per contract or in total. A count of events (rounds run, swaps made) is aggregate count with no value, never a value of 1 added up (it reads back as "sum of 1"). Every metric takes a description, one sentence in the person's own words saying what it measures ("Dollars bridged out through the DZap routers, priced on the day"), and a split by a field takes its line, what one line is as the person would say it ("an integrator", "a wallet"). A metric splits one way, by contract, by one field, or not at all, and its description, the plan and the closing promise that one split and no other: "per solver" when it splits by solver, never "per solver and chain", which is a table (`contract-dev table create "<name>" --on table:"<table>" --description "<sentence>"` with the query's own flags (another table's rows or a metric's records) folded by both). aggregate latest reads a LEVEL off the events, each split's newest value carried forward and the splits added up, so the figure is the value now, never a sum over the period: for an event that carries a balance or a total, not an amount moved. It saves at once and reads its history in the background; when a part is unclear, ask.
- A silence alert (`contract-dev alert create` on the contract or group with mode silence, the event in each and how long: never a method or "any call", which are not collected) looks back its whole window from its first check, the time before it was made included: a contract already quiet that long alerts at once. Every other alert judges only what happens after it is made.
- A failures alert (`contract-dev alert create` with mode failures) is the one for "tell me when our swaps through a provider start failing": each minute it counts the contract's direct calls over its window (for, an hour unless said) from the activity ledger, the failed ones and their share, per value of by when given (args.swapExecutionData[0].dex judges each provider on its own, method each method), over the rows that count (rows, a where over the transactions' columns and {args.<path>}: {method} == "swap"); when is a rule over failed, total and share ("failed >= 5 and share > 0.5" unless said). A single failure is never an alert: the rule is over counts, so a user's slip (slippage, an expired quote, a missing approval) does not page anyone, and a provider failing every call does within a minute. Its message carries the counts and the last reason (revert).
- Read the group before adding anything to it (`contract-dev group show`: its contracts, rules, columns and alerts), so nothing is made twice.
- An overdue alert (`contract-dev alert create` with mode overdue) is the one for "tell me if a withdrawal is not claimed within 3 days": an event that opens something (each), the events that answer it (answer), the fields they share so each open is closed by its own answer (match: requestId, or requestId=_requestId when the answer names it differently) and how long an answer may take (for, always from the person). Left without match, any answer closes the oldest open (after Paused, an Unpaused within an hour). It judges only what is opened after it is made.
- A row threshold (`contract-dev alert create "<name>" --on table:"<table>" --column "<label>" --when "<formula>"`) is one rule on every open row of a table with one row per thing inside the contracts (a loan, a request), on a read column (a view called on each row): "tell me when a loan's health factor drops below 1.1". Each row alerts and clears on its own, a row gets it when it opens and loses it when it finishes, and the plan caps how many open rows one table may have under it; a table past that is refused. A column folded from events, a formula or a status is not tracked between events and takes none: a row opening or finishing is an alert on something happening (`contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group) on table:"<table>", with happens).
- Each new record of an event metric that meets a condition ("any single swap fee over $1,000") is an alert following the metric (`contract-dev alert create` with `--each <Event>` and `--message "<text>"` (`--on group:<group>` for every contract of a group) on metric:"<metric>" with when value > 1000). A window over it is an alert on a condition (`contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>"`: "fees over an hour above $50,000": total(1h) > 50000; "more than 3× the usual hour over the last 7 days": total(1h) > 3 * usual(1h, 7d); "up 50% on the day before": total(24h) > before(24h) * 1.5). Take every part from the person: the window, the comparison and its number, per contract or in total, and where it pages; it refuses a missing part rather than guess one.
- ONE WAY TO MAKE A METRIC (`contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>`), of either kind. on says what it is on: a contract or wallet (name or 0x address), group:<group>, table:"<name>", or workspace. Then call makes a STATE metric — how things stand, read every minute, its earlier values read back where the chain has them: a balance (balance(self); balanceOf(self) on 0xToken), a supply, a view, or several reads with value as the expression over their names; on a group every member is read and they add up, split contract keeps each member's line — and each makes an ACTIVITY metric — what happened, folded from events per window: value, where, reads, fields, aggregate, split, unit as before. On group:<group> with no call, column names a column the group's table already has and rolls it up, nothing read twice. On table:"<name>": column adds a state table's column up across its rows (among active unless said); with no column, a table over events has its rows counted, or value summed, under the table's own where. The kind is never typed: the words decide it. A state metric reads the chain, never events, so it works on any address; an activity metric reads the past, so its address must be watched, and the tool watches an address given as one itself and says so. `contract-dev metric` lists both kinds as one; `contract-dev metric show` and `contract-dev query metric "<name>"` read one by name or id, whichever kind. A report row or an alert names any metric by name (a row {kind: metric, params: {ref}}; `contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>"`), or carries the same words inline to make one for itself, off the Metrics page (`--hidden` on `contract-dev metric create`, or the metric defined inline: `--row "metric:<name>=on <what>; call <read>"`, `--on "metric:<name>=…"` on an alert).
- A number added up from events a table already keeps as rows (swap fees, volume and count where there is a table of swaps) is defined ON the table, never on the event again: `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` on table:"<name>" with value the column to add up (none: the rows counted) and split a column of the rows. It adds up the rows the table keeps, so no event is read, priced or stored a second time, its figures always agree with the table, and its records are the table's rows. When a protocol needs both the rows and numbers from them, make the table first, with every figure a number will need as a column (the fee and the size in dollars, the pool), then each number on it. A metric defined with each on the same event reads every event again: only for a number the table's columns cannot give (a formula of its own, a filter).
- A number over a table's rows over time ("the total outstanding across open withdrawal rounds"): `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` on table:"<name>" with column, recorded each minute from when it is made with its past read back where the table can say it, in dollars when the column counts in a token.
- Every label is a column header, so it is short: one to three words, only what tells it apart from its neighbours (Fees token0, not Protocol fees token0; Held, not Total assets held). Leave out what the group, table or contract already names and any unit: a token amount shows its symbol beside each figure. This holds for group columns, table columns and formulas, report rows and state metrics alike.
- A number across a group's contracts over time ("total held across the Wildcat markets"): `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` on group:<group> with call totalAssets(), which reads every member and adds them up (the read becomes a column of the group, rolled up), each contract priced in its own asset; per-contract rules stay on the column (`contract-dev alert create "<name>" --on group:<group> --column <key> --when "<formula>"`). A number worked out per contract ("headroom: held minus required", "utilisation", "is the market breached") is a FORMULA column of the group (`contract-dev group column add` with calls and formula): calls resolved on every member, an expression over them and the group's other columns by {Label}; a yes/no column's count roll-up counts the yeses.
- ONE READ GRAMMAR everywhere (a calculated state metric, a group's formula column, a table's formula, an event metric's reads): CALLS, each named, each a view (totalAssets(), getFee(address) with arguments), a coin balance (balance(self), balance(0x…)), or one storage word (slot(self, 7); slot(self, keccak(<key>, 3)) for a mapping entry); then an EXPRESSION over the calls' names and the host's other columns: arithmetic (^ with any exponent), min/max/abs/round/sqrt/ln/exp/if, comparisons for a yes/no, usd(x, <token>) and amount(x, <token>) through a stated token only (its 0x address, or a call that answers one), keccak(…), and lists when a view returns an array (owners[1], owners[indexOf(owners, x)], len(), sum(), contains()). A target is self, a 0x address, or a view the contract answers with one (asset(), token0()); an argument is a literal, self, or the host's own: on a table's row, id() and any of the row's cells by label ({Trader}, {Pair}: an event column keeping a field as it was emitted, another read, a formula) and the formula's other calls by name; on a group's member, an attribute column ({Asset}, read once). As many arguments as the view takes, lists included. Nothing is guessed: a token is stated or the value is the plain number. usd() and amount() take a BASE-UNIT amount (an event field, a call read without decimals); a call read with decimals is already in token units, so its dollars are the call times price(token), and usd() over it is refused.
- A value worked out from several reads at the same block on one contract ("the free buffer: buffer minus debt", "assets per share", "the vault's ETH plus its USDC in dollars"): `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` with several named calls and value, saved at once; it is then charted, reported and alerted on like any state metric. A call can also be read as it was a while before the value's block, with ago(call, 7d) (1m to 365d): a staking token's trailing yield is (rate - ago(rate, 7d)) / ago(rate, 7d) * 365 / 7 * 100 over its rate view (stEthPerToken(), getRate(), convertToAssets(1e18)), so a leveraged position's net yield can count the intrinsic yield its lending rates leave out. Every value says what it is in, or it prints as a bare number: a price, a market cap or fees in dollars (the value written as usd(…), or unit usd), a share in % (unit %, or a label that writes %: Burned %), a token amount in its symbol (amount(raw, 0x…), or unit PONS). usd() and amount() take a base-unit amount: a call read with decimals is already in token units, so its dollars are the call times price(token) (shares * rate * price(0x…)), never usd() over it, which the formula refuses.
- A factory's children are the protocol's ESTATE or its PRODUCT, and `contract-dev factory` says which first (its pace: children in the last 7 days). Estate (vaults, markets, pools: bounded, a few a week, each something the team runs): `contract-dev group rule add` on the group, stating the factory's creation event and its address argument that is the new contract (read the factory's source; nothing is picked from names), adds every contract the factory has ever made, in the background, however many (thousands take a while), then each new one; for a few hundred or fewer, also `contract-dev factory` with watch so they are in the group now, and never leave an estate's children out because there are many. Product (a launchpad's tokens and pools, a token factory, a pump-style curve: more than 25 a week, most dead within a day): no group and no rule, which the tool refuses; watch the factory, what holds or receives its fees (lockers, fee vaults, routers) and the protocol's token, loose; a table with one row per child, keyed by the child from the creation event (`contract-dev table create` with `--each` that event and `--id` its address field: every child ever made, reads on :id, status columns like graduated or locked), alerts on the table's columns (`contract-dev alert create "<name>" --on table:"<table>" --column "<label>" --when "<formula>"`) and on the factory's and lockers' events, metrics over those events (launches, graduations, fees). Per-pool alerts go on the pools that matter, not on every one. A rule that should stop adding (the factory outgrew the plan, the wrong event) comes off with `contract-dev tool run delete_watch_rule`; the contracts it added stay until unwatched.
- USERS: who uses the protocol, one row per address across the whole workspace, on the Users page (`contract-dev user create <Group> --type … --who …`; one definition per workspace, `contract-dev user show` shows it; a setup makes it, see the starter). On the CLI the definition is made a group at a time, and what is written below in the definition's own words is said in flags: `contract-dev user create <Group> --type traders|holders|other --who "<Event>.<field> [on …]" [--count <Label>=<Event>] [--sum "<Label>=<Event>.<field> [token …] [show usd]"] [--column "<Label>=…"] [--formula "<Label>=…"] [--status "<Label>: …"] [--rank <Label>] [--show "<Label>, …"]` makes one whole, with every who line and number it needs; `--type traders|holders|other` is required on it. A count or a sum is written label first ("Deposit.assets:Deposited token asset() show usd" below is `--sum "Deposited=Deposit.assets token asset() show usd"`; "Swap:Swaps" is `--count Swaps=Swap`), and `--on <contract|group:<group>>` narrows its who lines. A segment is a group: with no rule given a user is in it once it did any of its who events (a count is made for each), and a rule of its own ("Whales={Supplied} > 1000000") is `contract-dev user create Whales --when "{Supplied} > 1000000"`; its "; rank", "; show" and "; type" are the flags of those names. `contract-dev user update <Group> …` changes one group and keeps the rest (`--remove <Label>` on it takes one of its numbers out); `contract-dev user delete <name>` takes out a group, a number by its label or an event's who line (by the event's name). With no definition the workspace has no users; every user carries first and last seen, transactions and dollars in and out besides what the definition adds. Define it when a workspace has none and the person asks who their users are, what they hold, or for a list by position: who names the field of an event that is the user ("Deposit.owner on group:Vaults", "Borrow.onBehalfOf on Pool"), read from the source as the Definitions are (the account that owns the position, never the signer of an operator's transaction, never a name); a count or a sum adds an event up per user ("Deposit.assets:Deposited token asset() show usd"), the token stated as for a table column, and a signed field (what a swap took and gave) wrapped as abs(<Event>.<field>) so each event adds by its size ("abs(Swap.amount0):Volume token 0x… show usd"): unwrapped it nets out to nothing for anyone who trades both ways; a column reads a view with the user as its argument, written user(), on each contract of its scope the user has used ("Supplied=convertToAssets(balanceOf(user())); on group:Vaults; token asset(); show usd"): that is the position now, never a sum of deposits less withdrawals; a position kept PER THING inside a contract (a share of each price range, a balance per market or token id, read as balanceOf(owner, id)) has no one view to ask per user, and is a column read per thing instead, once for each thing the user's events name, user() the user and id() the thing, in a sum over event data's words ("LP now=each Transfer.id; read bal=balanceOf(address,uint256) with user(), id(); read t=tokenOf(uint256) with id(); fixed t; value usd(bal, t)"): the event is the one that hands the thing to its holder and needs a who line (a receipt's Transfer, by Transfer.to, names whoever ends up holding it; a Deposit names a router that deposits for people), each thing is read now on the contract that emitted it and the values are added up, so the figure is what the user holds today for every thing the workspace's history shows it receiving; a formula and a status work over those; a segment is a named rule a user is in while it holds ("Whales={Supplied} > 1000000", "Left={Supplied} == 0 and {Deposited} > 0"), beside New, Active and Dormant, which exist already; a segment's view on the Users page shows the columns its rule reads, or the ones it names ("Lockers={Locks} > 0; show Locked, Locks, Votes"), and lists its users most recently active in those columns' events first (a trader by its last swap), any column sorting it from its header; "; rank <Column>" on a segment names the one figure its users are ranked by, largest first ("Traders={Swaps} > 0; rank Volume", "LPs={Deposits} > 0; rank Deposited"; a column of the definition, or Transactions, In, Out, Contracts), which is the order its view lists them in. A segment's users are JUDGED in one of two ways, and each has a state in that way's words: users that DO something (traders, voters) are judged each against its OWN usual pace between actions, not a set number of days (Active; Slowing, silent for twice its usual gap; Quiet, three times; Returned), and users that HOLD something (LPs, lenders, stakers, lockers, holders) on what they hold (Holding; Added; Shrinking, half its highest of the last 30 days or less; Left, nothing any more), so an LP that deposited and sat still is Holding, never dormant. Which way is the segment's TYPE, which every segment says outright and nothing guesses: "; type traders" (they do something: each judged against its own pace between actions), "; type holders" (judged on what each holds, the column its rank names, against the most it held in the last 30 days) or "; type other" (voters, claimers: judged by pace): "Traders={Swaps} > 0; rank Volume; type traders", "LPs={Supplied} > 0; rank Supplied; type holders", "Voters={Votes} > 0; rank Votes; type other". A segment that says no type is told as it was before types (by what it ranks by), and is given one when it is next changed. Nothing is read of a user OUTSIDE the workspace's own contracts (no wallet holdings elsewhere, no trades on other venues) and there are no tracked or priority users: every list and a group's Accounts are over a group's largest users by its rank (an alert over every account of the group, or its N largest with top), so every kind of user the team cares about gets a rank on the figure that sizes it; asked what users hold or trade elsewhere, or where withdrawn money went, say in one line that it is not read. value marks the dollar column users rank by. Saving it whole replaces the definition; to add or change one clause use mode update (the CLI: `contract-dev user update`), which keeps the rest, and remove takes one out. A list the team already has (beta users, market makers, a protocol with no contracts of its own) goes in a segment by hand with `contract-dev user import <file|0x…> --as <Group>`. Event totals reach back the workspace's history; a column is read for the most recently seen users first, and one past the pass's budget has no reading, which the answer says.
- THE OVERVIEW is the first page anyone opens, and what is on it is the workspace's own choice: a board of pins (`contract-dev overview` lists it, in the order it is drawn). A FIGURE is a metric's value with its day's change and a small trend, a headline number (`contract-dev metric pin "<metric>"`); a GRAPH is a metric over the day (`contract-dev metric pin "<metric>" --graph`); one metric may be both. A TABLE is the top rows of a table (`contract-dev table pin "<table>" [--rows <n>] [--sort "<column>"] [--columns "<A>, <B>…"]`: five rows unless said, ranked by the column sort names, largest first, else in the table's own order; the columns shown are the few the pin names, else its first) or of the users, one segment or all of them (`contract-dev user pin ["<group>"]` with the same `--rows`, `--sort` and `--columns`). A group of users is also a FIGURE (`contract-dev user pin "<group>" --figure`): a group of holders by how many are in it now ("LPs" counts those its rule keeps, a position worth more than $0), any other group by how many of it did what makes them one in the last 24 hours ("Traders" counts who swapped), beside the metric figures, never folded into a metric's own. "Put TVL on the overview", "add the pools table to the home page", "show our biggest LPs on the dashboard" are pins; "take it off" is `contract-dev metric unpin "<metric>"` · `contract-dev table unpin "<table>"` · `contract-dev user unpin ["<group>"]`, which leaves the metric, the table and the users as they are. A graph or a table takes the board's whole width; `--half` on `metric pin --graph`, `table pin` and `user pin` (`--full` puts it back) lets two next to each other in the board's order (graphs, then tables) share a row, and a half one with no half neighbour still takes the row. Make a pair half only when the person asks for them side by side; figures take no width. The board holds six figures, six graphs and four tables, and one more is refused until another is unpinned: say so and ask which to take off, never unpin one unasked. A pin joins the end of its kind; `--first`, or `--after "<name>"` with the name of the pin it follows moves it. Something made to be on the overview is pinned as it is made (`--pin` on `contract-dev metric create` (`--pin graph` for a graph, `--pin both` for the two) and on `contract-dev table create`). Pin what was asked for and nothing beside it; a table is pinned with the columns a reader compares (five or six), ranked by the figure that sizes its rows, never in the order it happens to keep them. With nothing pinned the overview shows the watched contracts and their transactions; with pins, the board takes the left of the page and the transactions run down the right.
- A contract already watched joins a group with `contract-dev group add <group> <a> <b>…` (a contract can be in several: the protocol's and one per chain, or one per kind) and leaves it with `contract-dev group remove <group> <a> <b>…`, staying watched; `contract-dev unwatch <a> <b>…` is for one gone from the workspace altogether.
- Every watch says what it adds to the protocol: `--about "<role>"` on `contract-dev watch`, `watch wallet` and `group rule add`, one or two sentences on its role read from its source (`contract-dev source`), never from its name; it is added to the workspace's brief under the names of what was watched (or the group), so the next conversation knows it. A setup watches with `--no-about` instead, since it ends by writing the whole brief; otherwise skip it only when the person asks. Anything else worth adding (a mechanism, a correction) is `contract-dev workspace brief` with append, which never touches what a person wrote; the whole brief is replaced only in a setup or when the person asks for a rewrite.
- A contract with no ABI (never verified on Etherscan, or on a chain with no explorer: Ink, Scroll, ZKsync and the like) still watches, shows its activity and answers a read given its full signature, but nothing can be built on its events: a metric, table or alert on it answers "Events they declare: none" or "No ABI is known", and `contract-dev describe` lists no events. Its events are never guessed from a common shape (Transfer, Deposit). When `contract-dev watch` says no ABI was found, or what was asked needs a contract's events, get its ABI first: look for it in the project you are working in, the contract's own build output (Foundry `out/<File>.sol/<Contract>.json`, Hardhat `artifacts/contracts/<File>.sol/<Contract>.json`), and set that file as it is with `contract-dev contract set-abi <address> --chain <chain> --abi <file>` (or `--abi <file>` on `contract-dev watch`); with no project at hand, or no build of that contract in it, ask the person for the ABI file and set it the same way. Then do what was asked.

## Packs by kind

Definitions known to be right; copy, do not invent.

- DEX pools (Uniswap v3-style): volume per pool is `contract-dev query events --on <what> --each <Event> --last <duration>` over Swap by contract with the sum of max(usd(abs(amount0), t0), usd(abs(amount1), t1)), t0 = token0() and t1 = token1(); fees in dollars are the swap-fee metric (fee() read once, charged on the token paid in: amount0 > 0 means token0 was sold); large swaps an alert on the swap's dollar size. A Curve-style exchange names its coins by index: coins(sold_id) and coins(bought_id), the amounts tokens_sold and tokens_bought. No table with one row per thing: a pool has no row id; its tables are its swaps as rows (`contract-dev table create "<name>" --on <contract|group:<g>> --each <E> --description "<sentence>" [--field "<name>=<expr>[ on <Event>]"]… [--pair "<Event> on <field>"]… [--keep <param>…] [--column <name>]… [--detail <name>]… [--status "<Label>: <Opt>=<rule>; <Opt>"]…` with the query's flags (the events kept as rows underneath, off the Metrics page, gone with the table)) and top traders built on them.
- Launchpads and token factories: the factory, its lockers, fee escrows or vaults and the protocol's token watched loose; a table of launches opened by the creation event, keyed by the new token's address field, with reads on it (graduated, locked); launch fees and protocol fees as metrics over the escrow's credit event, each amount priced in the token the event names for it (usd(amount, token)): the quote assets differ pool by pool, so one fixed token (ETH) misprices them; buybacks the same way; hot tokens the fee-collected or swap event by pool; graduations a count. The protocol's own token, the quote assets (WETH, USDC, a stable) and the launched tokens are three different things in every answer.
- Lending markets: utilisation as a formula over the market's views (borrowed / supplied), liquidations as a metric priced in the collateral the event names (usd(liquidatedCollateralAmount, collateralAsset)), large borrows and withdrawals as alerts on their dollar size, bad debt or delinquency as a group column with an alert on value > 0. What a market holds is not what lenders have in it: deposits are lent out. What a lending protocol earns is the growth of its reserves when its code keeps them (Compound v3: getReserves() rises with the spread between what borrowers pay and suppliers earn, and with liquidations): a question is the reserves now against ago (`contract-dev query contracts` with the read and a series, or the Reserves metric's change over the window); a report row is formula Fees = r - ago(r, window) with the call r = getReserves() and the token baseToken() for dollars, summed over the markets. Never a fee event the code does not emit, and never supply, borrow or withdraw volume in its place.
- Vaults (ERC-4626): share price as a formula, convertToAssets(1e18) / 1e18; large withdrawals usd(assets, asset()); a share price falling between readings as an alert (value < previous * 0.99).
- Staking and withdrawal queues: the requests as a table (opened by the request event, closed by the claim, the last finalized id read), what is outstanding as a metric over the table's rows, an oracle report going quiet as a silence alert (only where a contract must never go quiet). Requests are often in one token and claims paid in another: say which.
- Governance: proposals as a table (Scheduled → Ready → Executed | Cancelled); emergency actions and control changes (Upgraded, Paused, AdminChanged, OwnershipTransferred) as alerts, one per event.
- Aggregator and bridge routers (DZap-style): one group per contract across chains; a router's placeholder for the native coin in a token field (0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE) prices and scales as the native coin as it is; a batch swap's parts are lists, one row that opens onto them; the integrator of a bridge sits on the paired event of the same transaction (pair on its transaction id). A Wildcat-style market names its lender in the event's account field, never the signer.

<!-- contract-dev:reference:end -->

## Vocabulary

- Report row kinds (`report --row`, `get_metrics` rows): `activeWallets`, `transactions`, `revertedShare`,
  `volumeInUsd`, `volumeOutUsd`, `alertsOpened`, `eventCount:<event>`, `trackedMetric:<id|label>`,
  `customMetric:<name>`, and `"formula:<Label>=<expr>; call <name>=<call>…; token <t>; show usd"` (the read
  grammar on every contract in the scope, summed, with its change against the start of the window; `ago(<call>, window)`
  in it is each column's own window, so "what the positions earned" is one row: `sh * (rate - ago(rate, window))`).
- Activity (`query transactions|transfers|wallets`, the activity ledger): `--by` takes `day`, `contract`, `wallet`,
  `who`, `via`, `method`, `status`, `chain` on transactions; `day`, `token`, `direction`, `counterparty`, `who`,
  `wallet`, `contract`, `chain` on transfers; `status`, `who`, `contracts` on wallets; with `--count` or
  `--sum|--avg|--min|--max "<expr>"` (`--sum "{USD}"`). Rankings of activity are these queries by contract;
  anything about a contract's own events is `query events`. `--last <n>d` is the window, up to the plan's (7 days on
  Free, 90 days on Team); the answer says where the ledger's history starts for the scope.
- Windows on `query`: `--last <duration>` (on `query events` 1h, 24h, 7d, 30d, 90d or 365d; whole days on the rest) or, on `query events`, `--since launch|<date>` for the whole history; a window past the plan's history (7 days on Free, 90 days on Team) is served as the widest that fits.
- Scope on `query`: `--on <contract or wallet | group:<group> | workspace>` (the workspace by default), `--chain <id|name>`;
  `--group` and `--contract` are refused there (5.0.0), as on `metric` and `alert create` (with `--event`, `--history`,
  `--days`, `--range`); reports take `--scope workspace|group:<group>|<contract>` (their `--on` is the day of the week).
- The chain is always said. An address is on every chain, so nothing defaults to Ethereum: `watch`, `watch wallet`
  and `block` take `--chain` every time; `address`, `track` and a group rule take the chain a watched contract is on
  and refuse anything else without `--chain`; a `tx` hash is looked up on every chain. Pass `--chain` whenever you
  know it (it is in the protocol's address list).
- An alert's `--when` is one formula: `==`, `!=`, `>`, `>=`, `<`, `<=` joined by `and`, one field's values joined
  by `or` (`to == 0xA or to == 0xB`); a field is in base units unless the formula names its token
  (`amount(assets, asset()) >= 12500`, `usd(abs(amount0), token0()) > 1000000`, or a token field of the event:
  `usd(amount, reserve) > 25000000`).
