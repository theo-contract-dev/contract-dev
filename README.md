# @contract-dev/cli

Command-line tool for [contract.dev](https://contract.dev): watch your mainnet
contracts, track their metrics, ask questions about them, and alert when a value
crosses a line or an event fires.
Every command speaks `--json`, so agents and scripts read what you read.

## Install

```bash
npm install -g @contract-dev/cli      # or run it without installing: npx @contract-dev/cli <command>
```

## Setup

```bash
contract-dev login                   # device-code sign-in, opens the browser
contract-dev whoami                  # the account + workspace the CLI acts as
contract-dev workspace list          # the workspaces you belong to
contract-dev workspace use my-team   # switch: logs in again for that workspace
contract-dev status                  # the workspace at a glance
contract-dev logout                  # revokes the key, deletes the local file
```

No config files. The CLI keeps its credentials in `~/.contract.dev/credentials.json`.
Credentials are bound to one workspace — the one active in the app when you approve
the login — so `workspace use` runs the login again; make the target workspace the
active one in the app before approving.

After a command has printed, the CLI tells your contract.dev workspace what ran: the
command line (secrets taken out), whether it worked, the error shown, how long it took
and the requests it made, so a command that failed or dragged can be looked into. It goes
only to the server the CLI is logged in to. Set `CONTRACT_DEV_NO_TELEMETRY=1` to send nothing.

## Watch contracts

The workspace's watchlist — the contracts on the home map and /contracts:

```bash
contract-dev watch 0xA0b8... --chain 1                  # named from the app's address book, else the token's name() / its verified name
contract-dev watch 0xVault... --chain 43114 --name "Vault"
contract-dev watch 0xNew... --chain 1 --abi out/Vault.sol/Vault.json   # no verified source, or a wrong one? read ahead of the explorer's ABI
contract-dev contract set-abi 0xNew... --chain 1 --abi out/Vault.sol/Vault.json   # the same on a contract already watched; --clear removes it
contract-dev contract [--chain 43114]
contract-dev rename 0xA0b8... "USDC (proxy)" --chain 1  # the name shown everywhere in the app; "" clears it
contract-dev unwatch 0xA0b8... --chain 1
contract-dev watch 0xPoolA... 0xPoolB... 0xPoolC... --group pools   # several at once, into a group
contract-dev factory 0x02Ca... --event VaultCreated --field vault --chain ethereum                      # what a factory deployed, newest first, and which are watched
contract-dev factory 0x02Ca... --event VaultCreated --field vault --chain ethereum --watch --group Lido  # then watch the ones that are not, into the group
```

Contracts are watched per (chain, address); `--chain` disambiguates one
watched on several chains and takes a name (`arbitrum`) as well as an id. Watching is
available on Ethereum (1), Arbitrum (42161), Avalanche (43114) and Sepolia (11155111).
`contract-dev contract` lists the watched contracts and `contract show <contract>` reads one; `watch`, `unwatch` and `rename` change them.

## Groups

A group is a tag over contracts with a table of its own: rules keep it filled, a name
pattern names its members from their own reads, columns read one value on every member,
alerts judge a column on every member, and a metric rolls one up over them.

```bash
contract-dev group show pools                                      # rules, columns, alerts, members with each column's value
contract-dev group rule add Lido --factory 0x02Ca7772FF14a9F6c1a08aF385aA96bb1b34175A --event VaultCreated --field vault --chain ethereum
contract-dev group rule add markets --registry 0xReg... --function "getAllMarkets()" --chain arbitrum
contract-dev group name-pattern pools "{token0().symbol()}/{token1().symbol()} pool"
contract-dev group column add vaults --label "Assets" --read "totalAssets()" --token "asset()" --show usd   # a read on every member, priced in its stated token
contract-dev group column add vaults --label "Headroom" --call "held=totalAssets()" --call "required=coverageLiquidity()" --formula "held - required" --token "asset()" --show usd
contract-dev group column add vaults --label "Breached" --formula "{Held} < {Required}"      # a yes/no column
contract-dev group column delete vaults "Breached"                                               # the column, and what was built on it
contract-dev alert create "Vault draining" --on group:vaults --column assets --when "value < 1000000"
contract-dev alert create "Over cap" --on group:vaults --column util --when "value > {Cap}"
contract-dev metric create "Vault assets" --on group:vaults --column assets   # the column rolled up into one figure over its members
```

A column states
its token (`--token`: an address, `self`, or a view each member answers, like `asset()`) or it is
the plain number; `--show usd` puts it in dollars.

## Tables and history

A table holds the things inside contracts — withdrawal rounds, loans, requests — one row per
id an event announces, open until its closing event, over their whole life; or a row per event, or rows the
workspace already keeps. One grammar: `--on` says what it is on, `--each <Event>` what a row is. `query events --since launch`
reads every firing of some events since launch, with no table.

```bash
contract-dev table list                                             # every table, hidden ones too
contract-dev table create "Withdrawal rounds" --on group:"Wildcat markets" --each WithdrawalBatchCreated --closes WithdrawalBatchClosed --count WithdrawalQueued:Queued --hidden
contract-dev table create "Big swaps" --on group:pools --each Swap --where "usd(abs(amount0), token0()) > 10000"   # a row per event
contract-dev table create "Top traders" --on table:"Big swaps" --by wallet --count                             # built on another table
contract-dev table show "Withdrawal rounds" --by week --among done   # openings and closings, how long rows stay open, the biggest
contract-dev query table "Withdrawal rounds" --where '{Stage} == "Paying"' --sort "{Outstanding}"   # its rows, filtered and ranked
contract-dev query events --on group:"Wildcat markets" --each WithdrawalQueued --since launch --by week   # since launch: by week, sizes, top wallets, when
```

`--hidden` keeps a table off the Tables page (it goes 7 days after it was last read; `table update <table> --show`
puts it on the page).

## Users

Who uses the protocol: one row per address across every watched contract, on the Users page. A **group** is a kind
of user (the traders, the LPs, a list of partners). You make a group in one command, saying what kind of user it is of
(`--type traders`, `holders` or `other`), who is in it (`--who`, the event field that holds the account that owns the
position) and what to measure of them; then you say how many of it to track. A setup makes them.

```bash
contract-dev user create LPs --type holders \
  --who Deposit.owner --on group:Vaults \
  --sum "Deposited=Deposit.assets token asset() show usd" \
  --column "Supplied=convertToAssets(balanceOf(user())); on group:Vaults; token asset(); show usd" \
  --rank Supplied
contract-dev user create Whales --type holders --when "{Supplied} > 1000000" --rank Supplied   # cut from numbers already there
contract-dev user update LPs --sum "Withdrawn=Withdraw.assets token asset() show usd"   # add a number to a group
contract-dev user import beta.csv --as "Beta users"   # a group made by hand
contract-dev user delete Whales                    # a group, a number by its label, or an event's who line

# an alert over a group's users: a rule you write, judged on every account of the group (--top <N>: only its N largest), from your own record
contract-dev alert create "LPs withdrawing" --on users:LPs --when "{LP now} <= 0.5 * peak({LP now}, 30d)" \
  --again-after 7d --to "#growth"                   # half or more of its 30-day peak taken out
contract-dev alert create "Traders slowing" --on users:Traders --when "sum(Volume, 7d) < 0.5 * usual(Volume, 7d)" --again-after 7d
contract-dev alert create "Traders stopped" --on users:Traders --top 100 --when "hoursSince(Swap) > 48"
contract-dev report create "Users weekly" --users Traders --users LPs --day monday --to "#growth"
                                                    # a group's week on a report: new users and how many came back, who
                                                    # is gone or at risk among the largest, who is new and large

contract-dev user                                  # the rows
contract-dev user list Whales --limit 20           # one group
contract-dev user list LPs --activity Left         # a group's users in one state
contract-dev user list Traders --total "{Volume}"  # a number added up over the whole group
contract-dev user summary                          # every group: users, total, top 10 share, biggest actions
contract-dev user show                             # everything made, each line as the flag that makes it
contract-dev user show 0x1234…                     # one user: numbers by contract, what it did here
contract-dev user show 0x1234… --event Swap --order largest   # its biggest swaps, fifty a page
```

A group's type decides how its users are judged: `traders` and `other` each against its own usual pace between
actions, `holders` on what each holds against the most it held in the last 30 days.

Users are the workspace's own record: nothing is read of them outside your contracts at present, so there are no
tracked users. Every list and every alert is over a group's own users. `user track`, `user untrack`,
`user list --holdings` and `alert create --money-moved` are refused with a line saying so.

`contract-dev user help` has every clause. Event counts and sums reach back the workspace's history; a `--column` is
read on the chain now.

## Metrics

A metric is a number kept over time, of two kinds. A **state** metric says how things stand — a balance,
a supply, a view's result, a column added up — read every minute and drawn as a level. An **activity**
metric says what happened over a window — swaps, fees, deposits — added up from events and drawn as
bars. One command defines either; the words decide the kind, never a flag:

```bash
contract-dev metric create "stETH supply"   --on steth        --call "totalSupply()"                       # state, one contract
contract-dev metric create "Treasury USDC"  --on group:treasury --call "balanceOf(self) on 0xA0b8…"         # state, every wallet of the group added up
contract-dev metric create "Share rate"     --on steth        --call "pooled=getTotalPooledEther() decimals 18" \
                                                              --call "shares=getTotalShares() decimals 18" --value "pooled / shares"
contract-dev metric create "Swap fees"      --on group:pools    --each Swap --read "fee=fee()" --read "t0=token0()" \
                                                              --value "usd(abs(amount0) * fee / 1000000, t0)"   # activity, from events
contract-dev metric create "LP value"       --on table:"Positions" --column Value                          # state, a table's column added up
contract-dev metric create "Vault assets"   --on group:vaults --column assets                              # state, a group's column rolled up
contract-dev metric create "Big swaps a day" --on table:"Big swaps" --aggregate count                      # activity, a table's rows counted
```

`--on` says what it is on: a contract or wallet by name or address, `group:<group>`, `table:"<name>"`, or
`workspace`. A state metric works on any address, watched or not, and a state, table or group metric reads its
earlier values back where the chain has them (a `--hidden` one on one contract or wallet starts now; on a table, an
event, formula or status column starts now). An activity metric reads the past, so
its address must be watched: given an address nobody watches, the command watches it and says so.
`--split contract` keeps one line per member of a group; `--hidden` keeps a metric off the Metrics page
(one made for a report or an alert, deleted with it). `contract-dev metric create help` has the whole
grammar: reads (`"<name>=<call>[.<output>] [on <target>] [with <args>] [decimals <n>]"`), the expression
language (`amount()`, `usd()` through a stated token, `if()`, `min()`, `max()`, `ago()`), and the activity
flags (`--where`, `--field`, `--aggregate`, `--split`, `--unit`, `--keep`, `--pair`, `--last <n>d`).

```bash
contract-dev metric [--kind state|activity] [--hidden]   # every metric: kind, name, on, reads, unit, id
contract-dev metric show "Swap fees" --last 7d             # a state metric's readings; an activity metric's total, series and records
contract-dev metric rename <id|name> "New name"
contract-dev metric pause <id|name> / resume <id|name>     # a state metric: stop sampling (history kept) / go on
contract-dev metric decimals <id|name> 6                   # a state metric's display scale
contract-dev metric export <id|name> --last 90d            # the history as CSV (--format json for JSON)
contract-dev alert create "Fee spike" --on metric:"Swap fees" --when "total(1h) > 3 * usual(1h, 7d)" --per total --to "#alerts"
contract-dev metric delete <id|name>…                      # with its history and the alerts that read it
```

The same words, inline, make a metric for one report or alert without listing it anywhere:
`--row "metric:Supply=on steth; call totalSupply()"` on a report, `--on "metric:Supply=on steth; call
totalSupply()"` on an alert. Any metric is named by its id or, when one has it, its name.

A metric is made one way. The older spellings went in 6.0.0 and each answers with the line to say instead:
`metric define`, `track <address> <kind>`, `track formula`, `untrack`, `metric events`, `metric table`,
`metric group`, `metric monitor`.

## The overview

The app opens on the workspace's overview, and what is on it is yours to pin: figures (a metric's value, its day's
change and a small trend), graphs (a metric over the day) and tables (the top rows of a table or of the users). It
holds 6 figures, 6 graphs and 4 tables.

```bash
contract-dev overview                                      # what is pinned, by kind, in the order it is drawn
contract-dev metric pin "TVL"                              # a figure
contract-dev metric pin "Swap volume" --graph              # a graph; one metric may be both
contract-dev table pin "Pools" --sort "Volume 7d" --rows 5 --columns "Name, Volume 7d, Fees 7d, Liquidity"
contract-dev user pin "LPs"                               # the top users of a group (no name: every user)
contract-dev user pin "Traders" --figure                  # a group as one number: Traders who acted in 24h, LPs now
contract-dev metric pin "Fees" --first                     # first among the figures; --after "<name>" follows a pin
contract-dev metric unpin "TVL"                            # off the board (--graph or --figure for just the one)
contract-dev table unpin "Pools" ; contract-dev user unpin "LPs"
contract-dev metric create "Supply" --on steth --call "totalSupply()" --pin both   # define it and pin it
```

A graph or a table takes the board's whole width; `--half` on two next to each other puts them side by side (`--full`
puts one back). Pinning something already pinned changes that pin. With nothing pinned the overview shows the watched contracts and
their transactions; with pins, the board takes the left of the page and the transactions run down the right.

## Alerts and reports

What the workspace sends, a command each, as each is a page in the app: an **alert** sends a message when
something happens (once per block, a block's matches in one message) or when a condition is met (once, then
the all-clear when it clears, nothing in between); a **report** sends figures
on a schedule. `alert` lists, makes and changes the alerts, and `alert fired` says what they opened;
`report` does the same for the reports. Nothing sends for what happened before it was made.

### Reports

A table of figures (one line per figure, one column per window) over the workspace, a group or one
contract, with up to three tables of rows under it.

```bash
contract-dev report create "Daily" --row metric:"Swap volume" --row metric:"Swap fees" --row newWallets \
  --columns 24h --compare --to "#general"                                # only the lines you name: there is no ready-made report
contract-dev report create "Pools weekly" --scope group:pools --row transactions --row eventCount:Swap \
  --columns 7d --day friday --at 17 --tz Europe/London --to telegram     # --day makes it weekly
contract-dev report create "Morning" --scope steth --row transactions --row eventCount:Swap --row metric:"Vault reserves" \
  --row "metric:Supply=on steth; call totalSupply()" --columns 24h,7d --compare --at 9
contract-dev report create "Hourly swaps" --every 1h --row eventCount:Swap --columns 1h --to telegram
contract-dev report create "Big swaps today" --table "Swaps | sort {Amount} | top 5 | days 1" --at 18
contract-dev report run "Morning"                                      # send it now
contract-dev report update "Morning" --add-row activeWallets --to "#ops"  # the parts that change
```

`--row` takes a line (`activeWallets`, `newWallets`, `transactions`, `revertedShare`, `volumeInUsd`,
`volumeOutUsd`, `alertsOpened`, `eventCount:<event>`, `metric:<name or id>` for any metric,
`"metric:<name>=<clauses>"` to define one for the report, a `"formula:<Label>=<expr>"`), one per flag and
in order. A report has only the lines it is given. `--columns` are the windows every line prints. `--table "<name>=<clauses>"`
makes a table for the report. What a report makes for itself is off the Metrics and Tables pages
and deleted with it.

### Alerts when something happens

```bash
contract-dev alert create "Large swaps" --on steth --each Swap --value "usd(abs(amount0), token0())" \
  --when "value >= 10000" --message "{name(sender())} swapped {value}" --to "#alerts"
contract-dev alert create "Supply moved" --on metric:"stETH supply" --message "Now {value}, was {prev}"
contract-dev alert create "Loan repaid" --on table:"Loans" --happens finished --message "Loan {id} repaid: {Principal}"
contract-dev alert create "New markets" --on group:"Wildcat markets" --message "{name(contract)} joined"
```

`--on group:<group>` covers every contract of a group. There are no digests: figures every
so often are a report with `--every`.

### Alerts when a condition is met

```bash
contract-dev alert create "Treasury low" --on metric:"Treasury ETH" --when "value < 25000" --to telegram
contract-dev alert create "Supply low" --on "metric:stETH supply=on steth; call totalSupply()" --when "value < 9e24"
contract-dev alert create "Busy hour" --on metric:"Swaps" --when "total(1h) > 3 * usual(1h, 7d)"
contract-dev alert create "Rewards stopped" --on rewards --silence --each RewardPaid --for 24h
contract-dev alert create "Swaps failing" --on router --failures --rows '{method} == "swap"' --when "failed >= 5 and share > 0.5" --for 1h
contract-dev alert create "Withdrawal unclaimed" --on "Withdrawal Queue" --overdue --each WithdrawalRequested \
  --answer WithdrawalClaimed --match requestId --for 7d
contract-dev alert create "Loan at risk" --on table:"Loans" --column "Health factor" --when "value < 1.1" --to "#risk"
```

A condition has one line, `--when`: no warning tier. `--overdue` pairs an event that opens something with
the events that answer it, matched on the fields they share (`--match`); without `--match` any answer
closes the oldest open. `--on table:` is a row threshold: one rule on every open row of a state table, on
a read column, each row alerting and clearing on its own and sending where the rule does (`alert update
<name> --to …` changes it for every row; the plan caps the open rows one table may have under it). There is
no alert on a function call, and `--silence` watches an event: calls are not collected.

### Managing them

```bash
contract-dev alert                                     # every alert: type, name, when it sends, status
contract-dev alert --type condition --status alerting
contract-dev alert show "Large swaps"                  # settings, and each time it alerted: Sent, Alerting or Cleared
contract-dev alert update "Treasury low" --when "value < 20000"   # any alert's rule, changed in place
contract-dev alert pause "Large swaps" / resume / rename / delete
contract-dev alert fired [--last 30d]                  # what fired, and how many each alert opened; alert show <id> for the evidence and the messages sent
contract-dev alert fired --since 2026-11-01 --until 2026-11-15 --open
contract-dev report                                    # every report: name, when it sends, status
contract-dev report show "Morning" / update / pause / resume / rename / delete / run
contract-dev channel                                   # destinations; channel add telegram|slack, channel test|enable|disable|remove <id|label>
```

Email is added in the app, under Settings → Message destinations. Discord and webhook destinations can no longer be
added; existing ones still receive. A disabled destination named in `--to` is refused until `contract-dev channel
enable <id>` turns it back on: the app has no switch for it.

`--to` takes channel ids, labels (`#alerts`) or kinds (`telegram`). It is optional: without one an alert or a
report still runs, and every run and alert shows on its page in the app. `notify` was the one command for
both from 4.4.0 until 6.0.0, and `alerts` alone listed what fired: `notify …` answers with the line to use,
as `monitor …`, `incidents` and `query monitors|alerts|reports` do.

## Read your data

Everything the dashboard shows, from the terminal. `<contract>` is an address or a
watched contract's name (`steth` finds "Lido: stETH"); with `query`, it goes in `--on`; leave it out for the whole
workspace. Activity comes from the activity ledger: what the chain emitted about every
watched contract, kept over the plan's window (90 days on Free, a year on Team). How far back is `--last <duration>`: a number and h, d or w
(`--last 1h`, `--last 7d`, `--last 2w`). `query events` reads 1h, 24h, 7d, 30d, 90d or 365d, or `--since launch|<date>` for the whole
history; every other set of rows counts in whole days.

```bash
contract-dev query transactions --on steth --last 7d                        # transactions that reached it, newest first: who, via what, which method
contract-dev query transactions --on group:pools --last 30d --by day --count  # per day; --failed, --direct, --method <name>, --signer 0x…
contract-dev query transfers --on steth --out --by counterparty --sum "{USD}"   # value out, by who received it (--in, --token USDC)
contract-dev query wallets --on group:pools --last 7d --where '{Status} == "new"'        # the wallets behind them: new or returning, first and last seen
contract-dev query events --on steth           # events emitted, event by event, and the ones that never fired
contract-dev query events --on group:pools --each Swap --read "t0=token0()" --fixed t0 --by contract --sum "usd(abs(amount0), t0)" --last 7d   # volume per pool
contract-dev query events --on steth --each WithdrawalQueued --since launch --by week   # every firing since launch
contract-dev contract show steth               # its Overview tab: what it is, last 24h, alerts, metrics
contract-dev holders <contract>                 # a token's holders
contract-dev who 0x1b7a…                        # who an address is
contract-dev read steth getTotalPooledEther --decimals 18 --at 2026-01-01   # a view function, now or in the past
```

And any transaction, address or block on Ethereum, Arbitrum, Avalanche or Sepolia:

```bash
contract-dev tx 0x03d2…                         # outcome, decoded call, fees, transfers, logs
contract-dev address 0x889e…                    # balance, identity, recent transactions; a Chainlink feed's reading
contract-dev block 26093226 --chain ethereum
contract-dev wallet 0x47ac… [--approvals|--txs]
contract-dev source steth --out ./steth-src     # verified source, written to files
```

`--json` prints everything the matching dashboard tab has (series included), for
scripts and agents. API keys get 120 requests a minute on these.

## Ask questions

The question commands go through the same tools a chat agent calls, so the terminal and the
agent give the same figures. `query` is the one question command: it asks any rows the platform keeps
or reads a question once, in the same words as `table create` (which keeps the answer as a table):

```bash
contract-dev find pools                                  # the watched contracts that behave like pools
contract-dev find lido                                   # contracts, groups, metrics, alerts, reports, destinations named like it
contract-dev describe steth                              # kinds, standards, owner; its events and their fields; write functions
contract-dev query contracts --on group:markets --sort "{Held}"                             # rank a group by a column
contract-dev query contracts --on group:markets --show headroom="{Held} - {Required}" --where "headroom < 0" --sort headroom --asc
contract-dev query contracts --on group:markets --read cov="coverageLiquidity() in asset()" --sort cov --asc   # a view read on every member now
contract-dev query contracts --on group:markets --by kind --sum "{Supplied}"                # fold rows into groups
contract-dev query table "Withdrawal rounds" --where '{Stage} == "Paying" and age > 7d' --sort "{Outstanding}"
contract-dev query metric Deposits --last 30d --by day --sum "{value}"                    # what is behind a metric
```

The clauses are the same for every dataset (transactions, transfers and wallets above included):
`--where "<expr>"` keeps rows, `--show <name>="<expr>"` works out a column usable below it,
`--sort "<expr>" [--asc]` ranks, `--by <a,b>` with `--count` or `--sum|--avg|--min|--max "<expr>"`
folds rows into groups, `--total <a,b>` adds columns up over every matching row, `--limit <n>` pages
(the answer says how many matched). Columns are named by label in braces (`{Held}`) or by key; a
status column holds its option name; durations read `24h`, `7d`. Scope is `--on <contract or wallet>`,
`--on group:<group>` or `--on workspace` (the default), with `--chain <id|name>`. `events`, `history` and
`--group`/`--contract` on `query` are gone (5.0.0), each refused with the `query` line that asks the same. `metric`,
`alert create` and `alert fired` speak the same words: `--on`, `--each`, `--last`; `--group`, `--contract`, `--event`,
`--history`, `--days` and `--range` are refused there with the word to use.

## Agents

Every command takes `--json` and prints the server's payload, nothing else. Underneath, the
question commands and `query` call the platform's tools, which an agent can also call by
name:

```bash
contract-dev tool list                                   # every tool: name, scope, title
contract-dev tool show query_transactions                # its description and input schema
contract-dev tool run find --input '{"query":"pools"}'   # run one; the result as JSON, a refusal exits 1
contract-dev tool run compile_monitor --input @monitor.json
```

### The agent skill (Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot)

The package ships a skill that teaches a coding agent this CLI: how to check the login, the
find → read → act pattern, setting up a protocol (addresses from the repo or the docs, a group,
a watch rule, a daily report, columns, metrics and monitors), a command index by question, the
vocabularies and the limits. `login` offers to install it; or:

```bash
npm i -g @contract-dev/cli
contract-dev login                 # ends with: Install the agent skill …? (Y/n)
contract-dev skill install        # the same, any time; --project for this repository
contract-dev skill status         # where it is, and which version
# then ask your agent: "set up our protocol on contract.dev"
```

The skill also carries the platform's guide (which command answers which question, how to answer,
the starter pack): the same one the Slack and Telegram assistant reads, written in from the server on
install and refreshed once a day, so new tools reach your agent without a new CLI.

It goes to `~/.claude/skills/contract-dev` (Claude Code; Cursor and Copilot read it too) and
`~/.agents/skills/contract-dev` (Codex, Cursor, Gemini CLI, Copilot). After an upgrade, the
next command refreshes both to the new version. Run `contract-dev skill uninstall` before
`npm uninstall -g @contract-dev/cli`: npm runs no script on uninstall.

## Commands

```
contract-dev login                Connect the CLI to your contract.dev account
contract-dev whoami               Show the signed-in account + workspace
contract-dev workspace            Show or switch the workspace the CLI acts on
contract-dev logout               Revoke the key and delete the saved credentials
contract-dev status               The workspace at a glance
contract-dev overview             What is pinned to the overview; metric pin, table pin and users pin change it

contract-dev watch                Watch mainnet contracts, one or several; --group tags them; watch wallet <address> for a wallet
contract-dev wallet              list / add / rename / remove watched wallets (addresses with no code)
contract-dev rename               Rename a watched contract
contract-dev unwatch              Stop watching a contract
contract-dev factory              The contracts a factory deployed; --watch --group watches the new ones
contract-dev group                show / rule add / name-pattern / column add / monitor add on a group

contract-dev metric              List / show / export / rename / pause / resume tracked metrics
contract-dev metric create        A metric, state (--call) or activity (--each), on a contract, group or table
contract-dev metric              Every metric, both kinds
contract-dev table                list / show / create / update / delete tables of things inside contracts (rounds, loans, proposals)

contract-dev query                The one question command, in table create's words: events / transactions / transfers / wallets / contracts / table / metric / metrics
contract-dev contract            list / show <contract> / set-abi
contract-dev holders              A token's holders
contract-dev find                 What a name points at: contracts, groups, metrics, monitors, reports, destinations
contract-dev describe             What a contract is: kinds, standards, owner, events, write functions
contract-dev who                  Who an address, ENS name or label is
contract-dev read                 Call a view function, now or at a past date or block
contract-dev tx                   A transaction: outcome, decoded call, fees, transfers, logs
contract-dev address              An address: balance, identity, recent transactions
contract-dev block                A block and its transactions
contract-dev wallet               A wallet's tokens, approvals, transactions
contract-dev source               A contract's verified source

contract-dev alert               List / create / show / update / rename / pause / resume / delete alerts; `alert fired` is what they opened
contract-dev report              List / create / show / update / rename / pause / resume / delete / run reports
contract-dev channel             List / test / enable / disable / remove alert destinations

contract-dev tool                 list / show / run the platform's tools by name, for agents and scripts
contract-dev skill               install / status / uninstall the agent skill
```

Run `contract-dev <command> help` for per-command flags. `--json` on any command prints its
result as JSON; `--version` prints the version.

## Docs

Full reference: [docs.contract.dev/cli](https://docs.contract.dev/cli).
