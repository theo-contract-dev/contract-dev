// What the CLI offers only while the server does. One constant a switch, each mirroring a switch in the platform's
// packages/config: flipped there, it is flipped here in the same release.

/**
 * WHAT USERS HOLD AND DO OUTSIDE THE WORKSPACE'S OWN CONTRACTS (the platform's USERS_OUTSIDE_READS; off since
 * 2026-11-30). On, a set of tracked users had their holdings everywhere and their trades on other venues read once a
 * day: `user track`, `user untrack`, `user list --holdings`, a user's holdings in `user show <0x…>` and
 * `alert create … --money-moved`. Off, users are the workspace's own record alone: those commands and flags are
 * refused with a line saying so, and the help does not list them. Nothing is deleted.
 */
export const USERS_OUTSIDE_READS = false;

/** What a command or a flag of the outside reads answers while they are off. */
export const NO_OUTSIDE_READS = 'What users hold and do outside your own contracts is not read at present, so there are no tracked users: every list and every alert is over a group\'s own users, from your own record.';
